//! Kimi CLI (kimi-code) 和 Kimi 桌面版 (daimon) 配置管理。
//!
//! Kimi CLI 配置: `~/.kimi-code/config.toml` (TOML 格式, 类似 Codex)
//! Kimi 桌面版 daimon 配置: `~/Library/Application Support/kimi-desktop/daimon-share/config.toml`
//!
//! 两者都是 kimi-code CLI 实例, 发标准 OpenAI Chat Completions 请求。

use crate::error::AppError;
use std::path::PathBuf;

/// 获取 Kimi CLI 配置目录。
/// 优先级: KIMI_CODE_HOME 环境变量 > ~/.kimi-code
pub fn get_kimi_cli_dir() -> PathBuf {
    if let Some(override_dir) = crate::settings::get_kimi_cli_override_dir() {
        return override_dir;
    }
    if let Ok(custom) = std::env::var("KIMI_CODE_HOME") {
        if !custom.is_empty() {
            return PathBuf::from(custom);
        }
    }
    crate::config::get_home_dir().join(".kimi-code")
}

/// 获取 Kimi CLI 配置文件路径。
pub fn get_kimi_cli_config_path() -> PathBuf {
    get_kimi_cli_dir().join("config.toml")
}

/// 获取 Kimi 桌面版 daimon 配置目录。
/// macOS: ~/Library/Application Support/kimi-desktop/daimon-share
pub fn get_kimi_desktop_dir() -> PathBuf {
    if let Some(override_dir) = crate::settings::get_kimi_desktop_override_dir() {
        return override_dir;
    }
    if let Some(home) = std::env::var_os("HOME") {
        let mut p = PathBuf::from(home);
        if cfg!(target_os = "macos") {
            p.push("Library/Application Support/kimi-desktop/daimon-share");
        } else if cfg!(target_os = "windows") {
            p.push("AppData/Roaming/kimi-desktop/daimon-share");
        } else {
            p.push(".config/kimi-desktop/daimon-share");
        }
        return p;
    }
    crate::config::get_home_dir().join(".config/kimi-desktop/daimon-share")
}

/// 获取 Kimi 桌面版 daimon 配置文件路径。
pub fn get_kimi_desktop_config_path() -> PathBuf {
    get_kimi_desktop_dir().join("config.toml")
}

