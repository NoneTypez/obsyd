//! Z03: the places of the application read into a `Haystack` — every value of every table of the open database,
//! the lines of the runs, the sidecar's own output and the short log of the plugins.

use std::time::Duration;

use obsyd_core::db::Database;
use obsyd_core::sidecar::{Sidecar, Tap};
use rusqlite::types::ValueRef;
use serde_json::{Value, json};

use super::leak::Haystack;

fn table_text(conn: &rusqlite::Connection, name: &str) -> rusqlite::Result<Vec<u8>> {
    let mut query = conn.prepare(&format!("SELECT * FROM \"{name}\""))?;
    let columns = query.column_count();
    let mut rows = query.query([])?;
    let mut bytes = Vec::new();
    while let Some(row) = rows.next()? {
        for at in 0..columns {
            match row.get_ref(at)? {
                ValueRef::Text(value) | ValueRef::Blob(value) => bytes.extend_from_slice(value),
                ValueRef::Integer(n) => bytes.extend_from_slice(n.to_string().as_bytes()),
                ValueRef::Real(x) => bytes.extend_from_slice(x.to_string().as_bytes()),
                ValueRef::Null => {}
            }
            bytes.push(b'\n');
        }
    }
    Ok(bytes)
}

/// Every value of every table, each table a place `table <name>` (the vault's own records too: they hold only
/// ciphertext).
pub fn database_values(hay: &mut Haystack, database: &Database) {
    let tables = database
        .with(|conn| {
            let mut query =
                conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")?;
            let names = query
                .query_map([], |row| row.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            let mut tables = Vec::new();
            for name in names {
                let text = table_text(conn, &name)?;
                tables.push((name, text));
            }
            Ok(tables)
        })
        .expect("reads every table");
    for (name, bytes) in tables {
        hay.add(&format!("table {name}"), bytes);
    }
}

/// The sidecar's stderr and log notifications the core kept.
pub fn sidecar_output(hay: &mut Haystack, sidecar: &Sidecar) {
    hay.add_text("sidecar stderr", &sidecar.stderr_tail().join("\n"));
}

/// The short log the sidecar keeps of the plugins' printed lines (`plugin.console`), for `runs`.
pub fn plugin_console(hay: &mut Haystack, sidecar: &Sidecar, runs: &[&str]) {
    for run in runs {
        let answer: Value = sidecar
            .call(
                "plugin.console",
                json!({ "runId": run }),
                Duration::from_secs(5),
            )
            .expect("the short log");
        hay.add_json(&format!("plugin console {run}"), &answer);
    }
}

/// The requests per host the sidecar's gate counted (`net.usage`).
pub fn sidecar_usage(hay: &mut Haystack, sidecar: &Sidecar) {
    let usage: Value = sidecar
        .call("net.usage", json!({}), Duration::from_secs(5))
        .expect("the usage");
    hay.add_json("net.usage", &usage);
}

/// One line of the traffic between the core and the sidecar, with the method it belongs to: a request names it, an
/// answer belongs to the latest earlier request with its id.
pub fn traffic_lines(tap: &Tap) -> Vec<(String, String)> {
    let bytes = tap.lock().expect("the tap").clone();
    let text = String::from_utf8_lossy(&bytes).into_owned();
    let mut asked: Vec<(Value, String)> = Vec::new();
    let mut lines = Vec::new();
    for line in text.lines().filter(|line| !line.trim().is_empty()) {
        let message: Value = serde_json::from_str(line).unwrap_or(Value::Null);
        let method = match message.get("method").and_then(Value::as_str) {
            Some(method) => {
                if let Some(id) = message.get("id") {
                    asked.push((id.clone(), method.to_owned()));
                }
                method.to_owned()
            }
            None => asked
                .iter()
                .rev()
                .find(|(id, _)| Some(id) == message.get("id"))
                .map(|(_, method)| format!("answer to {method}"))
                .unwrap_or_else(|| "unknown".to_owned()),
        };
        lines.push((method, line.to_owned()));
    }
    lines
}
