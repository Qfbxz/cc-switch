import { useState, useCallback } from "react";
import type { AppId } from "@/lib/api";
import { useProvidersQuery } from "@/lib/query/queries";

interface UseKimiFormStateParams {
  initialData?: {
    settingsConfig?: Record<string, unknown>;
  };
  appId: AppId;
  providerId?: string;
  onSettingsConfigChange: (config: string) => void;
  getSettingsConfig: () => string;
}

const KIMI_DEFAULT_CONFIG_OBJ = {
  base_url: "",
  api_key: "",
  model: "",
  wire_api: "kimi",
  models: [] as KimiModel[],
} as const;

export const KIMI_DEFAULT_CONFIG = JSON.stringify(
  KIMI_DEFAULT_CONFIG_OBJ,
  null,
  2,
);

/**
 * Kimi provider 协议类型（对应 config.toml 里 provider 的 type 字段）。
 * 逆向自 Kimi Desktop daimon + Kimi CLI(kimi-code)二进制：
 * - kimi: Kimi 专属协议（官方 agent-gw.kimi.com，chat/completions 变体）
 * - anthropic: Anthropic Messages 协议（/v1/messages）
 * - openai: OpenAI Chat Completions 协议（第三方 OpenAI 兼容供应商）
 * - responses: OpenAI Responses 协议（kimi-code 原生）
 */
export type KimiWireApi =
  | "kimi"
  | "anthropic"
  | "openai"
  | "chat_completions"
  | "responses";

/** Kimi 模型条目（OpenAI 兼容 /v1/models 返回） */
export interface KimiModel {
  id: string;
  name?: string;
  context_length?: number;
}

/** Kimi 高级设置（可选，写入 config.toml 顶层字段） */
export interface KimiAdvancedSettings {
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  timeout?: number;
  extra_headers?: Record<string, string>;
}

/** 模型映射：请求模型名 → 实际模型 ID */
export type KimiModelMappings = Record<string, string>;

export interface KimiFormState {
  kimiProviderKey: string;
  setKimiProviderKey: (key: string) => void;
  kimiBaseUrl: string;
  kimiApiKey: string;
  kimiModel: string;
  kimiWireApi: KimiWireApi;
  kimiModels: KimiModel[];
  kimiAdvanced: KimiAdvancedSettings;
  kimiModelMappings: KimiModelMappings;
  existingKimiKeys: string[];
  handleKimiBaseUrlChange: (baseUrl: string) => void;
  handleKimiApiKeyChange: (apiKey: string) => void;
  handleKimiModelChange: (model: string) => void;
  handleKimiWireApiChange: (wireApi: KimiWireApi) => void;
  handleKimiModelsChange: (models: KimiModel[]) => void;
  handleKimiAdvancedChange: (settings: KimiAdvancedSettings) => void;
  handleKimiModelMappingsChange: (mappings: KimiModelMappings) => void;
  resetKimiState: (config?: {
    base_url?: string;
    api_key?: string;
    model?: string;
    wire_api?: KimiWireApi;
    models?: KimiModel[];
    temperature?: number;
    top_p?: number;
    max_tokens?: number;
    timeout?: number;
    extra_headers?: Record<string, string>;
    model_mappings?: KimiModelMappings;
  }) => void;
}

function parseKimiField<T>(
  initialData: UseKimiFormStateParams["initialData"],
  field: string,
  fallback: T,
): T {
  try {
    if (initialData?.settingsConfig) {
      const val = initialData.settingsConfig[field];
      if (val !== undefined && val !== null) return val as T;
    }
    return (
      ((KIMI_DEFAULT_CONFIG_OBJ as Record<string, unknown>)[field] as T) ||
      fallback
    );
  } catch {
    return fallback;
  }
}

