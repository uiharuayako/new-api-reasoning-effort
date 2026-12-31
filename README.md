---
locale: en
translations:
  zh-CN: README.zh-CN.md
---
# Reasoning effort fallback

Set reasoning effort rules for each upstream model. By default, the plugin keeps supported values. For clients with three effort levels, you can give the mapping priority so that `medium` selects the model's normal effort and `high` selects its highest effort.

[中文说明](README.zh-CN.md)

## Install or update

Use New API v1.0.0-rc.50 or later. Sign in as Root.

1. Open **Admin → Plugins**. Search the [community marketplace](https://www.newapi.ai/en/plugins?plugin=46253223) for plugin code `46253223` or upload [plugin.js](plugin.js). Install the new version and activate it if prompted.
2. In **Admin → Request processing**, edit the existing **Reasoning effort fallback** instance. For a new installation, click **Add** and select the plugin. Existing v1.1.0 rules keep their priorities.
3. In **Model rules**, use the exact upstream model IDs after channel model mapping. In **Where it runs**, select the group that needs these rules. Remove overlapping effort overrides for the same requests.
4. Use **Try it** to inspect the outgoing body, then enable and save the instance.

If you used the standalone plugin `reasoning-effort-fallback`, copy its custom rules to the marketplace instance and disable the old instance. Running both can apply a mapping twice.

## Model rules

Both switches are optional booleans and default to `false`.

| Model setting | First match | Second match | Otherwise |
| --- | --- | --- | --- |
| `mapping_first` omitted or `false` | Keep a value in `supported` | Look up `mapping` | Use `fallback` |
| `mapping_first: true` | Look up `mapping` | Keep a value in `supported` | Use `fallback` |

The optional `mapping` and required `fallback` must produce values in `supported`. The plugin uses case-sensitive matching, skips unlisted models and leaves requests without an effort alone. Mapping results are final within an instance. For example, `medium` maps to `high` only once, even if `high` also maps to `max`.

For Chat Completions, `use_chat_template_kwargs: true` moves the resolved top-level `reasoning_effort` into `chat_template_kwargs.reasoning_effort`. If both fields are present, the top-level value wins. Other template options are preserved. Omit this switch for servers that read the top-level field.

## Three-level example

Paste this object directly into **Model rules** or merge the two entries with your existing rules. Adjust the model IDs and effort levels for your deployment.

```json
{
  "Qwen4-35B-A3B": {
    "supported": ["off", "low", "high", "xhigh"],
    "mapping_first": true,
    "mapping": { "medium": "high", "high": "xhigh", "max": "xhigh", "none": "off" },
    "fallback": "low",
    "use_chat_template_kwargs": true
  },
  "deepseek-v4.1-flash-1214": {
    "supported": ["low", "high", "max"],
    "mapping_first": true,
    "mapping": { "medium": "high", "high": "max", "xhigh": "max" },
    "fallback": "low"
  }
}
```

| Client input | Qwen template effort | DeepSeek top-level effort |
| --- | --- | --- |
| `low` | `low` | `low` |
| `medium` | `high` | `high` |
| `high` | `xhigh` | `max` |

These rules target clients that send the three levels above. The DeepSeek example sends unlisted values, including `none`, to `low`. If the server supports disabling thinking with `none` and you need that behavior, add `none` to its `supported` list.

## Try a request

Use this body with `POST /v1/chat/completions` on the gateway.

```json
{
  "model": "deepseek-v4.1-flash-1214",
  "messages": [{ "role": "user", "content": "2 + 3 = ?" }],
  "reasoning_effort": "medium"
}
```

The outgoing `reasoning_effort` should be `high`. Change the input to `high` and expect `max`. With the Qwen model ID, the same two inputs should produce `high` and `xhigh` under `chat_template_kwargs.reasoning_effort`.

## Scope and limits

- Chat Completions supports `reasoning_effort`. Chat Completions and Responses also check existing `reasoning.effort` and `chat_template_kwargs.reasoning_effort`.
- Outbound Claude Messages and Gemini requests use `output_config.effort` and `generationConfig.thinkingConfig.thinkingLevel` respectively. The snake_case Gemini spelling is also supported.
- Mapping-first rules run once on the outgoing body, after protocol conversion. An adaptor that rejects or drops the effort before this stage prevents the plugin from mapping it. Token budgets are left alone.
- Request body passthrough bypasses these hooks. Channel parameter overrides run later and can change the result.
- The plugin makes no external calls and adds no billing fields. Existing model billing still applies. Changing effort can change token use.