/// 读取 Kimi CLI 配置文件文本(TOML)。文件不存在时返回空串。
pub fn read_kimi_cli_config_text() -> Result<String, AppError> {
    let path = get_kimi_cli_config_path();
    match std::fs::read_to_string(&path) {
        Ok(text) => Ok(text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(AppError::io(&path, e)),
    }
}

/// 读取 Kimi 桌面版 daimon 配置文件文本(TOML)。
///
/// 优先读 agentFile（daimon/config.json 的 agents.defaults.agentFile 指向的真正生效配置）；
/// 回退到 daimon-share/config.toml（兼容旧路径）。
pub fn read_kimi_desktop_config_text() -> Result<String, AppError> {
    let agent_path = get_kimi_desktop_agent_config_path();
    if agent_path.exists() {
        return match std::fs::read_to_string(&agent_path) {
            Ok(text) => Ok(text),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
            Err(e) => Err(AppError::io(&agent_path, e)),
        };
    }
    let path = get_kimi_desktop_config_path();
    match std::fs::read_to_string(&path) {
        Ok(text) => Ok(text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(AppError::io(&path, e)),
    }
}

/// 根据 AppType 返回对应的配置目录。
pub fn get_kimi_dir(app: &crate::app_config::AppType) -> PathBuf {
    use crate::app_config::AppType;
    match app {
        AppType::KimiCli => get_kimi_cli_dir(),
        AppType::KimiDesktop => get_kimi_desktop_dir(),
        _ => get_kimi_cli_dir(),
    }
}

/// 获取 Kimi Desktop 真正生效的 agent config.toml 路径。
///
/// Kimi Desktop 有三层配置：
/// - `daimon-share/config.toml`：CC Switch 接管目标（旧版误以为生效）
/// - `daimon-share/daimon/config.json`：daimon adapter 控制层
/// - `daimon-share/daimon/runtime/kimi-code/config.toml`：**真正的 agent 配置**
///   （由 config.json 的 `agents.defaults.agentFile` 指向，kimi-code 实际读它）
///
/// 此函数读 config.json 定位 agentFile；失败则回退到默认 runtime 路径。
pub fn get_kimi_desktop_agent_config_path() -> PathBuf {
    let default = get_kimi_desktop_dir()
        .join("daimon")
        .join("runtime")
        .join("kimi-code")
        .join("config.toml");

    let config_json = get_kimi_desktop_dir().join("daimon").join("config.json");
    match std::fs::read_to_string(&config_json) {
        Ok(text) => {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
                if let Some(agent_file) = v
                    .get("agents")
                    .and_then(|a| a.get("defaults"))
                    .and_then(|d| d.get("agentFile"))
                    .and_then(|f| f.as_str())
                {
                    return PathBuf::from(agent_file);
                }
            }
        }
        Err(_) => {}
    }
    default
}

/// Kimi 供应商配置（从 CC Switch settingsConfig 解析）。
/// 对应 Kimi CLI/Desktop config.toml 里的 [providers.xxx] + [models.yyy] 结构。
pub struct KimiProviderConfig {
    pub provider_key: String,
    pub base_url: String,
    pub api_key: String,
    /// provider type: kimi / anthropic / openai / responses
    pub wire_api: String,
    pub default_model: Option<String>,
    /// 模型映射：内置模型名 → 实际模型 ID
    pub model_mappings: std::collections::BTreeMap<String, String>,
    pub temperature: Option<f64>,
    pub max_context_size: Option<u64>,
}

/// 把 CC Switch 的 settingsConfig(JSON)解析成 KimiProviderConfig。
pub fn parse_provider_config(
    provider_id: &str,
    settings_config: &serde_json::Value,
) -> Result<KimiProviderConfig, AppError> {
    let obj = settings_config
        .as_object()
        .ok_or_else(|| AppError::Config("Kimi settingsConfig 必须是 JSON 对象".to_string()))?;

    let base_url = obj
        .get("base_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let api_key = obj
        .get("api_key")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let wire_api = obj
        .get("wire_api")
        .and_then(|v| v.as_str())
        .unwrap_or("kimi")
        .to_string();
    let default_model = obj.get("model").and_then(|v| v.as_str()).map(String::from);
    let temperature = obj.get("temperature").and_then(|v| v.as_f64());
    let max_context_size = obj
        .get("max_context_size")
        .and_then(|v| v.as_u64())
        .or(Some(262144));

    let mut model_mappings = std::collections::BTreeMap::new();
    if let Some(mm) = obj.get("model_mappings").and_then(|v| v.as_object()) {
        for (k, v) in mm {
            if let Some(actual) = v.as_str() {
                if !actual.is_empty() {
                    model_mappings.insert(k.clone(), actual.to_string());
                }
            }
        }
    }

    Ok(KimiProviderConfig {
        provider_key: provider_id.to_string(),
        base_url,
        api_key,
        wire_api,
        default_model,
        model_mappings,
        temperature,
        max_context_size,
    })
}

/// 生成 Kimi config.toml 的 [providers.xxx] + [models.yyy] 片段。
/// 返回的字符串可直接追加/替换到 config.toml。
pub fn render_provider_toml(cfg: &KimiProviderConfig) -> String {
    let mut out = String::new();

    // [providers.<key>]
    out.push_str(&format!("\n[providers.{}]\n", cfg.provider_key));
    out.push_str(&format!("type = \"{}\"\n", cfg.wire_api));
    out.push_str(&format!(
        "api_key = \"{}\"\n",
        cfg.api_key.replace('\\', "\\\\").replace('"', "\\\"")
    ));
    out.push_str(&format!("base_url = \"{}\"\n", cfg.base_url));
    if let Some(t) = cfg.temperature {
        out.push_str(&format!("temperature = {}\n", t));
    }

    // [models."<builtin>" -> actual]
    for (builtin, actual) in &cfg.model_mappings {
        // 模型 key 用 provider/model 格式（Kimi CLI 约定）
        let model_key = if builtin.contains('/') {
            builtin.clone()
        } else {
            format!("{}/{}", cfg.provider_key, builtin)
        };
        out.push_str(&format!("\n[models.\"{}\"]\n", model_key));
        out.push_str(&format!("provider = \"{}\"\n", cfg.provider_key));
        out.push_str(&format!("model = \"{}\"\n", actual));
        if let Some(ctx) = cfg.max_context_size {
            out.push_str(&format!("max_context_size = {}\n", ctx));
        }
        out.push_str("capabilities = [\"thinking\", \"tool_use\", \"image_in\"]\n");
        out.push_str(&format!("display_name = \"{}\"\n", actual));
    }

    // 如果有默认模型且不在 mappings 里，单独加一条
    if let Some(dm) = &cfg.default_model {
        if !cfg.model_mappings.contains_key(dm) {
            let model_key = if dm.contains('/') {
                dm.clone()
            } else {
                format!("{}/{}", cfg.provider_key, dm)
            };
            out.push_str(&format!("\n[models.\"{}\"]\n", model_key));
            out.push_str(&format!("provider = \"{}\"\n", cfg.provider_key));
            out.push_str(&format!("model = \"{}\"\n", dm));
            if let Some(ctx) = cfg.max_context_size {
                out.push_str(&format!("max_context_size = {}\n", ctx));
            }
            out.push_str("capabilities = [\"thinking\", \"tool_use\", \"image_in\"]\n");
        }
    }

    out
}

/// 把供应商配置写入 Kimi config.toml。
/// 策略：读取现有 config.toml，删除该 provider 的旧 [providers.xxx] 和关联 [models.*]，
/// 追加新片段，写回。
///
/// 注意：Kimi Desktop 真正生效的是 daimon runtime 的 agentFile
/// （由 daimon/config.json 的 agents.defaults.agentFile 指向），
/// 不是 daimon-share/config.toml。
pub fn write_provider_to_config(
    app: &crate::app_config::AppType,
    cfg: &KimiProviderConfig,
) -> Result<(), AppError> {
    let path = match app {
        crate::app_config::AppType::KimiCli => get_kimi_cli_config_path(),
        crate::app_config::AppType::KimiDesktop => get_kimi_desktop_agent_config_path(),
        _ => return Err(AppError::Config("非 Kimi 应用".to_string())),
    };

    // 确保目录存在
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| AppError::io(parent, e))?;
    }

    // 读取现有配置（不存在则空）
    let existing = std::fs::read_to_string(&path).unwrap_or_default();

    // 简化策略：移除旧的 [providers.<key>] 段和以 provider=<key> 的 [models.*] 段
    let provider_key = &cfg.provider_key;
    let cleaned = remove_provider_sections(&existing, provider_key);

    // 追加新片段
    let mut new_text = cleaned;
    if !new_text.ends_with('\n') && !new_text.is_empty() {
        new_text.push('\n');
    }
    new_text.push_str(&render_provider_toml(cfg));

    std::fs::write(&path, new_text).map_err(|e| AppError::io(&path, e))?;
    Ok(())
}

