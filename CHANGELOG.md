---
changelogVersion: 1
plugin: "uiharuayako_reasoning-effort"
version: "1.2.0"
locale: en
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.2.0]

### Added

- Set `mapping_first` per model to map a supported input such as `high` to a different level, such as `max`. Existing rules still pass supported values through by default.
- Set `use_chat_template_kwargs` per model to move the resolved Chat Completions effort into `chat_template_kwargs.reasoning_effort` and preserve other template options.
