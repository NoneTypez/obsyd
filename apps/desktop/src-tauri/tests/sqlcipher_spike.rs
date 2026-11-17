//! T00e spike: a SQLCipher database made by the core is unreadable for the stock SQLite.
//!
//! Nothing here belongs to the application: no tables of the product, no migrations, no link to the vault
//! (that is K02). Every value is fictional. The stock reader is the `sqlite3` command-line tool when the
//! machine has it (macOS), otherwise the `sqlite3` module of Python (the Windows runners).

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, ErrorCode};

const PASSWORD: &str = "fictional-db-pass-1234";
const WRONG_PASSWORD: &str = "fictional-db-pass-9999";
const NOTE: &str = "fictional-note-0001";
const SQL_READ: &str = "SELECT note FROM spike";
const PLAIN_HEADER: &[u8] = b"SQLite format 3\0";
const PYTHON_READER: &str = "import sqlite3, sys; \
    print(sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchall())";

static NEXT_FOLDER: AtomicUsize = AtomicUsize::new(0);

/// A scratch folder that disappears with the test.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Self {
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

    fn file(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn create_database(path: &Path, password: Option<&str>) {
    let conn = Connection::open(path).expect("opens a new database");
    if let Some(password) = password {
        conn.pragma_update(None, "key", password)
            .expect("sets the key");
    }
    conn.execute_batch("CREATE TABLE spike (note TEXT NOT NULL)")
        .expect("creates the table");
    conn.execute("INSERT INTO spike (note) VALUES (?1)", [NOTE])
        .expect("writes the row");
    conn.close().expect("closes the database");
}

fn read_note(path: &Path, password: Option<&str>) -> rusqlite::Result<String> {
    let conn = Connection::open(path)?;
    if let Some(password) = password {
        conn.pragma_update(None, "key", password)?;
    }
    conn.query_row(SQL_READ, [], |row| row.get(0))
}

/// How the stock SQLite is reached on this machine.
enum StockReader {
    Cli,
    Python(&'static str),
}

impl StockReader {
    fn find() -> Self {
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
    fn query(&self, path: &Path) -> (bool, String) {
        let output = match self {
            Self::Cli => Command::new("sqlite3").arg(path).arg(SQL_READ).output(),
            Self::Python(python) => Command::new(python)
                .args(["-I", "-c", PYTHON_READER])
                .arg(path)
                .arg(SQL_READ)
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

    fn name(&self) -> String {
        match self {
            Self::Cli => "sqlite3 command-line tool".to_owned(),
            Self::Python(python) => format!("{python} sqlite3 module"),
        }
    }
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle)
}

#[test]
fn sqlcipher_is_built_in_and_reports_its_version() {
    let conn = Connection::open_in_memory().expect("opens in memory");
    let version: String = conn
        .query_row("PRAGMA cipher_version", [], |row| row.get(0))
        .expect("SQLCipher answers");
    assert!(!version.is_empty(), "this is plain SQLite, not SQLCipher");
    println!("SQLCipher {version}");
}

#[test]
fn the_file_of_a_protected_database_looks_like_noise() {
    let scratch = Scratch::new();
    let path = scratch.file("protected.db");
    create_database(&path, Some(PASSWORD));
    let bytes = fs::read(&path).expect("reads the file");
    assert!(bytes.len() >= 4096, "a database file has at least one page");
    assert!(
        !bytes.starts_with(PLAIN_HEADER),
        "the plain SQLite header is visible"
    );
    assert!(
        !contains(&bytes, NOTE.as_bytes()),
        "the row is visible in the file"
    );
}

#[test]
fn the_stock_sqlite_refuses_the_protected_file_but_reads_a_plain_one() {
    let scratch = Scratch::new();
    let reader = StockReader::find();

    let plain = scratch.file("plain.db");
    create_database(&plain, None);
    let (ok, printed) = reader.query(&plain);
    assert!(
        ok && printed.contains(NOTE),
        "the control file is unreadable: {printed}"
    );

    let protected = scratch.file("protected.db");
    create_database(&protected, Some(PASSWORD));
    let (ok, printed) = reader.query(&protected);
    assert!(!ok, "the stock SQLite opened a protected file");
    assert!(
        printed.contains("file is not a database"),
        "unexpected answer: {printed}"
    );
    assert!(!printed.contains(NOTE));
    println!(
        "stock reader: {}; answer: {}",
        reader.name(),
        printed.trim()
    );
}

#[test]
fn the_core_reads_with_the_right_password_and_refuses_the_rest() {
    let scratch = Scratch::new();
    let path = scratch.file("protected.db");
    create_database(&path, Some(PASSWORD));

    assert_eq!(read_note(&path, Some(PASSWORD)).as_deref(), Ok(NOTE));
    for attempt in [Some(WRONG_PASSWORD), None] {
        let error = read_note(&path, attempt).expect_err("must be refused");
        assert_eq!(error.sqlite_error_code(), Some(ErrorCode::NotADatabase));
    }
}