/// 从 config.toml 文本中移除指定 provider 的 [providers.xxx] 段和关联的 [models.*] 段。
fn remove_provider_sections(text: &str, provider_key: &str) -> String {
    // 用 toml_edit 可靠解析，避免正则/逐行扫描的边界 bug（重复段、嵌套段等）
    use toml_edit::DocumentMut;

    let doc = match text.parse::<DocumentMut>() {
        Ok(d) => d,
        Err(_) => {
            // 解析失败时回退到逐行删除（至少不丢数据）
            return remove_provider_sections_fallback(text, provider_key);
        }
    };

    let mut doc = doc;

    // 1. 收集属于该 provider 的 model keys（provider 字段 == provider_key）
    let models_to_remove: Vec<String> = {
        let mut keys = Vec::new();
        if let Some(models) = doc.get("models").and_then(|m| m.as_table()) {
            for (model_key, model_val) in models.iter() {
                if let Some(provider) = model_val.get("provider").and_then(|p| p.as_str()) {
                    if provider == provider_key {
                        keys.push(model_key.to_string());
                    }
                }
            }
        }
        keys
    };

    // 2. 删除 [providers.<key>] 段
    if let Some(providers) = doc.get_mut("providers").and_then(|p| p.as_table_mut()) {
        providers.remove(provider_key);
    }

    // 3. 删除关联的 [models."<key>"] 段
    if let Some(models) = doc.get_mut("models").and_then(|m| m.as_table_mut()) {
        for key in &models_to_remove {
            models.remove(key);
        }
    }

    doc.to_string()
}

/// 逐行回退实现（仅在 toml_edit 解析失败时使用）
fn remove_provider_sections_fallback(text: &str, provider_key: &str) -> String {
    let mut result: Vec<String> = Vec::new();
    let mut skip = false;

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            // 检测是否是目标 provider 的段
            let is_target = trimmed == &format!("[providers.{}]", provider_key)
                || trimmed.starts_with(&format!("[providers.{}.", provider_key))
                || trimmed == &format!("[providers.\"{}\"]", provider_key)
                || trimmed.starts_with(&format!("[providers.\"{}\".", provider_key));
            skip = is_target;
        }
        if skip {
            continue;
        }
        result.push(line.to_string());
    }
    result.join("\n")
}

