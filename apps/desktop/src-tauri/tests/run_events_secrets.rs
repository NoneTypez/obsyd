//! Criterion 3 of RN01b (ADR 0078): no secret is in any line of any run. A transfer the core signs and a local chain
//! takes, a sidecar that asks the core to sign one wei more (refused), and a run of a permit that is paused, resumed
//! and stopped by the person — then every line of `run_events` and every line of the
//! audit log is searched for the private key, the signature of the transaction and the master password, whole and
//! in any 16-character piece, in either case.

mod common;

use common::evm::PASSWORD;
use common::node::dev_sidecar;
use common::transfer::{
    Bench, RECIPIENT, bench, send, serve_ethereum, start, tampering_sidecar, transfer,
};
use obsyd_core::db::{AllowKind, Allowed, Database};
use obsyd_core::limits::LimitInput;
use obsyd_core::runs::Permit;
use obsyd_core::vault::{Clock, PasswordInput, SystemClock};

/// Every piece of `text` this long is searched for, so a part of a secret is found too.
const PIECE: usize = 16;

fn database(bench: &Bench) -> Database {
    bench
        .vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("the database")
}

/// Every line of every run and of the audit log, as text.
fn every_line(database: &Database) -> Vec<String> {
    let read = |sql: &str| {
        database
            .with(|conn| {
                let mut query = conn.prepare(sql)?;
                let rows = query.query_map([], |row| row.get::<_, String>(0))?;
                Ok(rows.collect::<Result<Vec<_>, _>>()?)
            })
            .expect("reads")
    };
    let mut lines = read(
        "SELECT level || ' ' || step || ' ' || message || ' ' || COALESCE(item_id, '') FROM run_events",
    );
    lines.extend(read(
        "SELECT category || ' ' || action || ' ' || details FROM activity_log",
    ));
    lines
}

fn pieces(secret: &str) -> Vec<String> {
    let secret = secret.to_lowercase();
    if secret.len() <= PIECE {
        return vec![secret];
    }
    (0..=secret.len() - PIECE)
        .map(|at| secret[at..at + PIECE].to_owned())
        .collect()
}

fn private_key(bench: &Bench) -> String {
    let revealed = bench
        .vault
        .call(|v| v.reveal(bench.secret, &PasswordInput::new(PASSWORD.to_owned())))
        .0
        .expect("reveals");
    revealed
        .value
        .expose()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// A run of a permit for the bench's wallet: paused, resumed, stopped by the person.
fn paused_and_stopped(bench: &Bench, database: &Database) {
    let permit = Permit {
        plugin: None,
        project_id: None,
        limits: LimitInput::defaults(),
        wallet_ids: vec![bench.wallet.clone()],
        allow: vec![Allowed {
            kind: AllowKind::Recipient,
            chain_key: "evm:1".to_owned(),
            address: RECIPIENT.to_owned(),
        }],
    };
    let now = SystemClock.now_ms();
    let run = bench
        .vault
        .call(|v| Ok(bench.book.approve(v, database, &permit, now)))
        .0
        .expect("runs")
        .expect("allows");
    bench.book.pause(database, &run, now).expect("pauses");
    bench.book.resume(database, &run, now).expect("resumes");
    assert!(bench.book.cancel(database, &run, now));
}

#[test]
fn no_key_signature_or_password_is_in_any_line_of_a_run() {
    let taken = bench();
    let (sidecar, _) = start(&taken, dev_sidecar());
    serve_ethereum(&taken, &sidecar);
    send(&taken, &sidecar, &transfer(&taken, "ETH", "0.40")).expect("sends");
    let raw = taken.chain.taken()[0]
        .raw
        .trim_start_matches("0x")
        .to_owned();
    // The end of a signed EIP-1559 transaction is its signature: the parity, r and s.
    let signature = raw[raw.len() - 2 * 67..].to_owned();
    let database = database(&taken);
    paused_and_stopped(&taken, &database);

    let refused = bench();
    let (tampering, _) = start(&refused, tampering_sidecar());
    serve_ethereum(&refused, &tampering);
    assert!(send(&refused, &tampering, &transfer(&refused, "ETH", "0.40")).is_err());

    let mut lines = every_line(&database);
    lines.extend(every_line(&self::database(&refused)));
    let text = lines.join("\n").to_lowercase();
    for line in [
        "signed;",
        "sent; hash=0x",
        "refused; reason=claim",
        "pause",
        "resume",
        "userstop",
    ] {
        assert!(text.contains(line), "the runs wrote `{line}`:\n{text}");
    }
    let secrets = [
        ("the private key of the taken run", private_key(&taken)),
        ("the private key of the refused run", private_key(&refused)),
        ("the signature", signature),
        ("the master password", PASSWORD.to_owned()),
    ];
    for (name, secret) in &secrets {
        for piece in pieces(secret) {
            assert!(!text.contains(&piece), "{name} is in a line: {piece}");
        }
    }
}
