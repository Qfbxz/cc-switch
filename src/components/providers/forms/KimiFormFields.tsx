import { useTranslation } from "react-i18next";
import { useState, useMemo, useRef, useCallback } from "react";
import { FormLabel } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Download,
  Plus,
  Trash2,
  ChevronDown,
  Loader2,
  Cpu,
} from "lucide-react";
import { toast } from "sonner";
import { ApiKeySection } from "./shared";
import {
  fetchModelsForConfig,
  showFetchModelsError,
  type FetchedModel,
} from "@/lib/api/model-fetch";
import { syncProviderModelsToKimi } from "@/lib/api/config";
import type {
  KimiWireApi,
  KimiAdvancedSettings,
  KimiModelMappings,
} from "./hooks/useKimiFormState";
import type { ProviderCategory } from "@/types";

interface KimiFormFieldsProps {
  appId: "kimi-desktop" | "kimi-cli";
  baseUrl: string;
  onBaseUrlChange: (value: string) => void;
  apiKey: string;
  onApiKeyChange: (value: string) => void;
  wireApi: KimiWireApi;
  onWireApiChange: (value: KimiWireApi) => void;
  modelMappings: KimiModelMappings;
  onModelMappingsChange: (mappings: KimiModelMappings) => void;
  advanced: KimiAdvancedSettings;
  onAdvancedChange: (settings: KimiAdvancedSettings) => void;
  category?: ProviderCategory;
  shouldShowApiKeyLink: boolean;
  websiteUrl: string;
  isPartner?: boolean;
  partnerPromotionKey?: string;
}

const WIRE_API_OPTIONS: {
  value: KimiWireApi;
  labelKey: string;
  defaultLabel: string;
}[] = [
  {
    value: "kimi",
    labelKey: "kimi.form.wireApiKimi",
    defaultLabel: "Kimi 协议（官方 agent-gw）",
  },
  {
    value: "anthropic",
    labelKey: "kimi.form.wireApiAnthropic",
    defaultLabel: "Anthropic Messages（/v1/messages）",
  },
  {
    value: "openai",
    labelKey: "kimi.form.wireApiOpenai",
    defaultLabel: "OpenAI Chat Completions（通用兼容）",
  },
  {
    value: "chat_completions",
    labelKey: "kimi.form.wireApiChat",
    defaultLabel: "Chat Completions（旧称，等同 OpenAI）",
  },
  {
    value: "responses",
    labelKey: "kimi.form.wireApiResponses",
    defaultLabel: "Responses（kimi-code 原生）",
  },
];

/**
 * Kimi 官方模型名预设（左侧下拉候选，可编辑）。
 * 逆向自 Kimi Desktop daimon config.json + Kimi CLI config.toml。
 * CLI 用 provider/model 格式（如 kimi-code/k3），Desktop 用短名（如 k3-agent）。
 */
const BUILTIN_MODEL_PRESETS_CLI: string[] = [
  "kimi-code/k3",
  "kimi-code/k3-256k",
  "kimi-code/kimi-for-coding",
  "kimi-code/kimi-for-coding-highspeed",
];

const BUILTIN_MODEL_PRESETS_DESKTOP: string[] = [
  "k3-agent",
  "k3-agent-swarm",
  "k2d6-agent",
  "k2p6-agent",
  "daimon-kimi-code",
  "daimon-kimi-messages",
];

function getBuiltinPresets(appId: "kimi-desktop" | "kimi-cli"): string[] {
  return appId === "kimi-cli"
    ? BUILTIN_MODEL_PRESETS_CLI
    : BUILTIN_MODEL_PRESETS_DESKTOP;
}

type BaseUrlErrorCode = "empty" | "invalid" | "scheme";

const BASE_URL_ERROR_I18N_KEY: Record<BaseUrlErrorCode, string> = {
  empty: "kimi.form.baseUrlRequired",
  scheme: "kimi.form.baseUrlScheme",
  invalid: "kimi.form.baseUrlInvalid",
};

const TEMPLATE_TOKEN_RE = /\$\{[^}]+\}/g;

function validateBaseUrl(raw: string): BaseUrlErrorCode | null {
  const trimmed = raw.trim();
  if (!trimmed) return "empty";
  const candidate = trimmed.replace(TEMPLATE_TOKEN_RE, "placeholder");
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return "invalid";
  }
  if (!u.protocol.startsWith("http")) return "scheme";
  if (!u.hostname) return "invalid";
  return null;
}