fn extract_model_key(line: &str) -> Option<String> {
    // [models."glm/5.2"] → glm/5.2
    let s = line.trim();
    let start = s.find("[models.\"")? + "[models.\"".len();
    let end = s[start..].find("\"]")? + start;
    Some(s[start..end].to_string())
}

fn is_target_provider_section(header: &str, provider_key: &str) -> bool {
    header == &format!("[providers.{}]", provider_key)
        || header.starts_with(&format!("[providers.{}.", provider_key))
}

fn is_target_model_section(header: &str, models: &[String]) -> bool {
    if !header.starts_with("[models.") {
        return false;
    }
    for m in models {
        let target = format!("[models.\"{}\"]", m);
        if header == &target {
            return true;
        }
    }
    false
}

/// 更新 Kimi config.toml 里 cc-switch provider 的 type，使其跟随当前供应商的协议。
///
/// 这样 Kimi CLI 发请求时用对的协议（anthropic→/v1/messages, openai→/chat/completions），
/// 代理直接透传，不需要做协议转换，工具调用完全兼容。
///
/// - anthropic 供应商 → cc-switch type="anthropic", base_url 用 /kimi-cli（无 /v1）
/// - openai 供应商 → cc-switch type="openai", base_url 用 /kimi-cli/v1
pub fn update_cc_switch_type(
    app: &crate::app_config::AppType,
    wire_api: &str,
    proxy_base_origin: &str,
) -> Result<(), AppError> {
    use toml_edit::DocumentMut;

    let path = match app {
        crate::app_config::AppType::KimiCli => get_kimi_cli_config_path(),
        crate::app_config::AppType::KimiDesktop => get_kimi_desktop_agent_config_path(),
        _ => return Err(AppError::Config("非 Kimi 应用".to_string())),
    };

    let existing = std::fs::read_to_string(&path).unwrap_or_default();
    let mut doc = existing
        .parse::<DocumentMut>()
        .map_err(|e| AppError::Config(format!("解析 config.toml 失败: {e}")))?;

    // 根据 wire_api 决定 type 和 base_url
    // - anthropic: type=anthropic, base_url=/<prefix>（SDK 补 /v1/messages）
    // - openai: type=openai, base_url=/<prefix>/v1（SDK 发 /chat/completions）
    // - kimi: type=kimi, base_url=/<prefix>/v1（Kimi 专属协议）
    // - responses: type=responses, base_url=/<prefix>/v1（SDK 发 /responses）
    let (new_type, with_v1) = match wire_api {
        "anthropic" => ("anthropic", false),
        "openai" => ("openai", true),
        "kimi" => ("kimi", true),
        "responses" => ("responses", true),
        _ => ("openai", true), // 默认 openai
    };

    // 根据应用类型选择前缀（kimi-cli / kimi-desktop）
    let app_prefix = match app {
        crate::app_config::AppType::KimiCli => "kimi-cli",
        crate::app_config::AppType::KimiDesktop => "kimi-desktop",
        _ => "kimi",
    };
    // anthropic 不加 /v1（SDK 自己补），其他都加 /v1
    let new_base_url = if with_v1 {
        format!(
            "{}/{}/v1",
            proxy_base_origin.trim_end_matches('/'),
            app_prefix
        )
    } else {
        format!("{}/{}", proxy_base_origin.trim_end_matches('/'), app_prefix)
    };

    // 找到 cc-switch provider，更新 type 和 base_url
    let providers = doc
        .get_mut("providers")
        .and_then(|p| p.as_table_mut())
        .ok_or_else(|| AppError::Config("providers 段不存在".to_string()))?;

    if let Some(cc_switch) = providers
        .get_mut("cc-switch")
        .and_then(|p| p.as_table_mut())
    {
        cc_switch.insert("type", toml_edit::value(new_type));
        cc_switch.insert("base_url", toml_edit::value(new_base_url.as_str()));
        log::info!(
            "cc-switch type 更新为 {}（base_url={}）",
            new_type,
            new_base_url
        );
    } else {
        log::warn!("config.toml 里没有 cc-switch provider，跳过 type 更新");
    }

    std::fs::write(&path, doc.to_string()).map_err(|e| AppError::io(&path, e))?;
    Ok(())
}

