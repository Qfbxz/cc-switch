import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, Search, ExternalLink, Eye, EyeOff } from "lucide-react";
import { settingsApi, type BochaTestResult } from "@/lib/api/settings";
import type { BochaSearchSettings } from "@/types";

const DEFAULT_SEARCH_URL = "https://api.bochaai.com/v1/web-search";
const DEFAULT_FETCH_URL = "https://api.bochaai.com/v1/aibox-reader";

export function BochaSearchSettingsPanel() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<BochaSearchSettings>({
    enabled: false,
    apiKey: "",
    searchUrl: DEFAULT_SEARCH_URL,
    fetchUrl: DEFAULT_FETCH_URL,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<BochaTestResult | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);

  useEffect(() => {
    settingsApi
      .getBochaSearch()
      .then((c) => {
        if (c) {
          setConfig({
            enabled: c.enabled ?? false,
            apiKey: c.apiKey ?? "",
            searchUrl: c.searchUrl || DEFAULT_SEARCH_URL,
            fetchUrl: c.fetchUrl || DEFAULT_FETCH_URL,
          });
        }
      })
      .catch((e) => console.error("Failed to load bocha settings:", e))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSave = async (updates: Partial<BochaSearchSettings>) => {
    const newConfig = { ...config, ...updates };
    setConfig(newConfig);
    setIsSaving(true);
    try {
      await settingsApi.saveBochaSearch(newConfig);
    } catch (e) {
      console.error("Failed to save bocha settings:", e);
      toast.error(String(e));
      setConfig(config);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (!config.apiKey?.trim()) {
      toast.error(t("settings.bocha.test.needKey", "请先填写 API key"));
      return;
    }
    // 先保存再测试
    await handleSave({});
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await settingsApi.testBochaSearch();
      setTestResult(result);
      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } catch (e) {
      toast.error(String(e));
    } finally {
      setIsTesting(false);
    }
  };

  if (isLoading) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-0.5">
          <Label className="flex items-center gap-2">
            <Search className="h-4 w-4" />
            {t("settings.bocha.title", "Bocha 搜索（Kimi 桌面版/CLI）")}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t(
              "settings.bocha.description",
              "接管 Kimi 的联网搜索和网页抓取，用 Bocha API 替代官方额度。在 kimi-desktop/kimi-cli provider 的 moonshot_search/fetch 服务里生效。"
            )}
          </p>
        </div>
        <Switch
          checked={config.enabled}
          onCheckedChange={(checked) => handleSave({ enabled: checked })}
        />
      </div>

      <div className="space-y-3 pl-1">
        <div className="space-y-1.5">
          <Label htmlFor="bocha-api-key" className="text-xs">
            {t("settings.bocha.apiKey", "API Key")}
          </Label>
          <div className="relative">
            <Input
              id="bocha-api-key"
              type={showApiKey ? "text" : "password"}
              placeholder="sk-xxxxxxxxxxxx"
              value={config.apiKey ?? ""}
              disabled={!config.enabled}
              onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
              onBlur={() => handleSave({ apiKey: config.apiKey })}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              tabIndex={-1}
            >
              {showApiKey ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bocha-search-url" className="text-xs">
            {t("settings.bocha.searchUrl", "搜索 API 地址")}
          </Label>
          <Input
            id="bocha-search-url"
            placeholder={DEFAULT_SEARCH_URL}
            value={config.searchUrl ?? ""}
            disabled={!config.enabled}
            onChange={(e) => setConfig({ ...config, searchUrl: e.target.value })}
            onBlur={() => handleSave({ searchUrl: config.searchUrl })}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bocha-fetch-url" className="text-xs">
            {t("settings.bocha.fetchUrl", "抓取 API 地址")}
          </Label>
          <Input
            id="bocha-fetch-url"
            placeholder={DEFAULT_FETCH_URL}
            value={config.fetchUrl ?? ""}
            disabled={!config.enabled}
            onChange={(e) => setConfig({ ...config, fetchUrl: e.target.value })}
            onBlur={() => handleSave({ fetchUrl: config.fetchUrl })}
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleTest}
            disabled={!config.enabled || isTesting}
          >
            {isTesting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : (
              <Search className="h-4 w-4 mr-1" />
            )}
            {t("settings.bocha.test.button", "测试连接")}
          </Button>
          <a
            href="https://open.bochaai.com"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            {t("settings.bocha.getApiKey", "获取 API Key")}
            <ExternalLink className="h-3 w-3" />
          </a>
          {isSaving && (
            <span className="text-xs text-muted-foreground">
              {t("common.saving", "保存中…")}
            </span>
          )}
        </div>

        {testResult && (
          <div
            className={`text-xs rounded-md p-2 ${
              testResult.ok
                ? "bg-green-500/10 text-green-600 dark:text-green-400"
                : "bg-red-500/10 text-red-600 dark:text-red-400"
            }`}
          >
            {testResult.message}
          </div>
        )}
      </div>
    </div>
  );
}
