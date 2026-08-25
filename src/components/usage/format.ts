export function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

export function fmtInt(
  value: unknown,
  locale?: string,
  fallback: string = "--",
): string {
  const num = parseFiniteNumber(value);
  if (num == null) return fallback;
  return new Intl.NumberFormat(locale).format(Math.trunc(num));
}

export function fmtUsd(
  value: unknown,
  digits: number,
  fallback: string = "--",
): string {
  const num = parseFiniteNumber(value);
  if (num == null) return fallback;
  return `$${num.toFixed(digits)}`;
}

function normalizeLanguageTag(language: string): string {
  return language.toLowerCase().replace(/_/g, "-");
}

function isTraditionalChineseLanguage(normalizedLanguage: string): boolean {
  return (
    normalizedLanguage === "zh-tw" ||
    normalizedLanguage.startsWith("zh-hant") ||
    normalizedLanguage.startsWith("zh-hk") ||
    normalizedLanguage.startsWith("zh-mo")
  );
}

export function getLocaleFromLanguage(language: string): string {
  if (!language) return "en-US";
  const normalized = normalizeLanguageTag(language);
  if (normalized === "zh") return "zh-CN";
  if (isTraditionalChineseLanguage(normalized)) {
    return "zh-TW";
  }
  if (normalized.startsWith("zh")) return "zh-CN";
  if (normalized.startsWith("ja")) return "ja-JP";
  return "en-US";
}

interface I18nLike {
  resolvedLanguage?: string;
  language?: string;
}

export function getResolvedLang(i18n: I18nLike): string {
  return i18n.resolvedLanguage || i18n.language || "en";
}

/**
 * Token 数量的紧凑显示。
 *
 * Why: 中日文用户期待 万/亿 量纲，英文用户期待 K/M/B。各语言按母语量纲
 * 换算，避免跨语言对比时心算换算。`compactDecimals=2` 用于 Hero 大数副标
 * （更精确），默认 1 位用于卡片副字段；亿/億 档固定 2 位小数，万/萬 档
 * 商 ≥ 100 时取整（"321 万"），否则保留小数（"8.6 万"）。
 */
function formatWanBased(
  value: number,
  decimals: 1 | 2,
  wanUnit: string,
  yiUnit: string,
  locale: string,
): string {
  if (value >= 1e8) return `${(value / 1e8).toFixed(2)} ${yiUnit}`;
  if (value >= 1e4) {
    const quotient = value / 1e4;
    const mantissa =
      quotient >= 100
        ? String(Math.round(quotient))
        : quotient.toFixed(decimals);
    return `${mantissa} ${wanUnit}`;
  }
  return value.toLocaleString(locale);
}

export function formatTokensShort(
  value: number,
  lang: string,
  compactDecimals: 1 | 2 = 1,
): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  const decimals = compactDecimals;
  const normalizedLang = normalizeLanguageTag(lang);
  if (isTraditionalChineseLanguage(normalizedLang)) {
    return formatWanBased(value, decimals, "萬", "億", "zh-TW");
  }
  if (normalizedLang.startsWith("zh")) {
    return formatWanBased(value, decimals, "万", "亿", "zh-CN");
  }
  if (normalizedLang.startsWith("ja")) {
    return formatWanBased(value, decimals, "万", "億", "ja-JP");
  }
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(decimals)}K`;
  return value.toLocaleString();
}
