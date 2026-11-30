"""Private Chinese-CLIP image and text embeddings for the local retrieval candidate."""
from contextlib import asynccontextmanager
import hashlib
import io
import ipaddress
import json
import logging
import os
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.concurrency import run_in_threadpool


MODEL = "OFA-Sys/chinese-clip-vit-base-patch16"
REVISION = "36e679e65c2a2fead755ae21162091293ad37834"
DIMENSION = 512
NORMALIZATION = "l2"
MODEL_INFO = {
    "model": MODEL, "revision": REVISION, "dimension": DIMENSION, "normalization": NORMALIZATION,
}
ARTIFACT_SHA256 = {
    "config.json": "97850313ab34f4fdeed3a7886b4db8b209a842a48d1cbda079abd071d12c7a2f",
    "preprocessor_config.json": "0e00af244b402c34f92898e2ba68359762ad3788e087b2a0e4d575512f388ea9",
    "vocab.txt": "45bbac6b341c319adc98a532532882e91a9cefc0329aa57bac9ae761c27b291c",
    "pytorch_model.bin": "7b7b583c210c867410bc6bdb8a55fe14eec62999e0a9ea31ff222dc501f9cfbe",
}
MAX_JPEG_BYTES = 1024 * 1024
MAX_IMAGE_SIDE = 4096
MAX_TEXT_BODY_BYTES = 4096
MAX_TEXT_TOKENS = 64


class TextInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    text: str = Field(min_length=1, max_length=1024)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        app.state.encoder = await run_in_threadpool(app.state.load_encoder)
    except Exception:
        logging.getLogger(__name__).exception("Unable to load the pinned Chinese-CLIP model")
        app.state.encoder = None
    yield


def verify_artifact(name: str, file):
    if hashlib.file_digest(file, "sha256").hexdigest() != ARTIFACT_SHA256[name]:
        raise ValueError(f"SHA-256 mismatch for pinned model file {name}")
    file.seek(0)


class ClipEncoder:
    def __init__(self, model_dir: Path, device: str):
        import torch
        from transformers import (
            BertTokenizer, ChineseCLIPConfig, ChineseCLIPImageProcessor, ChineseCLIPModel,
        )

        torch.set_num_threads(min(4, os.cpu_count() or 1))
        if device not in {"cpu", "mps"}:
            raise ValueError("MIAOXUN_CLIP_DEVICE must be cpu or mps")
        self.device = torch.device(device)
        self.lock = Lock()
        self.torch = torch
        with (model_dir / "config.json").open("rb") as config_file:
            verify_artifact("config.json", config_file)
            config = ChineseCLIPConfig.from_dict(json.load(config_file))
        with (model_dir / "preprocessor_config.json").open("rb") as processor_file:
            verify_artifact("preprocessor_config.json", processor_file)
            self.image_processor = ChineseCLIPImageProcessor.from_dict(json.load(processor_file))
        with (model_dir / "vocab.txt").open("rb") as vocab_file:
            verify_artifact("vocab.txt", vocab_file)
            # Bind the tokenizer to the same already checked file descriptor.
            self.tokenizer = BertTokenizer(vocab_file=f"/dev/fd/{vocab_file.fileno()}")
        with (model_dir / "pytorch_model.bin").open("rb") as weights_file:
            verify_artifact("pytorch_model.bin", weights_file)
            state = torch.load(weights_file, map_location="cpu", weights_only=True)
        # Upstream includes two deterministic position buffers that this version generates.
        state.pop("text_model.embeddings.position_ids")
        state.pop("vision_model.embeddings.position_ids")
        # The live position buffers are not in the checkpoint. Construct them on CPU.
        self.model = ChineseCLIPModel(config)
        self.model.load_state_dict(state, strict=True, assign=True)
        self.model = self.model.to(self.device).eval()

    def embedding(self, features):
        features = features.float()
        if features.shape != (1, DIMENSION) or not self.torch.isfinite(features).all():
            raise RuntimeError("CLIP returned an invalid embedding")
        norm = features.norm(p=2, dim=-1, keepdim=True)
        if not self.torch.isfinite(norm).all() or norm.item() <= 0:
            raise RuntimeError("CLIP returned an invalid embedding norm")
        return (features / norm)[0].cpu().tolist()

    def image(self, content: bytes):
        with self.lock, self.torch.inference_mode():
            with Image.open(io.BytesIO(content), formats=["JPEG"]) as image:
                if max(image.size) > MAX_IMAGE_SIDE:
                    raise HTTPException(422, "JPEG dimensions exceed 4096 pixels")
                pixels = ImageOps.exif_transpose(image).convert("RGB")
            inputs = self.image_processor(images=pixels, return_tensors="pt").to(self.device)
            return self.embedding(self.model.get_image_features(**inputs))

    def text(self, text: str):
        with self.lock, self.torch.inference_mode():
            inputs = self.tokenizer(text, truncation=False, return_tensors="pt").to(self.device)
            if inputs["input_ids"].shape[-1] > MAX_TEXT_TOKENS:
                raise HTTPException(422, "Text exceeds 64 model tokens")
            # The current Transformers convenience method uses a disabled BERT pooler.
            hidden = self.model.text_model(**inputs, return_dict=True).last_hidden_state
            return self.embedding(self.model.text_projection(hidden[:, 0, :]))


