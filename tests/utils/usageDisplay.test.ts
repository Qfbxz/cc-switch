import { describe, expect, it } from "vitest";
import { formatUsageDataSummary } from "@/utils/usageDisplay";

const labels = {
  invalid: "Invalid",
  remaining: "Remaining:",
  used: "Used:",
  noData: "No data",
};

describe("formatUsageDataSummary", () => {
  it("formats used percentage when remaining is omitted", () => {
    expect(
      formatUsageDataSummary(
        {
          planName: "Coco OpenRouter",
          used: 55,
          total: 100,
          unit: "%",
        },
        labels,
      ),
    ).toBe("[Coco OpenRouter] Used: 55%");
  });

  it("formats remaining when present", () => {
    expect(
      formatUsageDataSummary(
        {
          planName: "Balance",
          remaining: 12.5,
          unit: "USD",
        },
        labels,
      ),
    ).toBe("[Balance] Remaining: 12.50 USD");
  });

  it("formats invalid results without requiring quota fields", () => {
    expect(
      formatUsageDataSummary(
        {
          isValid: false,
          invalidMessage: "Unauthorized",
        },
        labels,
      ),
    ).toBe("Unauthorized");
  });

  it("shows neutral noData when no numeric fields are present (local model / empty response)", () => {
    // 回归：本地模型（LM-Studio 等）查不到余额时，脚本可能返回 { isValid: true }
    // 但不带 used/remaining/extra。旧逻辑会误报 "Invalid/已失效"，与"测试成功"矛盾。
    expect(
      formatUsageDataSummary(
        {
          planName: "LM Studio",
          unit: "USD",
        },
        labels,
      ),
    ).toBe("[LM Studio] No data");
  });

  it("compacts token units with locale units (local_tokens: OpenCode Zen / LM Studio)", () => {
    expect(
      formatUsageDataSummary(
        { planName: "LM Studio", used: 86_420, unit: "tokens" },
        labels,
        "zh-CN",
      ),
    ).toBe("[LM Studio] Used: 8.6 万 tokens");
    expect(
      formatUsageDataSummary(
        { planName: "OpenCode Zen", used: 156_000_000, unit: "tokens" },
        labels,
        "zh-CN",
      ),
    ).toBe("[OpenCode Zen] Used: 1.56 亿 tokens");
    expect(
      formatUsageDataSummary(
        { used: 1_500_000, unit: "tokens" },
        labels,
        "en-US",
      ),
    ).toBe("Used: 1.50M tokens");
  });
});
