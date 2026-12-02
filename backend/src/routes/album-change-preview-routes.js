import { z } from "zod";
import { requireAlbumChangesContract } from "../ai-client-contract.js";
import {
  albumChangeConfirmationSchema,
  albumChangePreviewService,
  albumChangeRejectionSchema,
} from "../album-change-preview-service.js";
import { hashRequestIp } from "../repositories.js";

const noCache = (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
};
const access = req => ({ userId: req.user.id, sessionId: req.sessionId, previewId: z.string().uuid().parse(req.params.id) });

export function registerAlbumChangePreviewRoutes(app, { authenticate, asyncHandler, service = albumChangePreviewService }) {
  const guards = [noCache, authenticate, requireAlbumChangesContract];
  const path = "/api/album-change-previews/:id";
  app.get(path, ...guards, asyncHandler(async (req, res) => {
    res.json({ data: await service.getPreview(access(req)) });
  }));
  app.post(`${path}/confirm`, ...guards, asyncHandler(async (req, res) => {
    res.json({ data: await service.confirm({
      ...access(req), ...albumChangeConfirmationSchema.parse(req.body),
      audit: { ipHash: hashRequestIp(req.ip), userAgent: req.get("user-agent") || "" },
    }) });
  }));
  app.post(`${path}/reject`, ...guards, asyncHandler(async (req, res) => {
    res.json({ data: await service.reject({ ...access(req), ...albumChangeRejectionSchema.parse(req.body) }) });
  }));
}
