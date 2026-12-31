---
changelogVersion: 1
plugin: "uiharuayako_reasoning-effort"
version: "1.2.0"
locale: zh-CN
---
# Changelog

## [1.2.0]

### Added

- 可按模型开启 `mapping_first`，将模型已支持的 `high` 映射到 `max` 等其他档位。旧规则默认仍优先透传。
- 可按模型开启 `use_chat_template_kwargs`，将 Chat Completions 处理后的推理强度移到 `chat_template_kwargs.reasoning_effort`，保留其他模板参数。
