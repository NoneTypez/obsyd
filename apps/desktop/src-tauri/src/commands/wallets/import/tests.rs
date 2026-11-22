//! The key file from the dialog to the report (W04, ADR 0045), on real files and a real database. EVM lines are the
//! public vectors of ethereum/tests, the WIF is the public vector of the key 1; nothing here belongs to anybody.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::Value;

use super::super::{LineRefusal, RefusedLine, WalletError};
use super::{ImportProgress, PickedKeyFile, delete_with, import_text_with, pick_with, read_picked};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{ActivityLog, Wallets};

fn evm_key(index: usize) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../../../signer/evm/vectors.json")).expect("parse");
    vectors["keyaddr"][index]["key"]
        .as_str()
        .expect("key")
        .to_owned()
}

/// One line of each form, blank lines between them, then text, an address and a key that is already in. The
/// Solana array counts 1 to 64 and the TON line is the number 5, so neither public half is the key of its secret
/// half.
fn sample_lines() -> Vec<String> {
    let solana: Vec<String> = (1..=64).map(|n: u8| n.to_string()).collect();
    vec![
        format!("0x{}", evm_key(0)),
        String::new(),
        "KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn".to_owned(),
        "   ".to_owned(),
        format!("[{}]", solana.join(",")),
        format!("suiprivkey1{}", "q".repeat(59)),
        format!("{:0128x}", 5),
        "abandon ability able about above absent absorb abstract absurd abuse access accident"
            .to_owned(),
        format!("0x{}", "ab".repeat(20)),
        evm_key(0),
        format!("{:064x}", 0),
        evm_key(1),
    ]
}

fn write_file(fixture: &Fixture, name: &str, text: &str) -> PathBuf {
    let path = fixture.dir().join(name);
    std::fs::write(&path, text).expect("writes");
    path
}

fn sample_file(fixture: &Fixture) -> PathBuf {
    write_file(fixture, "keys-batch-03.txt", &sample_lines().join("\n"))
}

fn import(
    fixture: &Fixture,
    text: &str,
) -> (
    Result<super::ImportSummary, WalletError>,
    Vec<ImportProgress>,
) {
    let cancel = AtomicBool::new(false);
    let mut seen = Vec::new();
    let (result, _) = fixture.call(|v| {
        Ok(import_text_with(v, text, &cancel, &mut |done, total| {
            seen.push(ImportProgress { done, total });
        }))
    });
    (result.expect("runs"), seen)
}

fn refused(line: u32, reason: LineRefusal) -> RefusedLine {
    RefusedLine { line, reason }
}

fn stored(fixture: &Fixture) -> usize {
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    rows.expect("runs").expect("lists").len()
}

#[test]
fn every_line_is_judged_by_its_form_and_reported_by_number_and_reason() {
    let fixture = opened();
    let (summary, _) = import(&fixture, &sample_lines().join("\n"));
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 3);
    assert_eq!(
        summary.refused,
        [
            refused(5, LineRefusal::Format),
            refused(6, LineRefusal::Unsupported),
            refused(7, LineRefusal::Format),
            refused(8, LineRefusal::Format),
            refused(9, LineRefusal::Network),
            refused(10, LineRefusal::Duplicate),
            refused(11, LineRefusal::OutOfRange),
        ]
    );
    assert_eq!(stored(&fixture), 3);
}

/// Key 1 as a compressed and an uncompressed mainnet WIF, and as a testnet WIF (Bitcoin wiki form, key 1 is the
/// curve's smallest key; it belongs to nobody).
const KEY_ONE_WIF: &str = "KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn";
const KEY_ONE_WIF_UNCOMPRESSED: &str = "5HpHagT65TZzG1PH3CSu63k8DbpvD8s5ip4nEB3kEsreAnchuDf";
const KEY_ONE_WIF_TESTNET: &str = "cMahea7zqjxrtgAbB7LSGbcQUr1uX1ojuat9jZodMN87JcbXMTcA";

