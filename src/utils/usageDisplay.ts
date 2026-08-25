import { formatTokensShort } from "@/components/usage/format";
import type { UsageData } from "@/types";

interface UsageSummaryLabels {
  invalid: string;
  remaining: string;
  used: string;
  /** 无可展示数据（但 isValid 不为 false）时的中性占位，避免误报"已失效"。 */
  noData: string;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toString() : value.toFixed(2);
}

/** token 类单位（local_tokens：OpenCode Zen 免费模型 / LM Studio）走紧凑显示
 * （中文 万/亿，英文 K/M/B），与用量页 formatTokensShort 一致。 */
function isTokenUnit(unit: string | undefined): boolean {
  return !!unit && unit.toLowerCase().includes("token");
}

function formatValue(value: number, unit?: string, lang?: string): string {
  if (!unit) {
    return formatNumber(value);
  }
  if (isTokenUnit(unit)) {
    return `${formatTokensShort(value, lang ?? "en")} ${unit}`;
  }

  return unit === "%"
    ? `${formatNumber(value)}%`
    : `${formatNumber(value)} ${unit}`;
}

/** extra 为 JSON 明细（如 local_tokens 的 {requests/input/output/cacheRead}）时
 * 不展示：UI 里显示原始 JSON 太噪，纯文本 extra（如重置日期）保留。 */
export function isJsonExtra(extra: string): boolean {
  return extra.trim().startsWith("{");
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function formatUsed(
  data: UsageData,
  labels: UsageSummaryLabels,
  lang?: string,
): string | null {
  if (!isNumber(data.used)) {
    return null;
  }

  if (isNumber(data.total) && data.total > 0) {
    const usedPercent = (data.used / data.total) * 100;

    if (data.unit === "%" && data.total === 100) {
      return `${labels.used} ${formatValue(data.used, "%", lang)}`;
    }

    return `${labels.used} ${formatNumber(usedPercent)}%`;
  }

  return `${labels.used} ${formatValue(data.used, data.unit, lang)}`;
}

export function formatUsageDataSummary(
  data: UsageData,
  labels: UsageSummaryLabels,
  lang?: string,
): string {
  const planPrefix = data.planName ? `[${data.planName}] ` : "";

  if (data.isValid === false) {
    return `${planPrefix}${data.invalidMessage || labels.invalid}`;
  }

  const extra =
    data.extra && !isJsonExtra(data.extra) ? data.extra : null;

  const parts = [
    formatUsed(data, labels, lang),
    isNumber(data.remaining)
      ? `${labels.remaining} ${formatValue(data.remaining, data.unit, lang)}`
      : null,
    extra,
  ].filter((part): part is string => Boolean(part));

  // 关键：parts 为空（脚本没返回 used/remaining/extra）时不能回退成 labels.invalid
  // （"已失效"），否则本地模型/空响应会显示"成功！已失效"这种自相矛盾的结果。
  // isValid !== false 说明凭据本身没问题，只是没有可展示的数值 → 用中性占位。
  return `${planPrefix}${parts.join(" / ") || labels.noData}`;
}
