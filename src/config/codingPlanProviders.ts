/**
 * Coding Plan 供应商的 base_url 路由表。
 *
 * 与后端 `src-tauri/src/services/coding_plan.rs::detect_provider` 保持一致：
 * 后端靠 `url.contains(...)` 做子串判断，前端这里用 RegExp 做同效匹配。
 * 新增供应商时改这一处即可（UsageScriptModal 下拉 + useProviderActions
 * 新建自动注入 + 托盘识别全部复用）。
 */
import { createUsageScript } from "@/types";
import { TEMPLATE_TYPES } from "@/config/constants";

export interface CodingPlanProviderEntry {
  /** 与后端 QuotaTier 的 `codingPlanProvider` 取值对齐 */
  id: "kimi" | "zhipu" | "zhipu_team" | "minimax" | "zenmux" | "volcengine";
  /** UsageScriptModal 下拉显示用 */
  label: string;
  /** base_url 匹配规则 */
  pattern: RegExp;
}

export const CODING_PLAN_PROVIDERS: readonly CodingPlanProviderEntry[] = [
  {
    id: "kimi",
    label: "Kimi For Coding",
    pattern: /api\.kimi\.com\/coding|agent-gw\.kimi\.com/i,
  },
  {
    id: "zhipu",
    label: "Zhipu GLM (智谱)",
    pattern: /bigmodel\.cn|api\.z\.ai/i,
  },
  {
    // 智谱团队套餐（Team Plan）。base_url 与个人版智谱（open.bigmodel.cn）相同，
    // 无法靠 base_url 自动区分——靠显式 codingPlanProvider === "zhipu_team" 路由。
    // 个人版 zhipu 排在前面，detectCodingPlanProvider 首匹配仍命中个人版，
    // 故团队版永不被 injectCodingPlanUsageScript 自动注入（必须用户手动选）。
    // pattern 仅占位（下拉展示用），实际不参与自动检测。
    id: "zhipu_team",
    label: "Zhipu GLM Team (智谱团队)",
    pattern: /bigmodel\.cn/i,
  },
  {
    id: "minimax",
    label: "MiniMax",
    pattern: /api\.minimaxi?\.com|api\.minimax\.io/i,
  },
  {
    id: "zenmux",
    label: "ZenMux",
    pattern: /zenmux\./i,
  },
  {
    // 火山方舟 Agent Plan / Coding Plan。base_url 形如
    // ark.cn-beijing.volces.com/api/coding[/v3]；与后端 detect_provider 的
    // `volces.com/api/coding` 子串判断同效。
    id: "volcengine",
    label: "火山方舟 (Volcengine)",
    pattern: /volces\.com\/api\/coding/i,
  },
] as const;

/** 根据 Base URL 自动检测 Coding Plan 供应商；未命中返回 null */
export function detectCodingPlanProvider(
  baseUrl: string | undefined | null,
): CodingPlanProviderEntry["id"] | null {
  if (!baseUrl) return null;
  for (const cp of CODING_PLAN_PROVIDERS) {
    if (cp.pattern.test(baseUrl)) return cp.id;
  }
  return null;
}

/**
 * 新建 Claude / Kimi Desktop / Kimi CLI 供应商时，若 base_url 命中 Coding Plan
 * 路由表，自动把 `meta.usage_script` 标记为 token_plan 并启用。
 *
 * - 仅在 `meta.usage_script` 完全缺失时注入，不覆盖用户/UsageScriptModal 已有配置
 * - Claude app：后端 `commands/provider.rs` 的 token_plan 分支读取
 *   `settings_config.env.ANTHROPIC_BASE_URL`
 * - Kimi Desktop/CLI app：base_url 在 `settings_config.base_url`（顶层），后端
 *   `resolve_native_credentials` 已支持 Kimi 凭据格式
 * - code 置空：Rust 端走专用 `coding_plan::get_coding_plan_quota`，不执行 JS 脚本
 */
export function injectCodingPlanUsageScript<
  T extends {
    settingsConfig?: Record<string, any>;
    meta?: Record<string, any>;
  },