/// LM Studio 默认端点
const LMSTUDIO_DEFAULT_BASE_URL: &str = "http://localhost:1234/v1";

/// 从任意 OpenAI 兼容端点 `/v1/models` 拉取模型列表。
/// 适用于 LM Studio、zen、OpenRouter 等所有标准 /v1/models 端点。
pub fn fetch_provider_models(base_url: &str) -> Result<Vec<LmStudioModel>, AppError> {
    fetch_provider_models_with_auth(base_url, None)
}

/// 从 OpenAI 兼容端点拉取模型，可选带 API key。
/// LM Studio / zen(public) 不需要 key；glm/deepseek 等需要 key。
pub fn fetch_provider_models_with_auth(
    base_url: &str,
    api_key: Option<&str>,
) -> Result<Vec<LmStudioModel>, AppError> {
    let url = format!("{}/models", base_url.trim_end_matches('/'));
    let mut curl = std::process::Command::new("curl");
    curl.args(["-s", "--max-time", "8", &url]);
    if let Some(key) = api_key {
        if !key.is_empty() {
            curl.args(["-H", &format!("Authorization: Bearer {key}")]);
        }
    }
    let response = curl
        .output()
        .map_err(|e| AppError::Config(format!("调用 curl 失败: {e}")))?;

    if !response.status.success() {
        return Err(AppError::Config(format!(
            "请求失败: {}",
            String::from_utf8_lossy(&response.stderr)
        )));
    }

    let body: serde_json::Value = serde_json::from_slice(&response.stdout)
        .map_err(|e| AppError::Config(format!("解析响应失败: {e}")))?;

    // 错误响应（如 401/403）通常返回 {error: {...}}
    if let Some(err_msg) = body
        .get("error")
        .and_then(|e| e.get("message"))
        .and_then(|m| m.as_str())
    {
        return Err(AppError::Config(format!("端点返回错误: {err_msg}")));
    }

    let models = body
        .get("data")
        .and_then(|d| d.as_array())
        .ok_or_else(|| AppError::Config("LM Studio 响应缺少 data 数组".to_string()))?;

    Ok(models
        .iter()
        .filter_map(|m| {
            let id = m.get("id").and_then(|v| v.as_str())?;
            Some(LmStudioModel {
                id: id.to_string(),
                owned_by: m
                    .get("owned_by")
                    .and_then(|v| v.as_str())
                    .unwrap_or("lmstudio")
                    .to_string(),
            })
        })
        .collect())
}

/// LM Studio 模型信息
pub struct LmStudioModel {
    pub id: String,
    pub owned_by: String,
}

/// http://localhost:1234/v1 → http://localhost:1234（/api/v0 挂在 origin 下，不在 /v1 下）
fn lmstudio_origin(base_url: &str) -> &str {
    let trimmed = base_url.trim_end_matches('/');
    trimmed.strip_suffix("/v1").unwrap_or(trimmed)
}

/// 解析 LM Studio /api/v0/models 响应体，过滤 embeddings 类模型。
/// 错误响应 / 缺 data 数组返回 None，由调用方回退到 /v1/models。
fn parse_lmstudio_models_json(body: &str) -> Option<Vec<LmStudioModel>> {
    let value: serde_json::Value = serde_json::from_str(body).ok()?;
    if value.get("error").is_some() {
        return None;
    }
    let models = value.get("data")?.as_array()?;
    Some(
        models
            .iter()
            .filter_map(|m| {
                let id = m.get("id")?.as_str()?;
                let model_type = m.get("type").and_then(|v| v.as_str()).unwrap_or("llm");
                if model_type == "embeddings" {
                    return None;
                }
                Some(LmStudioModel {
                    id: id.to_string(),
                    owned_by: m
                        .get("owned_by")
                        .and_then(|v| v.as_str())
                        .unwrap_or("lmstudio")
                        .to_string(),
                })
            })
            .collect(),
    )
}