#[test]
fn a_bitcoin_wif_becomes_a_wallet_with_its_p2wpkh_address() {
    let fixture = opened();
    let broken = format!("{}j", &KEY_ONE_WIF[..KEY_ONE_WIF.len() - 1]);
    let text = [
        KEY_ONE_WIF,
        KEY_ONE_WIF_UNCOMPRESSED,
        KEY_ONE_WIF_TESTNET,
        &broken,
    ]
    .join("\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 1);
    assert_eq!(
        summary.refused,
        [
            refused(2, LineRefusal::Duplicate),
            refused(3, LineRefusal::Unsupported),
            refused(4, LineRefusal::Format),
        ]
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let rows = rows.expect("runs").expect("lists");
    let wallets: Vec<(&str, &str)> = rows
        .iter()
        .map(|w| (w.chain_key.as_str(), w.address.as_str()))
        .collect();
    assert_eq!(
        wallets,
        [("bitcoin", "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")]
    );
}

fn solana_vector(index: usize, name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../../../signer/solana/vectors.json")).expect("parse");
    vectors["rfc8032"][index][name]
        .as_str()
        .expect(name)
        .to_owned()
}

/// The 64 keypair bytes of an RFC 8032 vector, as the numbers of a `solana-keygen` array.
fn solana_numbers(index: usize) -> Vec<String> {
    let hex = format!(
        "{}{}",
        solana_vector(index, "secret"),
        solana_vector(index, "public")
    );
    (0..hex.len())
        .step_by(2)
        .map(|at| {
            u8::from_str_radix(&hex[at..at + 2], 16)
                .expect("hex")
                .to_string()
        })
        .collect()
}

fn solana_array(numbers: &[String]) -> String {
    format!("[{}]", numbers.join(", "))
}

#[test]
fn a_solana_keypair_line_becomes_a_wallet_with_its_base58_address() {
    let fixture = opened();
    let (first, second) = (solana_numbers(0), solana_numbers(1));
    let mixed: Vec<String> = first[..32].iter().chain(&second[32..]).cloned().collect();
    let text = [
        solana_vector(0, "keypair"),
        solana_array(&first),
        solana_array(&mixed),
        solana_array(&second),
    ]
    .join("\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 2);
    assert_eq!(
        summary.refused,
        [
            refused(2, LineRefusal::Duplicate),
            refused(3, LineRefusal::Format)
        ]
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let mut wallets: Vec<(String, String)> = rows
        .expect("runs")
        .expect("lists")
        .into_iter()
        .map(|w| (w.chain_key, w.address))
        .collect();
    wallets.sort();
    let mut expected = vec![
        ("solana".to_owned(), solana_vector(0, "address")),
        ("solana".to_owned(), solana_vector(1, "address")),
    ];
    expected.sort();
    assert_eq!(wallets, expected);
}

#[test]
fn progress_counts_the_non_blank_lines_up_to_the_total() {
    let fixture = opened();
    let (_, seen) = import(&fixture, &sample_lines().join("\n"));
    assert_eq!(
        seen.last(),
        Some(&ImportProgress {
            done: 10,
            total: 10
        })
    );
    assert!(seen.windows(2).all(|w| w[0].done < w[1].done));
}

#[test]
fn a_byte_order_mark_and_crlf_endings_keep_the_line_numbers() {
    let fixture = opened();
    let text = format!("\u{feff}{}\r\n\r\nnot a key\r\n", evm_key(0));
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 1);
    assert_eq!(summary.refused, [refused(3, LineRefusal::Format)]);
}

#[test]
fn a_cancel_between_two_lines_stores_nothing() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let text = sample_lines().join("\n");
    let (result, _) = fixture.call(|v| {
        Ok(import_text_with(v, &text, &cancel, &mut |done, _| {
            if done == 1 {
                cancel.store(true, Ordering::SeqCst);
            }
        }))
    });
    assert_eq!(result.expect("runs").err(), Some(WalletError::Cancelled));
    assert_eq!(stored(&fixture), 0);
}

#[test]
fn picking_holds_the_path_and_tells_the_name_and_the_non_blank_lines() {
    let fixture = opened();
    let picked = PickedKeyFile::default();
    let path = sample_file(&fixture);
    let info = pick_with(&picked, Some(path))
        .expect("picks")
        .expect("chosen");
    assert_eq!((info.name.as_str(), info.lines), ("keys-batch-03.txt", 10));
    assert_eq!(pick_with(&picked, None), Ok(None));
    assert!(read_picked(&picked).expect("reads").contains("suiprivkey1"));
}

#[test]
fn a_missing_or_oversized_file_is_refused_and_not_held() {
    let fixture = opened();
    let picked = PickedKeyFile::default();
    let missing = fixture.dir().join("missing.txt");
    assert_eq!(
        pick_with(&picked, Some(missing)),
        Err(WalletError::FileUnreadable)
    );
    let big = write_file(&fixture, "big.txt", &"a".repeat(1024 * 1024 + 1));
    assert_eq!(
        pick_with(&picked, Some(big)),
        Err(WalletError::FileUnreadable)
    );
    assert_eq!(
        read_picked(&picked).err(),
        Some(WalletError::FileUnreadable)
    );
}

#[test]
fn the_file_is_deleted_only_after_an_import_and_then_forgotten() {
    let fixture = opened();
    let picked = PickedKeyFile::default();
    let path = sample_file(&fixture);
    pick_with(&picked, Some(path.clone())).expect("picks");
    let early = fixture
        .call(|v| Ok(delete_with(v, &picked)))
        .0
        .expect("runs");
    assert_eq!(early, Err(WalletError::FileUnreadable));
    assert!(path.exists());
    picked.mark_imported();
    let done = fixture
        .call(|v| Ok(delete_with(v, &picked)))
        .0
        .expect("runs");
    assert_eq!(done, Ok(()));
    assert!(!path.exists());
    assert_eq!(
        read_picked(&picked).err(),
        Some(WalletError::FileUnreadable)
    );
    let (log, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(1)));
    let entry = log.expect("runs").expect("reads").remove(0);
    assert_eq!(
        (entry.action.as_str(), entry.details.as_str()),
        ("delete_file", "")
    );
}

#[test]
fn nothing_the_window_or_the_log_sees_carries_a_line_of_the_file() {
    let fixture = opened();
    let lines = sample_lines();
    let (summary, seen) = import(&fixture, &lines.join("\n"));
    let (log, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(10)));
    let log: Vec<String> = log
        .expect("runs")
        .expect("reads")
        .into_iter()
        .map(|e| format!("{} {} {}", e.category, e.action, e.details))
        .collect();
    let seen_by_window = format!(
        "{} {} {log:?}",
        serde_json::to_string(&summary.expect("imports")).expect("json"),
        serde_json::to_string(&seen).expect("json"),
    );
    for line in lines.iter().filter(|l| l.trim().len() > 8) {
        let body = line.trim().trim_start_matches("0x");
        assert!(!seen_by_window.contains(body), "leaks a line: {body:.12}…");
    }
}

