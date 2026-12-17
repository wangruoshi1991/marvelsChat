# 移动端跨域依赖逐条处置计划

阶段 5 完成后，跨域例外为 0 条。本表与 [dependencies.json](dependencies.json) 按相同顺序一一对应。每条均属于 `feature-public-api`，路径相对 `MiaoxunRN/src/`。来源域负责迁移调用点，目标域负责审查对外契约。移除例外时同步删除本表对应行。[阶段划分和验收](../../docs/architecture-baseline.md)

| 来源 | 目标 | 类别 | 跨域引用 | 处置 |
| --- | --- | --- | --- | --- |