export function KimiFormFields({
  appId,
  baseUrl,
  onBaseUrlChange,
  apiKey,
  onApiKeyChange,
  wireApi,
  onWireApiChange,
  modelMappings,
  onModelMappingsChange,
  advanced,
  onAdvancedChange,
  category,
  shouldShowApiKeyLink,
  websiteUrl,
  isPartner,
  partnerPromotionKey,
}: KimiFormFieldsProps) {
  const { t } = useTranslation();
  const builtinPresets = getBuiltinPresets(appId);
  const [baseUrlTouched, setBaseUrlTouched] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<FetchedModel[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [isSyncingLmstudio, setIsSyncingLmstudio] = useState(false);
  const [isSyncingZen, setIsSyncingZen] = useState(false);

  const handleSyncLmstudio = useCallback(async () => {
    setIsSyncingLmstudio(true);
    try {
      const modelIds = await syncProviderModelsToKimi(
        appId,
        "lmstudio",
        "http://localhost:1234/v1",
        "anthropic",
      );
      toast.success(
        t("kimi.form.lmstudioSynced", {
          defaultValue: `已同步 ${modelIds.length} 个 LM Studio 模型到 Kimi`,
          count: modelIds.length,
        }),
        { closeButton: true },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(
        t("kimi.form.lmstudioSyncFailed", {
          defaultValue: `同步 LM Studio 模型失败：${msg}`,
          msg,
        }),
      );
    } finally {
      setIsSyncingLmstudio(false);
    }
  }, [appId, t]);

  const handleSyncZen = useCallback(async () => {
    setIsSyncingZen(true);
    try {
      const modelIds = await syncProviderModelsToKimi(
        appId,
        "zen",
        "https://opencode.ai/zen/v1",
        "openai",
        "free", // 只同步免费模型
      );
      toast.success(
        t("kimi.form.zenSynced", {
          defaultValue: `已同步 ${modelIds.length} 个 zen 免费模型到 Kimi`,
          count: modelIds.length,
        }),
        { closeButton: true },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(
        t("kimi.form.zenSyncFailed", {
          defaultValue: `同步 zen 模型失败：${msg}`,
          msg,
        }),
      );
    } finally {
      setIsSyncingZen(false);
    }
  }, [appId, t]);

  const baseUrlErrorCode = useMemo(() => validateBaseUrl(baseUrl), [baseUrl]);
  const showBaseUrlError = baseUrlTouched && baseUrlErrorCode !== null;
  const baseUrlErrorMessage = baseUrlErrorCode
    ? t(BASE_URL_ERROR_I18N_KEY[baseUrlErrorCode])
    : "";

  // ---- 模型映射 ----
  const mappingEntries = useMemo(
    () => Object.entries(modelMappings),
    [modelMappings],
  );
  const mappingKeys = useRef<string[]>([]);
  while (mappingKeys.current.length < mappingEntries.length) {
    mappingKeys.current.push(crypto.randomUUID());
  }
  if (mappingKeys.current.length > mappingEntries.length) {
    mappingKeys.current.length = mappingEntries.length;
  }

  // 右侧候选：按厂商分组（从供应商 /v1/models 拉取）
  const groupedFetchedModels = useMemo(
    () =>
      Object.entries(
        fetchedModels.reduce(
          (acc, m) => {
            const v = m.ownedBy || "Other";
            if (!acc[v]) acc[v] = [];
            acc[v].push(m);
            return acc;
          },
          {} as Record<string, FetchedModel[]>,
        ),
      ).sort(([a], [b]) => a.localeCompare(b)),
    [fetchedModels],
  );

  const handleFetchModels = useCallback(() => {
    if (!baseUrl || !apiKey) {
      showFetchModelsError(null, t, {
        hasApiKey: !!apiKey,
        hasBaseUrl: !!baseUrl,
      });
      return;
    }
    setIsFetchingModels(true);
    fetchModelsForConfig(baseUrl, apiKey)
      .then((fetched) => {
        setFetchedModels(fetched);
        if (fetched.length === 0) {
          toast.info(t("providerForm.fetchModelsEmpty"));
        } else {
          toast.success(
            t("providerForm.fetchModelsSuccess", { count: fetched.length }),
          );
        }
      })
      .catch((err) => {
        console.warn("[Kimi ModelFetch] Failed:", err);
        showFetchModelsError(err, t);
      })
      .finally(() => setIsFetchingModels(false));
  }, [baseUrl, apiKey, t]);

  const commitMappings = (entries: [string, string][]) => {
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) {
      if (k.trim()) obj[k.trim()] = v;
    }
    onModelMappingsChange(obj);
  };

  const handleMappingChange = (
    index: number,
    side: "key" | "value",
    value: string,
  ) => {
    const next = [...mappingEntries];
    next[index] = [
      side === "key" ? value : next[index][0],
      side === "value" ? value : next[index][1],
    ];
    commitMappings(next);
  };

  const handleAddMapping = () => {
    mappingKeys.current.push(crypto.randomUUID());
    const usedKeys = new Set(Object.keys(modelMappings));
    const nextBuiltin = builtinPresets.find((k) => !usedKeys.has(k)) ?? "";
    onModelMappingsChange({ ...modelMappings, [nextBuiltin]: "" });
  };

  const handleInitDefaultMappings = () => {
    const merged: Record<string, string> = { ...modelMappings };
    for (const k of builtinPresets) {
      if (!(k in merged)) merged[k] = "";
    }
    while (mappingKeys.current.length < Object.keys(merged).length) {
      mappingKeys.current.push(crypto.randomUUID());
    }
    onModelMappingsChange(merged);
  };

  const handleRemoveMapping = (index: number) => {
    mappingKeys.current.splice(index, 1);
    commitMappings(mappingEntries.filter((_, i) => i !== index));
  };

  // ---- 高级设置 ----
  const [advancedOpen, setAdvancedOpen] = useState(
    advanced.temperature !== undefined ||
      advanced.top_p !== undefined ||
      advanced.max_tokens !== undefined ||
      advanced.timeout !== undefined ||
      (advanced.extra_headers &&
        Object.keys(advanced.extra_headers).length > 0),
  );

  const headerEntries = useMemo(
    () => Object.entries(advanced.extra_headers ?? {}),
    [advanced.extra_headers],
  );
  const headerKeys = useRef<string[]>([]);
  while (headerKeys.current.length < headerEntries.length) {
    headerKeys.current.push(crypto.randomUUID());
  }
  if (headerKeys.current.length > headerEntries.length) {
    headerKeys.current.length = headerEntries.length;
  }

  const updateAdvanced = useCallback(
    (patch: Partial<KimiAdvancedSettings>) => {
      onAdvancedChange({ ...advanced, ...patch });
    },
    [advanced, onAdvancedChange],
  );

  const updateAdvancedField = useCallback(
    <K extends keyof KimiAdvancedSettings>(
      field: K,
      value: KimiAdvancedSettings[K] | undefined,
    ) => {
      updateAdvanced({ [field]: value } as Partial<KimiAdvancedSettings>);
    },
    [updateAdvanced],
  );

  const handleHeaderChange = (
    index: number,
    side: "key" | "value",
    value: string,
  ) => {
    const next = [...headerEntries];
    next[index] = [
      side === "key" ? value : next[index][0],
      side === "value" ? value : next[index][1],
    ];
    const obj: Record<string, string> = {};
    for (const [k, v] of next) {
      if (k.trim()) obj[k.trim()] = v;
    }
    updateAdvancedField(
      "extra_headers",
      Object.keys(obj).length ? obj : undefined,
    );
  };

  const handleAddHeader = () => {
    headerKeys.current.push(crypto.randomUUID());
    updateAdvancedField("extra_headers", {
      ...(advanced.extra_headers ?? {}),
      [`__new_${Date.now()}`]: "",
    });
  };

  const handleRemoveHeader = (index: number) => {
    headerKeys.current.splice(index, 1);
    const next = headerEntries.filter((_, i) => i !== index);
    const obj: Record<string, string> = {};
    for (const [k, v] of next) {
      if (k.trim() && !k.startsWith("__new_")) obj[k.trim()] = v;
    }
    updateAdvancedField(
      "extra_headers",
      Object.keys(obj).length ? obj : undefined,
    );
  };

  return (
    <>
      {/* 协议选择 */}
      <div className="space-y-2">
        <FormLabel htmlFor="kimi-wire-api">
          {t("kimi.form.wireApi", { defaultValue: "API 协议" })}
        </FormLabel>
        <Select
          value={wireApi}
          onValueChange={(v) => onWireApiChange(v as KimiWireApi)}
        >
          <SelectTrigger id="kimi-wire-api">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {WIRE_API_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {t(opt.labelKey, { defaultValue: opt.defaultLabel })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {t("kimi.form.wireApiHint", {
            defaultValue:
              "供应商 API 协议。Chat Completions 为通用 OpenAI 兼容；Responses 为 kimi-code 原生格式。",
          })}
        </p>
      </div>

      {/* API 端点 */}
      <div className="space-y-2">
        <FormLabel htmlFor="kimi-baseurl">
          {t("kimi.form.baseUrl", { defaultValue: "API 端点" })}
        </FormLabel>
        <Input
          id="kimi-baseurl"
          value={baseUrl}
          onChange={(e) => onBaseUrlChange(e.target.value)}
          onBlur={() => setBaseUrlTouched(true)}
          placeholder="https://api.example.com/v1"
          aria-invalid={showBaseUrlError}
          className={
            showBaseUrlError
              ? "border-destructive focus-visible:ring-destructive"
              : undefined
          }
        />
        {showBaseUrlError ? (
          <p className="text-xs text-destructive">{baseUrlErrorMessage}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("kimi.form.baseUrlHint", {
              defaultValue: "供应商的 OpenAI 兼容 API 端点地址。",
            })}
          </p>
        )}
      </div>

      <ApiKeySection
        value={apiKey}
        onChange={onApiKeyChange}
        category={category === "cn_official" ? undefined : category}
        shouldShowLink={shouldShowApiKeyLink}
        websiteUrl={websiteUrl}
        isPartner={isPartner}
        partnerPromotionKey={partnerPromotionKey}
      />

      {/* 模型映射（统一模型配置：左=内置名，右=供应商实际模型） */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <FormLabel>
              {t("kimi.form.modelMappings", { defaultValue: "模型映射" })}
            </FormLabel>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("kimi.form.modelMappingsHint", {
                defaultValue:
                  "左=Kimi 内置模型名（可编辑），右=供应商实际模型。第一行为默认模型。",
              })}
            </p>
          </div>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleFetchModels}
              disabled={isFetchingModels}
              className="h-7 gap-1"
            >
              {isFetchingModels ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {t("providerForm.fetchModels")}
            </Button>
            {mappingEntries.length === 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleInitDefaultMappings}
                className="h-7 gap-1"
              >
                {t("kimi.form.initDefaults", { defaultValue: "初始化默认" })}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddMapping}
              className="h-7 gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("kimi.form.addModel", { defaultValue: "添加模型" })}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSyncLmstudio}
              disabled={isSyncingLmstudio}
              className="h-7 gap-1"
              title={t("kimi.form.syncLmstudioHint", {
                defaultValue:
                  "从 LM Studio (localhost:1234) 拉取已加载的本地模型，写入 Kimi config.toml",
              })}
            >
              {isSyncingLmstudio ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Cpu className="h-3.5 w-3.5" />
              )}
              {t("kimi.form.syncLmstudio", { defaultValue: "同步 LM Studio" })}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSyncZen}
              disabled={isSyncingZen}
              className="h-7 gap-1"
              title={t("kimi.form.syncZenHint", {
                defaultValue:
                  "从 opencode.ai/zen 拉取免费模型，写入 Kimi config.toml",
              })}
            >
              {isSyncingZen ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {t("kimi.form.syncZen", { defaultValue: "同步 zen 免费" })}
            </Button>
          </div>
        </div>

        {mappingEntries.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">
            {t("kimi.form.noMappings", {
              defaultValue:
                "无映射。点击「获取模型」拉取供应商模型列表，或「初始化默认」预填内置模型名。",
            })}
          </p>
        ) : (
          <div className="space-y-2">
            {/* 表头 */}
            <div className="grid grid-cols-[1fr_auto_1fr_auto] gap-1 px-1">
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.builtinModel", { defaultValue: "Kimi 内置模型" })}
              </label>
              <span className="w-4" />
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.providerModel", {
                  defaultValue: "供应商实际模型",
                })}
              </label>
              <span className="w-9" />
            </div>

            {mappingEntries.map(([fromModel, toModel], index) => (
              <div
                key={mappingKeys.current[index]}
                className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-1"
              >
                {/* 左侧：内置模型名，输入 + 下拉 */}
                <div className="flex gap-1">
                  <Input
                    value={fromModel}
                    onChange={(e) =>
                      handleMappingChange(index, "key", e.target.value)
                    }
                    placeholder="k3-agent"
                    className="flex-1"
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className="max-h-64 overflow-y-auto z-[200]"
                    >
                      <DropdownMenuLabel>
                        {t("kimi.form.builtinPresets", {
                          defaultValue: "Kimi 官方模型",
                        })}
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {builtinPresets.map((m) => (
                        <DropdownMenuItem
                          key={m}
                          onSelect={() => handleMappingChange(index, "key", m)}
                        >
                          {m}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <span className="text-xs text-muted-foreground text-center px-1">
                  →
                </span>

                {/* 右侧：供应商实际模型，输入 + 下拉（从 API 拉取） */}
                <div className="flex gap-1">
                  <Input
                    value={toModel}
                    onChange={(e) =>
                      handleMappingChange(index, "value", e.target.value)
                    }
                    placeholder="kimi-k2.6"
                    className="flex-1"
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0"
                        disabled={fetchedModels.length === 0}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="max-h-64 overflow-y-auto z-[200]"
                    >
                      {groupedFetchedModels.map(([vendor, vModels], vi) => (
                        <div key={vendor}>
                          {vi > 0 && <DropdownMenuSeparator />}
                          <DropdownMenuLabel>{vendor}</DropdownMenuLabel>
                          {vModels.map((m) => (
                            <DropdownMenuItem
                              key={m.id}
                              onSelect={() =>
                                handleMappingChange(index, "value", m.id)
                              }
                            >
                              {m.id}
                            </DropdownMenuItem>
                          ))}
                        </div>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemoveMapping(index)}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {fetchedModels.length === 0 && mappingEntries.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {t("kimi.form.fetchRightHint", {
              defaultValue:
                "右侧下拉需先点击「获取模型」拉取供应商最新模型列表。",
            })}
          </p>
        )}
      </div>

      {/* 高级设置 */}
      <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${advancedOpen ? "" : "-rotate-90"}`}
            />
            {t("kimi.form.advanced", { defaultValue: "高级设置" })}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.temperature", { defaultValue: "Temperature" })}
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                max="0.2"
                value={advanced.temperature ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  updateAdvancedField(
                    "temperature",
                    v === "" ? undefined : parseFloat(v),
                  );
                }}
                placeholder="0.7"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.topP", { defaultValue: "Top P" })}
              </label>
              <Input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={advanced.top_p ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  updateAdvancedField(
                    "top_p",
                    v === "" ? undefined : parseFloat(v),
                  );
                }}
                placeholder="1.0"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.maxTokens", { defaultValue: "最大输出 Tokens" })}
              </label>
              <Input
                type="number"
                min="1"
                value={advanced.max_tokens ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  updateAdvancedField(
                    "max_tokens",
                    v === "" ? undefined : parseInt(v),
                  );
                }}
                placeholder="8192"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.timeout", { defaultValue: "超时（秒）" })}
              </label>
              <Input
                type="number"
                min="1"
                value={advanced.timeout ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  updateAdvancedField(
                    "timeout",
                    v === "" ? undefined : parseInt(v),
                  );
                }}
                placeholder="600"
              />
            </div>
          </div>

          {/* 自定义请求头 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-muted-foreground">
                {t("kimi.form.extraHeaders", { defaultValue: "自定义请求头" })}
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddHeader}
                className="h-7 gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                {t("kimi.form.addHeader", { defaultValue: "添加" })}
              </Button>
            </div>
            {headerEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t("kimi.form.noHeaders", { defaultValue: "无自定义请求头。" })}
              </p>
            ) : (
              <div className="space-y-2">
                {headerEntries.map(([hKey, hVal], index) => (
                  <div key={headerKeys.current[index]} className="flex gap-1">
                    <Input
                      value={hKey}
                      onChange={(e) =>
                        handleHeaderChange(index, "key", e.target.value)
                      }
                      placeholder="X-Custom-Header"
                      className="flex-1"
                    />
                    <Input
                      value={hVal}
                      onChange={(e) =>
                        handleHeaderChange(index, "value", e.target.value)
                      }
                      placeholder="value"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveHeader(index)}
                      className="shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}
