/**
 * Kimi (kimi-code CLI + Desktop daimon) provider presets.
 * Kimi uses TOML config.toml; settingsConfig stores base_url/api_key/model.
 */
import type { ProviderCategory } from "../types";

export interface KimiProviderPreset {
  name: string;
  nameKey?: string;
  websiteUrl: string;
  apiKeyUrl?: string;
  settingsConfig: {
    base_url: string;
    api_key?: string;
    model?: string;
  };
  category?: ProviderCategory;
  isOfficial?: boolean;
  isPartner?: boolean;
  primePartner?: boolean;
  partnerPromotionKey?: string;
  templateValues?: Record<string, { label: string; value: string; placeholder?: string }>;
  theme?: { primary: string };
  icon?: string;
  iconColor?: string;
  isCustomTemplate?: boolean;
}

export const kimiProviderPresets: KimiProviderPreset[] = [
  {
    name: "Kimi (Moonshot)",
    websiteUrl: "https://platform.moonshot.cn/console",
    apiKeyUrl: "https://platform.moonshot.cn/console/api-keys",
    settingsConfig: { base_url: "https://api.moonshot.cn/v1", model: "kimi-k2.6" },
    category: "cn_official",
    isOfficial: true,
  },
  {
    name: "Kimi Coding",
    websiteUrl: "https://www.kimi.com/code/docs/",
    settingsConfig: { base_url: "https://api.kimi.com/coding/v1", model: "kimi-for-coding" },
    category: "cn_official",
    isOfficial: true,
  },
  {
    name: "Zhipu GLM",
    websiteUrl: "https://open.bigmodel.cn",
    settingsConfig: { base_url: "https://open.bigmodel.cn/api/coding/paas/v4", model: "glm-4.6" },
    category: "cn_official",
  },
  {
    name: "DeepSeek",
    websiteUrl: "https://platform.deepseek.com",
    settingsConfig: { base_url: "https://api.deepseek.com/v1", model: "deepseek-chat" },
    category: "cn_official",
  },
  {
    name: "MiniMax",
    websiteUrl: "https://platform.minimaxi.com",
    settingsConfig: { base_url: "https://api.minimaxi.com/v1", model: "MiniMax-M2.7" },
    category: "cn_official",
  },
  {
    name: "Custom",
    websiteUrl: "",
    settingsConfig: { base_url: "" },
    category: "custom",
    isCustomTemplate: true,
  },
];