fn ton_vector(index: usize, name: &str) -> String {
    let vectors: Value =
        serde_json::from_str(include_str!("../../../signer/ton/vectors.json")).expect("parse");
    vectors["rfc8032"][index][name]
        .as_str()
        .expect(name)
        .to_owned()
}

#[test]
fn a_ton_secret_key_line_becomes_a_wallet_with_its_w5r1_address() {
    let fixture = opened();
    let mixed = format!("{}{}", ton_vector(0, "secret"), ton_vector(1, "public"));
    let text = [
        ton_vector(0, "secretKey"),
        ton_vector(0, "secretKey").to_uppercase(),
        mixed,
        ton_vector(1, "secretKey"),
    ]
    .join("\n");
    let (summary, _) = import(&fixture, &text);
    let summary = summary.expect("imports");
    assert_eq!(summary.accepted, 2);
    assert_eq!(
        summary.refused,
        [
            refused(2, LineRefusal::Duplicate),
            refused(3, LineRefusal::Format)
        ]
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let mut wallets: Vec<(String, String)> = rows
        .expect("runs")
        .expect("lists")
        .into_iter()
        .map(|w| (w.chain_key, w.address))
        .collect();
    wallets.sort();
    let mut expected = vec![
        ("ton".to_owned(), ton_vector(0, "address")),
        ("ton".to_owned(), ton_vector(1, "address")),
    ];
    expected.sort();
    assert_eq!(wallets, expected);
}
