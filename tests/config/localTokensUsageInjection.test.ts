import { describe, expect, it } from "vitest";
import {
  injectLocalTokensUsageScript,
  isLocalModelBaseUrl,
} from "@/config/codingPlanProviders";
import { TEMPLATE_TYPES } from "@/config/constants";

// injectLocalTokensUsageScript 返回类型是 T（输入类型），但总会注入 meta；
// 用这个 helper 绕过 TS 对返回值 meta 字段的推断。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const scriptOf = (out: any) => out?.meta?.usage_script as any;

describe("injectLocalTokensUsageScript — OpenCode Zen 跨 app 用量注入", () => {
  it("isLocalModelBaseUrl 命中 OpenCode Zen / 本地模型", () => {
    expect(isLocalModelBaseUrl("https://opencode.ai/zen/go/v1")).toBe(true);
    expect(isLocalModelBaseUrl("http://127.0.0.1:1234/v1")).toBe(true);
    expect(isLocalModelBaseUrl("http://localhost:11434/v1")).toBe(true);
    // 有余额 API 的官方端点不命中
    expect(isLocalModelBaseUrl("https://api.deepseek.com")).toBe(false);
    expect(isLocalModelBaseUrl(undefined)).toBe(false);
  });

  it("Claude app: env.ANTHROPIC_BASE_URL 命中 OpenCode Zen → 注入 LOCAL_TOKENS", () => {
    const out = injectLocalTokensUsageScript("claude", {
      settingsConfig: { env: { ANTHROPIC_BASE_URL: "https://opencode.ai/zen/go" } },
    });
    expect(scriptOf(out)?.templateType).toBe(TEMPLATE_TYPES.LOCAL_TOKENS);
    expect(scriptOf(out)?.enabled).toBe(true);
  });

  it("Codex app: 从 TOML config 提取 base_url 命中 OpenCode Zen → 注入", () => {
    const out = injectLocalTokensUsageScript("codex", {
      settingsConfig: {
        config: `model_provider = "custom"
model = "glm-5.2"

[model_providers.custom]
name = "opencode_go"
base_url = "https://opencode.ai/zen/go/v1"
wire_api = "responses"`,
      },
    });
    expect(scriptOf(out)?.templateType).toBe(TEMPLATE_TYPES.LOCAL_TOKENS);
  });

  it("Kimi Desktop/CLI app: settingsConfig.base_url 命中 OpenCode Zen → 注入", () => {
    for (const appId of ["kimi-desktop", "kimi-cli"] as const) {
      const out = injectLocalTokensUsageScript(appId, {
        settingsConfig: { base_url: "https://opencode.ai/zen/go/v1", model: "glm-5.2" },
      });
      expect(scriptOf(out)?.templateType).toBe(TEMPLATE_TYPES.LOCAL_TOKENS);
    }
  });

  it("Gemini app: env.GOOGLE_GEMINI_BASE_URL 命中 OpenCode Zen → 注入", () => {
    const out = injectLocalTokensUsageScript("gemini", {
      settingsConfig: { env: { GOOGLE_GEMINI_BASE_URL: "https://opencode.ai/zen/go" } },
    });
    expect(scriptOf(out)?.templateType).toBe(TEMPLATE_TYPES.LOCAL_TOKENS);
  });

  it("GrokBuild app: 从 TOML config 提取 base_url 命中 OpenCode Zen → 注入", () => {
    const out = injectLocalTokensUsageScript("grokbuild", {
      settingsConfig: {
        config: 'base_url = "https://opencode.ai/zen/go/v1"\n',
      },
    });
    expect(scriptOf(out)?.templateType).toBe(TEMPLATE_TYPES.LOCAL_TOKENS);
  });

  it("非 OpenCode Zen / 非本地模型的供应商不注入", () => {
    const out = injectLocalTokensUsageScript("claude", {
      settingsConfig: { env: { ANTHROPIC_BASE_URL: "https://api.deepseek.com" } },
    });
    expect(scriptOf(out)).toBeUndefined();
  });

  it("已有 usage_script 不覆盖", () => {
    const out = injectLocalTokensUsageScript("claude", {
      settingsConfig: { env: { ANTHROPIC_BASE_URL: "https://opencode.ai/zen/go" } },
      meta: { usage_script: { templateType: "balance", enabled: false } },
    });
    // 保持用户已有配置
    expect(scriptOf(out)?.templateType).toBe("balance");
  });
});
