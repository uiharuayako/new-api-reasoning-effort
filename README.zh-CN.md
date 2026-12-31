---
locale: zh-CN
---
# 推理强度回退

按上游模型设置推理强度。默认优先透传模型支持的档位。如果客户端只有低、中、高三档，可以给特定模型开启映射优先，让中档使用模型的常规强度，高档使用最高强度。

## 安装或更新

使用 New API v1.0.0-rc.50 或更高版本，以 Root 身份登录。

1. 打开「管理员 → 插件」，在[社区插件市场](https://www.newapi.ai/zh/plugins?plugin=46253223)搜索插件码 `46253223`，也可以直接上传 [plugin.js](plugin.js)。安装新版本后，如提示待激活，点击「立即激活」。
2. 在「管理员 → 请求处理」中编辑已有的「推理强度回退」实例。首次安装请点「添加」并选择该插件。v1.1.0 的规则升级后沿用原有优先级。
3. 「模型规则」中的模型名填写渠道完成模型映射后的上游模型 ID。在「用在哪里」中选择需要适配的分组，移除其他规则中会重复改写这些请求强度的部分。
4. 在「试一试」中检查发往上游的请求体，确认后启用并保存实例。

如果之前手动安装了 `reasoning-effort-fallback`，请将自定义规则复制到市场版实例并停用旧实例。两个实例同时运行可能会重复映射。

## 模型规则

每个模型可以单独设置两个布尔开关，默认均为 `false`。

| 优先级设置 | 第一步 | 未命中时 | 均未命中时 |
| --- | --- | --- | --- |
| 省略 `mapping_first` 或设为 `false` | 透传 `supported` 中的值 | 查 `mapping` | 使用 `fallback` |
| `mapping_first: true` | 查 `mapping` | 透传 `supported` 中的值 | 使用 `fallback` |

`mapping` 可选，`fallback` 必填。映射目标和回退值都必须在 `supported` 中。模型名和档位区分大小写。未配置的模型、未指定强度的请求保持原样。每个实例只映射一次。即使 `high` 还会映射到 `max`，输入 `medium` 命中 `high` 后也会停止。

对于 Chat Completions，`use_chat_template_kwargs: true` 会把处理后的顶层 `reasoning_effort` 移到 `chat_template_kwargs.reasoning_effort`。两处都有值时以顶层为准，保留其他模板参数。上游读取顶层字段时请省略此开关。

## 三档客户端示例

可将下面的 JSON 直接填入「模型规则」，或把两条规则合并到现有配置中。请按实际部署调整模型名和档位。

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

| 客户端输入 | Qwen 模板参数 | DeepSeek 顶层参数 |
| --- | --- | --- |
| `low` | `low` | `low` |
| `medium` | `high` | `high` |
| `high` | `xhigh` | `max` |

这份配置面向只发送上述三档的客户端。DeepSeek 示例会把 `none` 等未列出的值回退到 `low`。如果服务支持用 `none` 关闭思考，且需要保留此行为，请在 DeepSeek 的 `supported` 中加入 `none`。

## 试运行

在网关的 `POST /v1/chat/completions` 接口使用以下请求体。

```json
{
  "model": "deepseek-v4.1-flash-1214",
  "messages": [{ "role": "user", "content": "2 + 3 = ?" }],
  "reasoning_effort": "medium"
}
```

发往上游的 `reasoning_effort` 应为 `high`。输入改成 `high` 时应为 `max`。换成 Qwen 的模型 ID 后，这两个输入在 `chat_template_kwargs.reasoning_effort` 中应分别得到 `high` 和 `xhigh`。

## 适用范围与限制

- Chat Completions 支持 `reasoning_effort`。Chat Completions 和 Responses 还会检查已有的 `reasoning.effort` 和 `chat_template_kwargs.reasoning_effort`。
- 发往 Claude Messages 和 Gemini 的请求分别检查 `output_config.effort` 和 `generationConfig.thinkingConfig.thinkingLevel`，也支持 Gemini 的下划线写法。
- 映射优先的规则在协议转换后对出站请求体执行一次。如果适配器在转换时拒绝请求或丢弃强度字段，插件就无法改写该字段。插件不换算 token 预算。
- 开启请求体透传会跳过插件处理。渠道参数覆盖稍后执行，可能再次改写强度。
- 插件不发起外部请求，不增加计费字段。模型仍按原有规则计费，强度变化可能影响 token 用量。
