import { describe, expect, it } from "vitest";
import {
  formatTokensShort,
  getLocaleFromLanguage,
} from "@/components/usage/format";

describe("usage format helpers", () => {
  it("formats Simplified Chinese tokens with 万/亿 tiers", () => {
    expect(formatTokensShort(12_345, "zh-CN")).toBe("1.2 万");
    expect(formatTokensShort(1_500_000, "zh-CN")).toBe("150 万");
    expect(formatTokensShort(123_456_789, "zh-CN", 2)).toBe("1.23 亿");
  });

  it("formats Traditional Chinese token units with Traditional 萬/億 tiers", () => {
    expect(formatTokensShort(12_345, "zh-TW")).toBe("1.2 萬");
    expect(formatTokensShort(1_500_000, "zh-TW")).toBe("150 萬");
    expect(formatTokensShort(123_456_789, "zh-Hant", 2)).toBe("1.23 億");
  });

  it("keeps English K/M/B formatting", () => {
    expect(formatTokensShort(1_500, "en-US")).toBe("1.5K");
    expect(formatTokensShort(1_500_000, "en-US")).toBe("1.50M");
    expect(formatTokensShort(1_500_000_000, "en-US")).toBe("1.50B");
  });

  it("resolves Traditional Chinese locale aliases", () => {
    expect(getLocaleFromLanguage("zh_TW")).toBe("zh-TW");
    expect(getLocaleFromLanguage("zh-HK")).toBe("zh-TW");
  });
});