>(appId: string, provider: T): T {
  if (provider.meta?.usage_script) return provider;

  // 不同 app 的 base_url 取值路径不同：Claude 在 env.ANTHROPIC_BASE_URL，
  // Kimi Desktop/CLI 在顶层 base_url。
  const baseUrl =
    appId === "kimi-desktop" || appId === "kimi-cli"
      ? provider.settingsConfig?.base_url
      : appId === "claude"
        ? provider.settingsConfig?.env?.ANTHROPIC_BASE_URL
        : undefined;

  const codingPlanProvider = detectCodingPlanProvider(
    typeof baseUrl === "string" ? baseUrl : null,
  );
  if (!codingPlanProvider) return provider;

  return {
    ...provider,
    meta: {
      ...(provider.meta ?? {}),
      usage_script: createUsageScript({
        enabled: true,
        templateType: TEMPLATE_TYPES.TOKEN_PLAN,
        codingPlanProvider,
      }),
    },
  };
}

/**
 * 判断 base_url 是否指向"无余额 API、适合用代理 token 日志展示用量"的供应商：
 *  - 本地模型服务（LM-Studio / Ollama / 本地 vLLM 等）
 *  - 免费套餐中转（OpenCode Zen 等）：没有余额查询端点，但用户需要知道已消耗
 *    多少 token 来判断免费额度还剩多少。走 LOCAL_TOKENS（读代理自身记录）。
 */
export function isLocalModelBaseUrl(
  baseUrl: string | undefined | null,
): boolean {
  if (!baseUrl) return false;
  const url = baseUrl.toLowerCase();
  return (
    /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/.test(
      url,
    ) ||
    /lmstudio|ollama|:1234\b|:11434\b/.test(url) ||
    // OpenCode Zen 免费套餐（opencode.ai/zen/*）：无余额 API，用代理 token 日志
    /opencode\.ai\/zen\b/.test(url)
  );
}

/**
 * 为本地模型供应商注入 LOCAL_TOKENS 用量脚本（LM-Studio / Ollama / localhost）。
 * 在 `injectCodingPlanUsageScript` 之后调用：coding plan 优先，未命中再试本地模型。
 */
export function injectLocalTokensUsageScript<
  T extends {
    settingsConfig?: Record<string, any>;
    meta?: Record<string, any>;
  },
>(appId: string, provider: T): T {
  if (provider.meta?.usage_script) return provider;

  const baseUrl = resolveBaseUrlForUsageInjection(
    appId,
    provider.settingsConfig,
  );
  if (!isLocalModelBaseUrl(typeof baseUrl === "string" ? baseUrl : null)) {
    return provider;
  }

  return {
    ...provider,
    meta: {
      ...(provider.meta ?? {}),
      usage_script: createUsageScript({
        enabled: true,
        templateType: TEMPLATE_TYPES.LOCAL_TOKENS,
      }),
    },
  };
}

/**
 * 按 app 解析供应商 base_url，用于判断是否该注入 LOCAL_TOKENS 用量脚本。
 * 覆盖所有走代理的 app（Claude / Codex / Gemini / GrokBuild / Kimi Desktop+CLI /
 * Hermes / OpenClaw）。OpenCode 不走代理，不在此列。
 * 与 `UsageScriptModal::getProviderCredentials` 的 base_url 取值保持一致。
 */
function resolveBaseUrlForUsageInjection(
  appId: string,
  config: Record<string, any> | undefined,
): string | undefined {
  if (!config) return undefined;
  const env = config.env ?? {};
  switch (appId) {
    case "claude":
    case "claude-desktop":
      return env.ANTHROPIC_BASE_URL;
    case "codex":
    case "grokbuild":
      // Codex / GrokBuild 的 base_url 在 TOML config 字符串里
      return extractBaseUrlFromTomlConfig(config.config);
    case "gemini":
      return env.GOOGLE_GEMINI_BASE_URL;
    case "kimi-desktop":
    case "kimi-cli":
    case "hermes":
      return config.base_url;
    case "openclaw":
      return config.baseUrl;
    default:
      return undefined;
  }
}

/** 从 TOML config 字符串里粗取 base_url（Codex / GrokBuild，仅用于用量注入探测）。 */
function extractBaseUrlFromTomlConfig(config: unknown): string | undefined {
  if (typeof config !== "string") return undefined;
  const m = config.match(/base_url\s*=\s*["']([^"']+)["']/);
  return m?.[1];
}