export function useKimiFormState({
  initialData,
  appId,
  providerId,
  onSettingsConfigChange,
  getSettingsConfig,
}: UseKimiFormStateParams): KimiFormState {
  const isKimi = appId === "kimi-desktop" || appId === "kimi-cli";

  const { data: kimiProvidersData } = useProvidersQuery(appId);
  const existingKimiKeys = (() => {
    if (!isKimi || !kimiProvidersData?.providers) return [];
    return Object.keys(kimiProvidersData.providers).filter(
      (k) => k !== providerId,
    );
  })();

  const [kimiProviderKey, setKimiProviderKey] = useState<string>(() => {
    if (!isKimi) return "";
    return providerId || "";
  });

  const [kimiBaseUrl, setKimiBaseUrl] = useState<string>(() => {
    if (!isKimi) return "";
    return parseKimiField(initialData, "base_url", "");
  });

  const [kimiApiKey, setKimiApiKey] = useState<string>(() => {
    if (!isKimi) return "";
    return parseKimiField(initialData, "api_key", "");
  });

  const [kimiModel, setKimiModel] = useState<string>(() => {
    if (!isKimi) return "";
    return parseKimiField(initialData, "model", "");
  });

  const [kimiWireApi, setKimiWireApi] = useState<KimiWireApi>(() => {
    if (!isKimi) return "kimi";
    return parseKimiField<KimiWireApi>(initialData, "wire_api", "kimi");
  });

  const [kimiModels, setKimiModels] = useState<KimiModel[]>(() => {
    if (!isKimi) return [];
    return parseKimiField<KimiModel[]>(initialData, "models", []);
  });

  const [kimiAdvanced, setKimiAdvanced] = useState<KimiAdvancedSettings>(() => {
    if (!isKimi) return {};
    const sc = initialData?.settingsConfig ?? {};
    const advanced: KimiAdvancedSettings = {};
    if (sc.temperature !== undefined)
      advanced.temperature = sc.temperature as number;
    if (sc.top_p !== undefined) advanced.top_p = sc.top_p as number;
    if (sc.max_tokens !== undefined)
      advanced.max_tokens = sc.max_tokens as number;
    if (sc.timeout !== undefined) advanced.timeout = sc.timeout as number;
    if (sc.extra_headers && typeof sc.extra_headers === "object")
      advanced.extra_headers = sc.extra_headers as Record<string, string>;
    return advanced;
  });

  const [kimiModelMappings, setKimiModelMappings] = useState<KimiModelMappings>(
    () => {
      if (!isKimi) return {};
      const mm = initialData?.settingsConfig?.model_mappings;
      return mm && typeof mm === "object" ? (mm as KimiModelMappings) : {};
    },
  );

  const updateKimiConfig = useCallback(
    (updater: (config: Record<string, unknown>) => void) => {
      try {
        const config = JSON.parse(getSettingsConfig() || KIMI_DEFAULT_CONFIG);
        updater(config);
        onSettingsConfigChange(JSON.stringify(config, null, 2));
      } catch {
        // ignore
      }
    },
    [getSettingsConfig, onSettingsConfigChange],
  );

  const handleKimiBaseUrlChange = useCallback(
    (baseUrl: string) => {
      setKimiBaseUrl(baseUrl);
      updateKimiConfig((config) => {
        config.base_url = baseUrl.trim().replace(/\/+$/, "");
      });
    },
    [updateKimiConfig],
  );

  const handleKimiApiKeyChange = useCallback(
    (apiKey: string) => {
      setKimiApiKey(apiKey);
      updateKimiConfig((config) => {
        config.api_key = apiKey;
      });
    },
    [updateKimiConfig],
  );

  const handleKimiModelChange = useCallback(
    (model: string) => {
      setKimiModel(model);
      updateKimiConfig((config) => {
        config.model = model;
      });
    },
    [updateKimiConfig],
  );

  const handleKimiWireApiChange = useCallback(
    (wireApi: KimiWireApi) => {
      setKimiWireApi(wireApi);
      updateKimiConfig((config) => {
        config.wire_api = wireApi;
      });
    },
    [updateKimiConfig],
  );

  const handleKimiModelsChange = useCallback(
    (models: KimiModel[]) => {
      setKimiModels(models);
      updateKimiConfig((config) => {
        if (models.length === 0) {
          delete config.models;
        } else {
          config.models = models;
        }
      });
    },
    [updateKimiConfig],
  );

  const handleKimiAdvancedChange = useCallback(
    (settings: KimiAdvancedSettings) => {
      setKimiAdvanced(settings);
      updateKimiConfig((config) => {
        // 清理 undefined / 空值，避免 config.toml 出现空字段
        const fields: (keyof KimiAdvancedSettings)[] = [
          "temperature",
          "top_p",
          "max_tokens",
          "timeout",
          "extra_headers",
        ];
        for (const f of fields) {
          const val = settings[f];
          if (val === undefined || val === null) {
            delete config[f];
          } else if (f === "extra_headers") {
            const headers = val as Record<string, string>;
            if (Object.keys(headers).length === 0) {
              delete config[f];
            } else {
              config[f] = headers;
            }
          } else {
            config[f] = val;
          }
        }
      });
    },
    [updateKimiConfig],
  );

  const handleKimiModelMappingsChange = useCallback(
    (mappings: KimiModelMappings) => {
      setKimiModelMappings(mappings);
      updateKimiConfig((config) => {
        if (Object.keys(mappings).length === 0) {
          delete config.model_mappings;
        } else {
          config.model_mappings = mappings;
        }
      });
    },
    [updateKimiConfig],
  );

  const resetKimiState = useCallback(
    (config?: {
      base_url?: string;
      api_key?: string;
      model?: string;
      wire_api?: KimiWireApi;
      models?: KimiModel[];
      temperature?: number;
      top_p?: number;
      max_tokens?: number;
      timeout?: number;
      extra_headers?: Record<string, string>;
      model_mappings?: KimiModelMappings;
    }) => {
      setKimiProviderKey("");
      setKimiBaseUrl(config?.base_url || "");
      setKimiApiKey(config?.api_key || "");
      setKimiModel(config?.model || "");
      setKimiWireApi(config?.wire_api ?? "kimi");
      setKimiModels(config?.models ?? []);
      const advanced: KimiAdvancedSettings = {};
      if (config?.temperature !== undefined)
        advanced.temperature = config.temperature;
      if (config?.top_p !== undefined) advanced.top_p = config.top_p;
      if (config?.max_tokens !== undefined)
        advanced.max_tokens = config.max_tokens;
      if (config?.timeout !== undefined) advanced.timeout = config.timeout;
      if (config?.extra_headers) advanced.extra_headers = config.extra_headers;
      setKimiAdvanced(advanced);
      setKimiModelMappings(config?.model_mappings ?? {});
    },
    [],
  );

  return {
    kimiProviderKey,
    setKimiProviderKey,
    kimiBaseUrl,
    kimiApiKey,
    kimiModel,
    kimiWireApi,
    kimiModels,
    kimiAdvanced,
    kimiModelMappings,
    existingKimiKeys,
    handleKimiBaseUrlChange,
    handleKimiApiKeyChange,
    handleKimiModelChange,
    handleKimiWireApiChange,
    handleKimiModelsChange,
    handleKimiAdvancedChange,
    handleKimiModelMappingsChange,
    resetKimiState,
  };
}
