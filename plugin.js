// Standalone New API request processing plugin, v1.0.0-rc.50 or later.
export const meta = {
  apiVersion: 1,
  key: "uiharuayako_reasoning-effort",
  version: "1.1.0",
  author: { name: "uiharuayako", url: "https://github.com/uiharuayako" },
  name: { en: "Reasoning effort fallback", zh: "推理强度回退" },
  description: {
    en: "Keep supported reasoning efforts, then use a per-model mapping or fallback",
    zh: "保留模型支持的推理强度，不支持时按映射表转换，未命中则回退",
  },
  configSchema: {
    type: "object",
    properties: {
      rules: {
        type: "object",
        format: "json",
        title: { en: "Model rules", zh: "模型规则" },
        description: {
          en: "Use exact upstream model IDs. Check supported first, then optional mapping, then fallback. All mapping targets and fallback must be in supported",
          zh: "按上游模型 ID 精确匹配。优先透传 supported 中的值，再查可选的 mapping，最后用 fallback。映射目标和回退值都必须在 supported 中",
        },
        default: {
          "deepseek-flash": { supported: ["none", "low", "high", "max"], fallback: "high" },
          "deepseek-ai/DeepSeek-V4.1-Flash-1017": {
            supported: ["low", "high", "max"],
            mapping: { xhigh: "max", medium: "high" },
            fallback: "low",
          },
          "Qwen/Qwen4-35B-A3B": { supported: ["off", "low", "high", "xhigh"], fallback: "high" },
        },
      },
    },
  },
  samples: [
    {
      name: { en: "DeepSeek keeps high", zh: "DeepSeek 透传 high" },
      format: "openai",
      body: {
        model: "deepseek-ai/DeepSeek-V4.1-Flash-1017",
        messages: [{ role: "user", content: "2 + 3 = ?" }],
        reasoning_effort: "high",
      },
    },
    {
      name: { en: "DeepSeek maps xhigh to max", zh: "DeepSeek 将 xhigh 映射到 max" },
      format: "openai_responses",
      body: { model: "deepseek-ai/DeepSeek-V4.1-Flash-1017", input: "2 + 3 = ?", reasoning: { effort: "xhigh" } },
    },
    {
      name: { en: "DeepSeek falls back from minimal to low", zh: "DeepSeek 将 minimal 回退到 low" },
      format: "openai",
      body: {
        model: "deepseek-ai/DeepSeek-V4.1-Flash-1017",
        messages: [{ role: "user", content: "2 + 3 = ?" }],
        reasoning_effort: "minimal",
      },
    },
  ],
};

export function validateConfig(config) {
  for (const model of Object.keys(config.rules)) {
    const rule = config.rules[model];
    if (!model || model.trim() !== model) throw new Error("Expected a non-empty model ID without surrounding spaces");
    if (!rule || !Array.isArray(rule.supported) || !rule.supported.length) {
      throw new Error(model + " needs a non-empty supported array");
    }
    for (const level of rule.supported) {
      if (typeof level !== "string" || !level || level.trim() !== level) {
        throw new Error(model + " needs non-empty effort names without surrounding spaces");
      }
    }
    if (!rule.supported.includes(rule.fallback)) throw new Error(model + " requires fallback to be in supported");
    if (rule.mapping === undefined) continue;
    if (!rule.mapping || typeof rule.mapping !== "object" || Array.isArray(rule.mapping)) {
      throw new Error(model + " needs a mapping object");
    }
    for (const [input, output] of Object.entries(rule.mapping)) {
      if (!input || input.trim() !== input) throw new Error(model + " has an invalid mapping key");
      if (!rule.supported.includes(output)) throw new Error(model + " requires mapping[" + input + "] to be in supported");
    }
  }
}

function modelRule(ctx) {
  const model = ctx.upstreamModel || ctx.model;
  const rules = ctx.config.rules;
  return Object.prototype.hasOwnProperty.call(rules, model) ? rules[model] : null;
}

function replacementEffort(rule, current) {
  if (typeof current !== "string" || !current || rule.supported.includes(current)) return;
  if (rule.mapping && Object.prototype.hasOwnProperty.call(rule.mapping, current)) return rule.mapping[current];
  return rule.fallback;
}

// New API accepts only these values for reasoning.set. Vendor-specific
// strings such as Qwen's "off" can still be handled in the outbound JSON.
const HOST_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

export function request(ctx, req) {
  if (ctx.format !== "openai" && ctx.format !== "openai_responses") return { action: "continue" };
  const rule = modelRule(ctx);
  if (!rule) return { action: "continue" };
  const current = req.summary?.reasoningEffort;
  const target = replacementEffort(rule, current);
  if (!target || !HOST_EFFORTS.includes(current) || !HOST_EFFORTS.includes(target)) return { action: "continue" };

  // The summary can also come from an on/off switch or a numeric budget.
  // Leave those controls intact. The host resolves @effort before this hook.
  const body = req.body;
  if (body.thinking || body.reasoning?.enabled != null || body.reasoning?.max_tokens != null) {
    return { action: "continue" };
  }
  return { action: "continue", effects: [{ type: "reasoning.set", effort: target, override: true }] };
}

// Only replace existing fields. This also covers native template options
// and efforts that an adaptor rendered during protocol conversion.
export function outbound(ctx, req) {
  const rule = modelRule(ctx);
  if (!rule) return { action: "continue" };
  const body = req.body;
  const ops = [];
  function check(path, value) {
    const target = replacementEffort(rule, value);
    if (target) ops.push({ op: "replace", path, value: target });
  }
  if (ctx.format === "openai" || ctx.format === "openai_responses") {
    if (ctx.format === "openai") check("/reasoning_effort", body.reasoning_effort);
    check("/reasoning/effort", body.reasoning?.effort);
    check("/chat_template_kwargs/reasoning_effort", body.chat_template_kwargs?.reasoning_effort);
  } else if (ctx.format === "claude") {
    check("/output_config/effort", body.output_config?.effort);
  } else if (ctx.format === "gemini") {
    check("/generationConfig/thinkingConfig/thinkingLevel", body.generationConfig?.thinkingConfig?.thinkingLevel);
    check("/generation_config/thinking_config/thinking_level", body.generation_config?.thinking_config?.thinking_level);
  }
  if (!ops.length) return { action: "continue" };
  return { action: "continue", effects: [{ type: "json.patch", ops }] };
}
