//! Helpers shared by the integration tests: a scratch folder that disappears with the test and the stock
//! SQLite reader (the `sqlite3` tool, otherwise the `sqlite3` module of Python).
#![allow(dead_code)]

pub mod adapter_site;
pub mod browser_site;
pub mod btc_data;
pub mod chain;
pub mod cosmos_data;
pub mod evm;
pub mod evm_data;
pub mod exchange;
pub mod exchange_bench;
pub mod leak;
pub mod leak_places;
pub mod machine;
pub mod node;
pub mod plugin;
pub mod plugin_profile;
pub mod plugin_site;
pub mod plugin_trial;
pub mod proxy;
pub mod rlp;
pub mod sol_data;
pub mod sui_data;
pub mod sweep;
pub mod sweep_keys;
pub mod sweep_runs;
pub mod tokens;
pub mod ton_data;
pub mod transfer;

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub const PLAIN_HEADER: &[u8] = b"SQLite format 3\0";
const PYTHON_READER: &str = "import sqlite3, sys; \
    print(sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchall())";

static NEXT_FOLDER: AtomicUsize = AtomicUsize::new(0);

/// A scratch folder that disappears with the test.
pub struct Scratch(PathBuf);

impl Scratch {
    pub fn new() -> Self {
        // Tests run in parallel and a clock can be coarse (microseconds on macOS): a counter keeps names apart.
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("the clock is after 1970")
            .as_nanos();
        let number = NEXT_FOLDER.fetch_add(1, Ordering::Relaxed);
        let name = format!("obsyd-spike-{}-{nanos}-{number}", std::process::id());
        let dir = std::env::temp_dir().join(name);
        fs::create_dir_all(&dir).expect("creates the scratch folder");
        Self(dir)
    }

    pub fn file(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// How the stock SQLite is reached on this machine.
pub enum StockReader {
    Cli,
    Python(&'static str),
}

impl StockReader {
    pub fn find() -> Self {
        let works = |mut command: Command| {
            command
                .output()
                .map(|out| out.status.success())
                .unwrap_or(false)
        };
        let mut cli = Command::new("sqlite3");
        cli.arg("-version");
        if works(cli) {
            return Self::Cli;
        }
        for python in ["python3", "python"] {
            let mut probe = Command::new(python);
            probe.args(["-I", "-c", "import sqlite3"]);
            if works(probe) {
                return Self::Python(python);
            }
        }
        panic!("neither the sqlite3 tool nor Python with sqlite3 is on this machine");
    }

    /// Runs one query against the file; returns (success, everything printed).
    pub fn query(&self, path: &Path, sql: &str) -> (bool, String) {
        let output = match self {
            Self::Cli => Command::new("sqlite3").arg(path).arg(sql).output(),
            Self::Python(python) => Command::new(python)
                .args(["-I", "-c", PYTHON_READER])
                .arg(path)
                .arg(sql)
                .output(),
        }
        .expect("runs the stock reader");
        let printed = format!(
            "{}{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
        (output.status.success(), printed)
    }

    pub fn name(&self) -> String {
        match self {
            Self::Cli => "sqlite3 command-line tool".to_owned(),
            Self::Python(python) => format!("{python} sqlite3 module"),
        }
    }
}

pub fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle)
}