def load_encoder():
    model_dir = os.environ.get("MIAOXUN_CLIP_MODEL_DIR")
    if not model_dir:
        raise ValueError("MIAOXUN_CLIP_MODEL_DIR is required")
    return ClipEncoder(Path(model_dir), os.environ.get("MIAOXUN_CLIP_DEVICE", "cpu"))


async def read_body(request: Request, limit: int):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > limit:
            raise HTTPException(413, "Request body exceeds the input limit")
        body.extend(chunk)
    return bytes(body)


def encoder_for(request: Request):
    encoder = request.app.state.encoder
    if encoder is None:
        raise HTTPException(503, "Pinned model is unavailable")
    return encoder


def create_app(loader=load_encoder):
    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.load_encoder = loader
    app.state.encoder = None

    @app.middleware("http")
    async def loopback_only(request: Request, call_next):
        peer = request.client
        try:
            is_loopback = peer is not None and ipaddress.ip_address(peer.host).is_loopback
            local_host = request.url.hostname in {"127.0.0.1", "localhost", "::1"}
        except ValueError:
            is_loopback = local_host = False
        if not is_loopback or not local_host or request.headers.get("origin"):
            return JSONResponse({"detail": "Loopback calls only"}, status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/internal/clip/v1/ready")
    async def ready(request: Request):
        encoder_for(request)
        return MODEL_INFO

    @app.post("/internal/clip/v1/embed/image")
    async def embed_image(request: Request):
        if request.headers.get("content-type") != "image/jpeg":
            raise HTTPException(415, "Expected image/jpeg")
        encoder = encoder_for(request)
        content = await read_body(request, MAX_JPEG_BYTES)
        try:
            vector = await run_in_threadpool(encoder.image, content)
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError):
            raise HTTPException(422, "Expected a decodable JPEG") from None
        return {**MODEL_INFO, "embedding": vector}

    @app.post("/internal/clip/v1/embed/text")
    async def embed_text(request: Request):
        content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        if content_type != "application/json":
            raise HTTPException(415, "Expected application/json")
        encoder = encoder_for(request)
        content = await read_body(request, MAX_TEXT_BODY_BYTES)
        try:
            text = TextInput.model_validate_json(content).text.strip()
        except ValidationError:
            raise HTTPException(422, "Expected a JSON object with a text string") from None
        if not text:
            raise HTTPException(422, "Text is empty")
        vector = await run_in_threadpool(encoder.text, text)
        return {**MODEL_INFO, "embedding": vector}

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("MIAOXUN_CLIP_PORT", "18772")),
                proxy_headers=False, access_log=False, limit_concurrency=8)
