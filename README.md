---
locale: en
translations:
  zh-CN: README.zh-CN.md
---
# Reasoning effort fallback

Keep the reasoning effort a client asks for when the upstream model supports it. For other values, choose a replacement per model. For example, a self-hosted DeepSeek model can receive `max` for `xhigh` and `high` for `medium`.

[中文说明](README.zh-CN.md)

## Install

Use New API v1.0.0-rc.50 or later. Sign in as Root.

1. In **Admin → Plugins**, install `uiharuayako_reasoning-effort` from **Community plugins** or upload [plugin.js](plugin.js). Activate the version if prompted.
2. In **Admin → Request processing**, click **Add** and select **Reasoning effort fallback**. The plugin runs on your existing channels with their existing URLs and credentials.
3. Edit **Model rules**. Each key must match the exact upstream model ID after channel model mapping. Under **Where it runs**, use **All requests** and **All models** to let the rules select the models, or narrow the scope.
4. Use **Try it** to run a sample, then enable and save the instance. Installing the plugin alone does not create an instance.

If you previously installed `reasoning-effort-fallback`, copy its custom rules to the new instance and disable the old instance. The two plugin keys are independent.

## Model rules

Paste the object directly into **Model rules**. Keep the entries you need and adjust them to your deployment. These are the defaults.

```json
{
  "deepseek-flash": {
    "supported": ["none", "low", "high", "max"],
    "fallback": "high"
  },
  "deepseek-ai/DeepSeek-V4.1-Flash-1017": {
    "supported": ["low", "high", "max"],
    "mapping": { "xhigh": "max", "medium": "high" },
    "fallback": "low"
  },
  "Qwen/Qwen4-35B-A3B": {
    "supported": ["off", "low", "high", "xhigh"],
    "fallback": "high"
  }
}
```

The first matching rule wins for each nonempty effort string.

1. Keep a value in `supported`, even if it also appears in `mapping`.
2. Look up any unsupported value in the optional `mapping`.
3. Use `fallback` if the mapping has no entry.

Mapping targets and the required fallback must belong to `supported`. Matching is case-sensitive. Unlisted models and requests without an effort are left alone.

## Try a request

For the self-hosted DeepSeek example, send this body to `POST /v1/chat/completions` on the gateway.

```json
{
  "model": "deepseek-ai/DeepSeek-V4.1-Flash-1017",
  "messages": [{ "role": "user", "content": "2 + 3 = ?" }],
  "reasoning_effort": "xhigh"
}
```

The upstream request should contain `"reasoning_effort": "max"`. Try `high` to verify that it stays `high`, or `minimal` to see the fallback `low`. If you renamed the model, update the sample too.

## Scope and limits

- Chat Completions supports `reasoning_effort`. Both Chat Completions and Responses (`POST /v1/responses`) also check `reasoning.effort` and `chat_template_kwargs.reasoning_effort` when present.
- On outbound Claude Messages and Gemini requests, the plugin checks `output_config.effort` and `generationConfig.thinkingConfig.thinkingLevel` respectively. The snake_case Gemini spelling is also supported.
- The plugin replaces existing effort values in place. It does not move fields between protocols or turn token budgets into effort levels. An adaptor may reject unsupported input before the outbound hook runs.
- Request body passthrough bypasses these hooks. Channel parameter overrides run later and can change the result.
- The plugin makes no external calls and adds no billing fields. Existing model billing still applies. Changing effort can change token use.
