//! How the sidecar process is started (ADR 0028): the Node binary and its arguments, an emptied environment.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;

use super::SidecarError;

/// The name of the Node binary next to the application executable (`externalBin` of Tauri).
pub const NODE_BINARY: &str = "obsyd-node";
/// Where the bundled sidecar lies inside the resource folder of the application.
pub const SCRIPT_IN_RESOURCES: [&str; 2] = ["sidecar", "sidecar.mjs"];

/// Environment variables Node needs on Windows; nothing else reaches the sidecar.
const WINDOWS_ENVIRONMENT: [&str; 3] = ["SystemRoot", "TEMP", "TMP"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SidecarCommand {
    program: PathBuf,
    args: Vec<OsString>,
}

impl SidecarCommand {
    pub fn new(program: PathBuf, args: Vec<OsString>) -> Self {
        Self { program, args }
    }

    /// The sidecar of an installed (or `pnpm tauri dev`) application: `obsyd-node` next to the executable and
    /// `sidecar/sidecar.mjs` in the resources.
    pub fn bundled(exe_dir: &Path, resource_dir: &Path) -> Result<Self, SidecarError> {
        let program = exe_dir.join(format!("{NODE_BINARY}{}", std::env::consts::EXE_SUFFIX));
        let script = SCRIPT_IN_RESOURCES
            .iter()
            .fold(resource_dir.to_path_buf(), |path, part| path.join(part));
        if !program.is_file() || !script.is_file() {
            return Err(SidecarError::Missing);
        }
        Ok(Self::new(program, vec![script.into_os_string()]))
    }

    pub fn program(&self) -> &Path {
        &self.program
    }

    /// The command with an empty environment: no secret can reach the sidecar through it.
    pub fn to_command(&self) -> Command {
        let mut command = Command::new(&self.program);
        command.args(&self.args).env_clear();
        if cfg!(windows) {
            for name in WINDOWS_ENVIRONMENT {
                if let Some(value) = std::env::var_os(name) {
                    command.env(name, value);
                }
            }
        }
        command
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "obsyd-sidecar-{name}-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("res").join("sidecar")).expect("creates");
        dir
    }

    #[test]
    fn the_bundled_sidecar_is_node_next_to_the_executable_and_the_script_in_the_resources() {
        let dir = scratch("bundled");
        let exe = dir.join(format!("{NODE_BINARY}{}", std::env::consts::EXE_SUFFIX));
        let script = dir.join("res").join("sidecar").join("sidecar.mjs");
        assert_eq!(
            SidecarCommand::bundled(&dir, &dir.join("res")),
            Err(SidecarError::Missing)
        );
        std::fs::write(&exe, b"").expect("writes");
        assert_eq!(
            SidecarCommand::bundled(&dir, &dir.join("res")),
            Err(SidecarError::Missing)
        );
        std::fs::write(&script, b"").expect("writes");
        let command = SidecarCommand::bundled(&dir, &dir.join("res")).expect("found");
        assert_eq!(command.program(), exe);
        assert_eq!(command.args, vec![script.into_os_string()]);
        std::fs::remove_dir_all(&dir).expect("cleans up");
    }

    #[test]
    fn the_command_does_not_inherit_the_environment() {
        let command = SidecarCommand::new(PathBuf::from("node"), vec![]).to_command();
        let names: Vec<String> = command
            .get_envs()
            .filter(|(_, value)| value.is_some())
            .map(|(name, _)| name.to_string_lossy().into_owned())
            .collect();
        for name in &names {
            assert!(WINDOWS_ENVIRONMENT.contains(&name.as_str()), "{name}");
        }
    }
}