/// 从 LM Studio /api/v0/models 拉取全部已下载模型（含 type 元数据），
/// 排除 embeddings 类模型：Kimi 是对话客户端，embedding 模型只走 /v1/embeddings，
/// 同步进 config.toml 也无法对话（如 text-embedding-nomic-embed-text-v1.5）。
///
/// 旧版 LM Studio 没有 /api/v0/models 端点时回退到 /v1/models，
/// 并额外按 id 过滤名字里带 "embed" 的模型（尽力而为）。
pub fn fetch_lmstudio_models(
    base_url: &str,
    api_key: Option<&str>,
) -> Result<Vec<LmStudioModel>, AppError> {
    let url = format!("{}/api/v0/models", lmstudio_origin(base_url));
    let mut curl = std::process::Command::new("curl");
    curl.args(["-s", "--max-time", "8", &url]);
    if let Some(key) = api_key {
        if !key.is_empty() {
            curl.args(["-H", &format!("Authorization: Bearer {key}")]);
        }
    }

    let fallback = |reason: &str| {
        log::info!("LM Studio /api/v0/models 不可用（{reason}），回退 /v1/models");
        fetch_provider_models_with_auth(base_url, api_key).map(|models| {
            models
                .into_iter()
                .filter(|m| !m.id.to_lowercase().contains("embed"))
                .collect()
        })
    };

    let response = match curl.output() {
        Ok(r) if r.status.success() => r,
        Ok(r) => {
            return fallback(&format!(
                "curl 退出码 {}",
                r.status.code().unwrap_or(-1)
            ))
        }
        Err(e) => return fallback(&format!("curl 调用失败: {e}")),
    };

    match parse_lmstudio_models_json(&String::from_utf8_lossy(&response.stdout)) {
        Some(models) => Ok(models),
        None => fallback("响应格式不符"),
    }
}

/// 把 LM Studio 模型列表同步到 Kimi config.toml。
///
/// 在 `[providers.lmstudio]` 段后追加/更新 `[models."lmstudio/<id>"]` 段，
/// 让用户在 Kimi 里能直接选到 LM Studio 加载的本地模型。
///
/// - 保留 `[providers.lmstudio]` 段（如果不存在则创建默认的）
/// - 移除旧的 `[models."lmstudio/*"]` 段，重新生成
/// - 不影响其他 provider 的配置
/// 把指定 provider 的模型同步到 Kimi config.toml。
///
/// 通用版本：先删除该 provider 的所有旧 models（保留 provider 段原位置），
/// 再从 provider 的 /v1/models 端点拉取最新模型列表，写入 [models.*] 段。
///
/// 参数：
/// - app: kimi-cli / kimi-desktop
/// - provider_key: config.toml 里的 provider 名（如 "lmstudio"、"zen"）
/// - base_url: provider 的 API 端点（如 "http://localhost:1234/v1"）
/// - provider_type: 写入 provider 段的 type（"anthropic" / "openai"）
/// - filter: 可选，模型 ID 过滤（如 "free" 只同步免费模型）
pub fn sync_provider_models_to_kimi(
    app: &crate::app_config::AppType,
    provider_key: &str,
    base_url: &str,
    provider_type: &str,
    filter: Option<&str>,
) -> Result<Vec<String>, AppError> {
    use toml_edit::DocumentMut;

    let path = match app {
        crate::app_config::AppType::KimiCli => get_kimi_cli_config_path(),
        crate::app_config::AppType::KimiDesktop => get_kimi_desktop_agent_config_path(),
        _ => return Err(AppError::Config("非 Kimi 应用".to_string())),
    };

    // 先读现有 config，提取该 provider 的 api_key（用于认证拉取模型）
    let existing = std::fs::read_to_string(&path).unwrap_or_default();
    let stored_api_key: Option<String> = existing
        .parse::<DocumentMut>()
        .ok()
        .as_ref()
        .and_then(|doc| doc.get("providers"))
        .and_then(|p| p.get(provider_key))
        .and_then(|p| p.get("api_key"))
        .and_then(|k| k.as_str())
        .map(|s| s.to_string());

    // 1. 从 provider 拉模型（带 api_key 认证）。LM Studio 走 /api/v0/models
    //    以排除 embeddings 类模型（Kimi 对话用不了）。
    let all_models = if provider_key == "lmstudio" {
        fetch_lmstudio_models(base_url, stored_api_key.as_deref())?
    } else {
        fetch_provider_models_with_auth(base_url, stored_api_key.as_deref())?
    };
    let models: Vec<LmStudioModel> = if let Some(f) = filter {
        all_models
            .into_iter()
            .filter(|m| m.id.ends_with(f))
            .collect()
    } else {
        all_models
    };
    if models.is_empty() {
        return Err(AppError::Config(format!(
            "{provider_key} 没有可同步的模型（filter={:?}）",
            filter
        )));
    }

    let model_ids: Vec<String> = models.iter().map(|m| m.id.clone()).collect();

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| AppError::io(parent, e))?;
    }

    // 2. 用 toml_edit 解析（保留原位置和注释）
    let mut doc = existing
        .parse::<DocumentMut>()
        .map_err(|e| AppError::Config(format!("解析 config.toml 失败: {e}")))?;

    // 3. 删除该 provider 的所有旧 models
    let provider_model_keys: Vec<String> = {
        if let Some(models_table) = doc.get("models").and_then(|m| m.as_table()) {
            models_table
                .iter()
                .filter_map(|(key, val)| {
                    let provider = val.get("provider").and_then(|p| p.as_str());
                    if provider == Some(provider_key) {
                        Some(key.to_string())
                    } else {
                        None
                    }
                })
                .collect()
        } else {
            Vec::new()
        }
    };
    if let Some(models_table) = doc.get_mut("models").and_then(|m| m.as_table_mut()) {
        for key in &provider_model_keys {
            models_table.remove(key);
        }
    }

    // 4. 只在 provider 不存在时才创建（保留用户已有的协议/端点/key）
    //    协议（type）由 provider 段决定，用户最清楚该用哪个端点。
    //    例如智谱同时支持 openai/anthropic 端点，用户手动选了 anthropic，
    //    同步模型时不应覆盖这个选择。
    let providers_table = doc
        .entry("providers")
        .or_insert_with(|| toml_edit::table())
        .as_table_mut()
        .ok_or_else(|| AppError::Config("providers 段格式异常".to_string()))?;

    if !providers_table.contains_key(provider_key) {
        let mut new_provider = toml_edit::Table::new();
        new_provider.insert("type", toml_edit::value(provider_type));
        new_provider.insert("base_url", toml_edit::value(base_url));
        new_provider.insert("temperature", toml_edit::value(0.2));
        providers_table.insert(provider_key, toml_edit::Item::Table(new_provider));
    }

    // 5. 追加新的 [models."<key>/<id>"] 段
    let models_entry = doc
        .entry("models")
        .or_insert_with(|| toml_edit::table())
        .as_table_mut()
        .ok_or_else(|| AppError::Config("models 段格式异常".to_string()))?;

    for m in &models {
        let model_key = format!("{}/{}", provider_key, m.id);
        let mut item = toml_edit::Table::new();
        item.insert("provider", toml_edit::value(provider_key));
        item.insert("model", toml_edit::value(m.id.as_str()));
        item.insert("max_context_size", toml_edit::value(262144i64));
        item.insert(
            "capabilities",
            toml_edit::value(toml_edit::Array::from_iter([
                "thinking", "tool_use", "image_in",
            ])),
        );
        item.insert("display_name", toml_edit::value(m.id.as_str()));
        models_entry.insert(&model_key, toml_edit::Item::Table(item));
    }

    std::fs::write(&path, doc.to_string()).map_err(|e| AppError::io(&path, e))?;

    Ok(model_ids)
}

