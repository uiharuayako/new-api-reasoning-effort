---
locale: zh-CN
---
# 推理强度回退

按上游模型处理客户端传入的推理强度。模型支持的档位直接透传，其他档位按映射表转换，未命中时使用回退值。比如自部署的 DeepSeek 可以把 `xhigh` 转成 `max`，把 `medium` 转成 `high`。

## 安装与启用

使用 New API v1.0.0-rc.50 或更高版本，以 Root 身份登录。

1. 打开「管理员 → 插件」，从「插件市场 → 社区插件」安装 `uiharuayako_reasoning-effort`，也可以直接上传 [plugin.js](plugin.js)。如果提示待激活，点击「立即激活」。
2. 打开「管理员 → 请求处理」，点击「添加」，选择「推理强度回退」。插件沿用已有渠道的地址和密钥，无需新建渠道。
3. 在「模型规则」中填写渠道完成模型映射后的上游模型 ID。「用在哪里」可保留「所有请求」和「所有模型」，由规则筛选模型，也可以缩小范围。
4. 在右侧「试一试」中选择示例并点击「运行」。确认结果后，打开「已启用」并保存。安装插件后还需要这一步才能让实例生效。

如果已安装旧版 `reasoning-effort-fallback`，请把自定义规则复制到新实例，并停用旧实例。两个插件的标识不同，配置相互独立。

## 模型规则

将下面的 JSON 直接填入「模型规则」。示例与内置默认值一致，可按部署情况保留需要的条目并调整档位。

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

插件按下列顺序处理非空的强度字符串，命中后停止。

1. 输入在 `supported` 中时原样透传，即使 `mapping` 也包含这个输入。
2. 输入不受支持时，查找可选的 `mapping`，命中就使用对应值。
3. 没有匹配的映射时，使用 `fallback`。

`fallback` 为必填项。映射目标和回退值都必须在 `supported` 中。模型名和档位区分大小写。未配置的模型和未指定强度的请求保持原样。

## 试运行

以自部署的 DeepSeek 为例，在网关的 `POST /v1/chat/completions` 接口使用以下请求体。

```json
{
  "model": "deepseek-ai/DeepSeek-V4.1-Flash-1017",
  "messages": [{ "role": "user", "content": "2 + 3 = ?" }],
  "reasoning_effort": "xhigh"
}
```

发往上游的 `reasoning_effort` 应为 `max`。输入改成 `high` 时仍为 `high`，改成 `minimal` 时回退到 `low`。如果修改了规则里的模型名，试运行时也要修改示例中的模型名。

## 适用范围与限制

- Chat Completions 支持 `reasoning_effort`。Chat Completions 和 Responses（`POST /v1/responses`）还会检查已有的 `reasoning.effort` 和 `chat_template_kwargs.reasoning_effort`。
- 发往 Claude Messages 和 Gemini 的请求分别检查 `output_config.effort` 和 `generationConfig.thinkingConfig.thinkingLevel`，也支持 Gemini 的下划线写法。
- 插件只改写强度值，保留字段位置，也不把 token 预算换算成档位。如果适配器在协议转换时拒绝了请求，插件就无法在发送前改写参数。
- 开启请求体透传会跳过这两个处理阶段。渠道参数覆盖稍后执行，可能再次改写强度。
- 插件不发起外部请求，不增加计费字段。模型仍按原有规则计费，强度变化可能影响 token 用量。
