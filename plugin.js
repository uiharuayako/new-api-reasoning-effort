// Standalone New API request processing plugin, v1.0.0-rc.50 or later.
export const meta = {
  apiVersion: 1,
  key: "uiharuayako_reasoning-effort",
  version: "1.2.0",
  author: { name: "uiharuayako", url: "https://github.com/uiharuayako" },
  name: { en: "Reasoning effort fallback", zh: "推理强度回退" },
  description: {
    en: "Choose passthrough or mapping first and set a fallback for each model",
    zh: "按模型选择推理强度透传优先或映射优先，并设置回退值",
  },
  configSchema: {
    type: "object",
    properties: {
      rules: {
        type: "object",
        format: "json",
        title: { en: "Model rules", zh: "模型规则" },
        description: {
          en: "Match upstream model IDs exactly. Set mapping_first to true to check mapping before supported. Mapping targets and fallback must be in supported. Set use_chat_template_kwargs to true to move Chat effort into template options",
          zh: "按上游模型 ID 精确匹配。默认优先透传 supported 中的值，mapping_first 设为 true 时先查 mapping。映射目标和 fallback 必须在 supported 中。use_chat_template_kwargs 设为 true 时将 Chat 顶层强度移到模板参数中",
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
    for (const option of ["mapping_first", "use_chat_template_kwargs"]) {
      if (rule[option] !== undefined && typeof rule[option] !== "boolean") {
        throw new Error(model + " requires " + option + " to be a boolean");
      }
    }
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
  if (typeof current !== "string" || !current) return;
  const supported = rule.supported.includes(current);
  if (supported && !rule.mapping_first) return;
  if (rule.mapping && Object.prototype.hasOwnProperty.call(rule.mapping, current)) return rule.mapping[current];
  if (!supported) return rule.fallback;
}

// New API accepts only these values for reasoning.set. Vendor-specific
// strings such as Qwen's "off" can still be handled in the outbound JSON.
const HOST_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

export function request(ctx, req) {
  if (ctx.format !== "openai" && ctx.format !== "openai_responses") return { action: "continue" };
  const rule = modelRule(ctx);
  // Mapping-first rules run once in outbound. Applying them at both stages
  // would turn medium -> high -> max in a single request.
  if (!rule || rule.mapping_first) return { action: "continue" };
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

// Only act on an existing effort, including fields produced by the adaptor.
export function outbound(ctx, req) {
  const rule = modelRule(ctx);
  if (!rule) return { action: "continue" };
  const body = req.body;
  const ops = [];
  function check(path, value) {
    const target = replacementEffort(rule, value);
    if (target && target !== value) ops.push({ op: "replace", path, value: target });
  }
  if (ctx.format === "openai" || ctx.format === "openai_responses") {
    const chatEffort = ctx.format === "openai" ? body.reasoning_effort : undefined;
    check("/reasoning_effort", chatEffort);
    check("/reasoning/effort", body.reasoning?.effort);
    if (rule.use_chat_template_kwargs && typeof chatEffort === "string" && chatEffort) {
      if (body.chat_template_kwargs == null) {
        ops.push({ op: "add", path: "/chat_template_kwargs", value: {} });
      }
      ops.push({ op: "move", from: "/reasoning_effort", path: "/chat_template_kwargs/reasoning_effort" });
    } else {
      check("/chat_template_kwargs/reasoning_effort", body.chat_template_kwargs?.reasoning_effort);
    }
  } else if (ctx.format === "claude") {
    check("/output_config/effort", body.output_config?.effort);
  } else if (ctx.format === "gemini") {
    check("/generationConfig/thinkingConfig/thinkingLevel", body.generationConfig?.thinkingConfig?.thinkingLevel);
    check("/generation_config/thinking_config/thinking_level", body.generation_config?.thinking_config?.thinking_level);
  }
  if (!ops.length) return { action: "continue" };
  return { action: "continue", effects: [{ type: "json.patch", ops }] };
}
