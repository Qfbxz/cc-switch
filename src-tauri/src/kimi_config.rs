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
pub fn read_kimi_desktop_config_text() -> Result<String, AppError> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_config::AppType;
    use std::env;

    #[test]
    fn kimi_cli_dir_defaults_to_home() {
        // 不依赖 KIMI_CODE_HOME 时, 默认 ~/.kimi-code
        env::remove_var("KIMI_CODE_HOME");
        let dir = get_kimi_cli_dir();
        assert!(dir.ends_with(".kimi-code"));
    }

    #[test]
    fn kimi_cli_dir_respects_env_override() {
        env::set_var("KIMI_CODE_HOME", "/tmp/custom-kimi-home");
        let dir = get_kimi_cli_dir();
        assert_eq!(dir, PathBuf::from("/tmp/custom-kimi-home"));
        env::remove_var("KIMI_CODE_HOME");
    }

    #[test]
    fn kimi_cli_config_path_appends_config_toml() {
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
        env::remove_var("KIMI_CODE_HOME");
        let cli_dir = get_kimi_dir(&AppType::KimiCli);
        assert!(cli_dir.ends_with(".kimi-code"));
        let desktop_dir = get_kimi_dir(&AppType::KimiDesktop);
        assert!(desktop_dir.ends_with("daimon-share"));
    }
}
