//! The plugins of the window in the bindings (PL04, ADR 0083): the window never sends nor receives a path of the disk.
//! The folder is chosen by the core's dialog and kept there; choosing, installing and forgetting take no argument,
//! the check takes only the hash the person expects, and no output type names a path other than the one inside a
//! package (a problem's `file`, such as `src/index.ts`). `tests/bindings.rs` keeps the rest.

use std::fs;
use std::path::Path;
use std::sync::OnceLock;

fn generated() -> &'static str {
    static TEXT: OnceLock<String> = OnceLock::new();
    TEXT.get_or_init(|| {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bindings-plugins.ts");
        obsyd_core::export_bindings(&path).expect("the bindings can be generated");
        fs::read_to_string(path).expect("readable")
    })
}

fn command_line(name: &str) -> &'static str {
    generated()
        .lines()
        .find(|line| line.trim_start().starts_with(&format!("{name}: (")))
        .unwrap_or_else(|| panic!("no command {name}"))
}

fn type_block(name: &str) -> &'static str {
    let code = generated();
    let start = code
        .find(&format!("export type {name} ="))
        .unwrap_or_else(|| panic!("no type {name}"));
    let end = code[start..].find("\n\n").map_or(code.len(), |e| start + e);
    &code[start..end]
}

#[test]
fn choosing_installing_and_forgetting_a_folder_take_no_argument() {
    for name in [
        "pickPluginFolder",
        "installPlugin",
        "forgetPluginFolder",
        "listPlugins",
    ] {
        assert!(
            command_line(name).contains(&format!("{name}: (options?: InvokeOptions)")),
            "{}",
            command_line(name)
        );
    }
    assert!(
        command_line("checkPluginFolder")
            .contains("checkPluginFolder: (expectedHash: string | null, options?: InvokeOptions)")
    );
}

#[test]
fn no_plugin_type_of_the_window_carries_a_path_of_the_disk() {
    for name in [
        "PluginFolderInfo",
        "PluginCheck",
        "CheckedPackage",
        "PluginInstalled",
        "PluginRow",
    ] {
        let block = type_block(name);
        for banned in ["path", "source", "root", "folder"] {
            assert!(
                !block.contains(&format!("{banned}:")),
                "{name} has {banned}: {block}"
            );
        }
    }
    assert!(type_block("PackageProblem_Serialize").contains("file: string | null"));
}

#[test]
fn the_page_of_a_plugin_takes_its_id_and_names_no_path_address_or_secret() {
    assert!(
        command_line("pluginPage")
            .contains("pluginPage: (pluginId: string, options?: InvokeOptions)")
    );
    for name in ["PluginPage", "PluginProject", "PluginRun", "RunActions"] {
        let block = type_block(name);
        for banned in [
            "path", "source", "root", "folder", "address", "hash", "secret", "key", "token",
        ] {
            assert!(
                !block.contains(&format!("{banned}:")),
                "{name} has {banned}: {block}"
            );
        }
    }
}
