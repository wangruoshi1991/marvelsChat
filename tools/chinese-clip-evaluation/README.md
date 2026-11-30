# Chinese-CLIP 相册检索评测

小站的相册管理 Agent 通过 `search_media` 调用后端。此目录包含图片试点使用的本机 Chinese-CLIP 编码器，以及独立的召回和画面复核评测程序。运行评测不会改变正式配置、App 入口或已建索引。 [图片试点运行手册](../../docs/agents/media-retrieval/runbook.md#512-维图片检索试点)

Python 服务只计算图文向量。它启动时验证固定模型 revision 和四个文件的 SHA-256，使用 `weights_only=True` 读取已校验权重。服务没有运行时下载，监听回环地址，不保存图片、查询或向量。启动前需准备 `config.json`、`preprocessor_config.json`、`vocab.txt` 和 `pytorch_model.bin`。模型版本和文件摘要见 [服务代码](clip_service.py)。

## 本机复跑

先在隔离目录准备 [PR #10](https://github.com/wangruoshi1991/marvelsChat/pull/10) 的 `38e5da2`，应用经复审的原型修复。评测冻结了修复后的清单、60 个图片摘要、原第二轮题集和八条近似负例。素材和权重放在仓库之外。

在此目录准备 Python 3.12 环境。将下面的 `/absolute/pinned-clip-model` 换成已准备好的模型目录。

```sh
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.lock.txt
.venv/bin/python -m unittest -v test_clip_service
MIAOXUN_CLIP_MODEL_DIR=/absolute/pinned-clip-model MIAOXUN_CLIP_DEVICE=cpu \
  .venv/bin/python clip_service.py
```

Apple Silicon 可以指定 `mps`。服务默认监听 `127.0.0.1:18772`。不要发布监听端口或加公网反代。Python 服务支持本机端口配置，评测器固定连默认端口。

在妙讯仓库根目录使用 Node 22，换成隔离原型的绝对路径。先用原型下载脚本准备 60 张样图。

```sh
MIAOXUN_DOTENV_ENABLED=false NODE_ENV=test DEFAULT_ADMIN_ENABLED=false \
  node tools/chinese-clip-evaluation/evaluate.mjs /absolute/ai-photo-search-poc > /tmp/clip-evaluation.json
```

评测器校验素材哈希，并调用现行 Node 的查询输入校验、相册工具及候选复核投影。查询分类和画面判断由固定测试输入提供。图片在 Node 用 Sharp 编码 JPEG，原型用 Pillow，分数与排名可受预处理影响。评测器只调用真实 Chinese-CLIP，真实查询解析和画面复核需要运行下节的模型评测。

## 私有推理边界

| 方法 | 路径 | 输入 |
| --- | --- | --- |
| GET | `/internal/clip/v1/ready` | 无 |
| POST | `/internal/clip/v1/embed/image` | 原始 JPEG 字节，最多 1 MiB，最长边最多 4096 |
| POST | `/internal/clip/v1/embed/text` | JSON `text`，请求体最多 4096 字节，含特殊 token 共最多 64 |

响应包含模型、revision、维度和归一化方式，推理响应返回 512 维 L2 归一化向量。权重无法加载为 503，过大为 413，类型不符为 415，内容无效为 422。

## 使用共享相册模型评测

使用 `gpt-6.2-sol` 流式 Responses 做查询解析和逐图核验，Chinese-CLIP 在本机生成图文向量。题集含 60 张冻结公开图及 10 条查询，正负例各 5 条。此评测每题最多核验前 5 张，最多 60 次模型请求。正式产品可核验最多 20 个候选。

```sh
MIAOXUN_DOTENV_ENABLED=false NODE_ENV=test DEFAULT_ADMIN_ENABLED=false \
  node tools/chinese-clip-evaluation/evaluate-paired.mjs --candidate-only --allow-paid --max-calls 60 \
  --fixture-root /absolute/ai-photo-search-poc --shared-key-file /absolute/owner-only-config.json \
  --report /absolute/new-results.json
```

共享配置为仓库外权限 0600 的 JSON，含 `baseUrl` 和 `apiKey`。运行前需有对应模型调用授权。主报告记录逐题匹配、已接收的用量及各阶段延迟。遇到未确认的模型结果立即停止，错误与核验完成后的空结果分别记录。

无标志运行只打印计划。启动本机编码器后加 `--check-fixtures --fixture-root /absolute/ai-photo-search-poc`，可验证冻结资料和本机推理。这两种方式都只做本机检查。旧供应商评测的结果作为历史证据保存，其可执行接入已移除。
