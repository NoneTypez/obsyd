//! T00e spike: a SQLCipher database made by the core is unreadable for the stock SQLite.
//!
//! Nothing here belongs to the application: no tables of the product, no migrations, no link to the vault
//! (that is K02). Every value is fictional. The stock reader is the `sqlite3` command-line tool when the
//! machine has it (macOS), otherwise the `sqlite3` module of Python (the Windows runners).

use std::fs;
use std::path::Path;

use rusqlite::{Connection, ErrorCode};

mod common;
use common::{PLAIN_HEADER, Scratch, StockReader, contains};

const PASSWORD: &str = "fictional-db-pass-1234";
const WRONG_PASSWORD: &str = "fictional-db-pass-9999";
const NOTE: &str = "fictional-note-0001";
const SQL_READ: &str = "SELECT note FROM spike";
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
    let (ok, printed) = reader.query(&plain, SQL_READ);
    assert!(
        ok && printed.contains(NOTE),
        "the control file is unreadable: {printed}"
    );

    let protected = scratch.file("protected.db");
    create_database(&protected, Some(PASSWORD));
    let (ok, printed) = reader.query(&protected, SQL_READ);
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