/// 兼容旧接口：同步 LM Studio 模型
pub fn sync_lmstudio_models_to_kimi(
    app: &crate::app_config::AppType,
    lmstudio_base_url: Option<&str>,
    provider_type: &str,
) -> Result<Vec<String>, AppError> {
    sync_provider_models_to_kimi(
        app,
        "lmstudio",
        lmstudio_base_url.unwrap_or(LMSTUDIO_DEFAULT_BASE_URL),
        provider_type,
        None,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_config::AppType;
    use std::env;

    /// 多个测试读写共享进程环境变量 KIMI_CODE_HOME，并行执行会互相干扰（
    /// respects_env_override 设值期间 defaults_to_home 会误读到它），串行化。
    static ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    fn lock_env() -> std::sync::MutexGuard<'static, ()> {
        ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner())
    }

    #[test]
    fn parse_lmstudio_models_json_filters_embeddings() {
        let body = r#"{"data":[
            {"id":"qwen3-coder-next","type":"llm"},
            {"id":"ornith-1.0-35b-mlx","type":"vlm"},
            {"id":"text-embedding-nomic-embed-text-v1.5","type":"embeddings"},
            {"id":"no-type-model"}
        ]}"#;
        let models = parse_lmstudio_models_json(body).unwrap();
        let ids: Vec<&str> = models.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(
            ids,
            vec!["qwen3-coder-next", "ornith-1.0-35b-mlx", "no-type-model"],
            "embeddings 模型应被排除，无 type 字段的默认保留"
        );

        // 错误响应 / 缺 data 数组 → None（调用方回退 /v1/models）
        assert!(parse_lmstudio_models_json(r#"{"error":{"message":"nope"}}"#).is_none());
        assert!(parse_lmstudio_models_json(r#"{"object":"list"}"#).is_none());
        assert!(parse_lmstudio_models_json("not json").is_none());
    }

    #[test]
    fn lmstudio_origin_strips_v1_suffix() {
        assert_eq!(lmstudio_origin("http://localhost:1234/v1"), "http://localhost:1234");
        assert_eq!(lmstudio_origin("http://localhost:1234/v1/"), "http://localhost:1234");
        assert_eq!(lmstudio_origin("http://localhost:1234"), "http://localhost:1234");
    }

    #[test]
    fn remove_provider_sections_removes_provider_and_models_without_duplicates() {
        let input = r#"default_model = "glm/5.2"

[providers.glm]
type = "anthropic"
api_key = "key1"
base_url = "https://glm.example.com"

[providers.deepseek]
type = "anthropic"
api_key = "key2"
base_url = "https://deepseek.example.com"

[models."glm/5.2"]
provider = "glm"
model = "glm-5.2"

[models."deepseek/v4-flash"]
provider = "deepseek"
model = "deepseek-v4-flash"
"#;
        let result = remove_provider_sections(input, "glm");

        // 验证 glm provider 被删除
        assert!(!result.contains("[providers.glm]"));
        assert!(!result.contains("key1"));
        // 验证 glm model 被删除
        assert!(!result.contains("[models.\"glm/5.2\"]"));
        // 验证 deepseek 保留
        assert!(result.contains("[providers.deepseek]"));
        assert!(result.contains("[models.\"deepseek/v4-flash\"]"));
        // 验证无重复段
        let provider_count = result.matches("[providers.deepseek]").count();
        assert_eq!(provider_count, 1);
    }

    #[test]
    fn render_provider_toml_generates_valid_kimi_config() {
        let settings = serde_json::json!({
            "base_url": "https://open.bigmodel.cn/api/coding/paas/v4",
            "api_key": "test-key-12345",
            "wire_api": "openai",
            "model": "glm-5.2",
            "model_mappings": {
                "kimi-code/k3": "glm-5.2",
                "kimi-code/kimi-for-coding": "glm-5.1"
            },
            "temperature": 0.2
        });
        let cfg = parse_provider_config("zhipuglm", &settings).unwrap();
        let toml = render_provider_toml(&cfg);
        println!("=== 生成的 TOML ===\n{}", toml);
        // 验证关键结构
        assert!(toml.contains("[providers.zhipuglm]"));
        assert!(toml.contains("type = \"openai\""));
        assert!(toml.contains("base_url = \"https://open.bigmodel.cn/api/coding/paas/v4\""));
        assert!(toml.contains("[models.\"kimi-code/k3\"]"));
        assert!(toml.contains("model = \"glm-5.2\""));
        assert!(toml.contains("provider = \"zhipuglm\""));
    }

    #[test]
    fn kimi_cli_dir_defaults_to_home() {
        let _guard = lock_env();
        // 不依赖 KIMI_CODE_HOME 时, 默认 ~/.kimi-code
        env::remove_var("KIMI_CODE_HOME");
        let dir = get_kimi_cli_dir();
        assert!(dir.ends_with(".kimi-code"));
    }

    #[test]
    fn kimi_cli_dir_respects_env_override() {
        let _guard = lock_env();
        env::set_var("KIMI_CODE_HOME", "/tmp/custom-kimi-home");
        let dir = get_kimi_cli_dir();
        assert_eq!(dir, PathBuf::from("/tmp/custom-kimi-home"));
        env::remove_var("KIMI_CODE_HOME");
    }

    #[test]
    fn kimi_cli_config_path_appends_config_toml() {
        let _guard = lock_env();
        env::remove_var("KIMI_CODE_HOME");
        let path = get_kimi_cli_config_path();
        assert!(path.ends_with("config.toml"));
    }

    #[test]
    fn kimi_desktop_dir_contains_daimon_share() {
        let dir = get_kimi_desktop_dir();
        assert!(dir.ends_with("daimon-share"));
    }

    #[test]
    fn get_kimi_dir_dispatches_by_app_type() {
        let _guard = lock_env();
        env::remove_var("KIMI_CODE_HOME");
        let cli_dir = get_kimi_dir(&AppType::KimiCli);
        assert!(cli_dir.ends_with(".kimi-code"));
        let desktop_dir = get_kimi_dir(&AppType::KimiDesktop);
        assert!(desktop_dir.ends_with("daimon-share"));
    }
}
