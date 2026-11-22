//! «Show key» of a wallet (W05, ADR 0046): the password again, the key as hex for 30 seconds, an audit entry that
//! names the wallet and never the key or the address. Key 1 is the curve's smallest key; it belongs to nobody.

use super::reveal::reveal_key_with;
use super::{WalletError, import_evm_lines_with};
use crate::commands::test_fixture::{Fixture, PASSWORD, opened};
use crate::db::ActivityLog;

fn key_one() -> String {
    format!("{:064x}", 1)
}

fn imported(fixture: &Fixture) -> (String, String) {
    let line = key_one();
    let (report, _) = fixture.call(|v| Ok(import_evm_lines_with(v, &[line.as_str()])));
    let wallet = report.expect("runs").expect("imports").accepted.remove(0);
    (wallet.id, wallet.address)
}

fn log(fixture: &Fixture) -> Vec<String> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    let entries = entries.expect("runs").expect("reads");
    entries
        .into_iter()
        .map(|e| format!("{} {} {}", e.category, e.action, e.details))
        .collect()
}

fn reveal(
    fixture: &Fixture,
    wallet: &str,
    password: &str,
) -> Result<super::RevealedKey, WalletError> {
    let password = password.to_owned();
    fixture
        .call(|v| Ok(reveal_key_with(v, wallet, password)))
        .0
        .expect("runs")
}

#[test]
fn the_key_is_shown_as_hex_for_30_seconds_after_the_password() {
    let fixture = opened();
    let (wallet, _) = imported(&fixture);
    let shown = reveal(&fixture, &wallet, PASSWORD).expect("shows");
    assert_eq!(shown.value, key_one());
    assert_eq!(shown.hide_after_ms, 30_000);
    assert!(format!("{shown:?}").contains("<redacted>"));
    assert!(!format!("{shown:?}").contains(&key_one()));
}

#[test]
fn a_wrong_password_is_refused_and_both_attempts_are_logged_without_the_key() {
    let fixture = opened();
    let (wallet, address) = imported(&fixture);
    let wrong = reveal(&fixture, &wallet, "fictional-pass-9999");
    assert_eq!(wrong.err(), Some(WalletError::WrongPassword));
    reveal(&fixture, &wallet, PASSWORD).expect("shows");
    let log = log(&fixture);
    let chain = "chain=evm";
    assert_eq!(
        log[0],
        format!("wallets reveal_key wallet={wallet}; {chain}")
    );
    assert_eq!(
        log[1],
        format!("wallets reveal_denied wallet={wallet}; {chain}")
    );
    let all = log.join("\n");
    assert!(!all.contains(&key_one()[48..]) && !all.contains(&address));
}

#[test]
fn an_unknown_wallet_or_a_locked_vault_shows_nothing() {
    let fixture = opened();
    let (wallet, _) = imported(&fixture);
    let ghost = "00000000-0000-4000-8000-00000000dead";
    assert_eq!(
        reveal(&fixture, ghost, PASSWORD).err(),
        Some(WalletError::UnknownWallet)
    );
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(
        reveal(&fixture, &wallet, PASSWORD).err(),
        Some(WalletError::Locked)
    );
}

#[test]
fn a_bitcoin_key_is_shown_as_a_compressed_wif() {
    let fixture = opened();
    let line = "5HpHagT65TZzG1PH3CSu63k8DbpvD8s5ip4nEB3kEsreAnchuDf";
    let (report, _) = fixture.call(|v| Ok(super::import_evm_lines_with(v, &[line])));
    let wallet = report.expect("runs").expect("imports").accepted.remove(0);
    let shown = reveal(&fixture, &wallet.id, PASSWORD).expect("shows");
    assert_eq!(
        shown.value,
        "KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn"
    );
    assert_eq!(shown.hide_after_ms, 30_000);
    assert!(
        log(&fixture)
            .iter()
            .any(|e| e.contains("reveal_key") && e.contains("chain=bitcoin"))
    );
    assert!(!log(&fixture).iter().any(|e| e.contains(&wallet.address)));
}

#[test]
fn a_solana_key_is_shown_as_its_base58_keypair() {
    let fixture = opened();
    let vectors: serde_json::Value =
        serde_json::from_str(include_str!("../../signer/solana/vectors.json")).expect("parse");
    let line = vectors["rfc8032"][3]["keypair"].as_str().expect("keypair");
    let (report, _) = fixture.call(|v| Ok(super::import_evm_lines_with(v, &[line])));
    let wallet = report.expect("runs").expect("imports").accepted.remove(0);
    let shown = reveal(&fixture, &wallet.id, PASSWORD).expect("shows");
    assert_eq!(shown.value, line);
    assert_eq!(shown.hide_after_ms, 30_000);
    assert!(
        log(&fixture)
            .iter()
            .any(|e| e.contains("reveal_key") && e.contains("chain=solana"))
    );
    assert!(!log(&fixture).iter().any(|e| e.contains(&wallet.address)));
}

#[test]
fn a_ton_key_is_shown_as_its_128_hex_secret_key() {
    let fixture = opened();
    let vectors: serde_json::Value =
        serde_json::from_str(include_str!("../../signer/ton/vectors.json")).expect("parse");
    let line = vectors["rfc8032"][3]["secretKey"]
        .as_str()
        .expect("secretKey");
    let upper = line.to_uppercase();
    let (report, _) = fixture.call(|v| Ok(super::import_evm_lines_with(v, &[upper.as_str()])));
    let wallet = report.expect("runs").expect("imports").accepted.remove(0);
    let shown = reveal(&fixture, &wallet.id, PASSWORD).expect("shows");
    assert_eq!(shown.value, line);
    assert_eq!(shown.hide_after_ms, 30_000);
    assert!(
        log(&fixture)
            .iter()
            .any(|e| e.contains("reveal_key") && e.contains("chain=ton"))
    );
    assert!(!log(&fixture).iter().any(|e| e.contains(&wallet.address)));
}

#[test]
fn a_cosmos_key_is_shown_as_its_64_hex_digits_without_the_prefix() {
    let fixture = opened();
    let vectors: serde_json::Value =
        serde_json::from_str(include_str!("../../signer/cosmos/vectors.json")).expect("parse");
    let key = vectors["accounts"][2]["key"].as_str().expect("key");
    let line = format!("cosmos:0x{}", key.to_uppercase());
    let (report, _) = fixture.call(|v| Ok(super::import_evm_lines_with(v, &[line.as_str()])));
    let wallet = report.expect("runs").expect("imports").accepted.remove(0);
    assert_eq!(wallet.address, vectors["accounts"][2]["address"]);
    let shown = reveal(&fixture, &wallet.id, PASSWORD).expect("shows");
    assert_eq!(shown.value, key);
    assert_eq!(shown.hide_after_ms, 30_000);
    assert!(
        log(&fixture)
            .iter()
            .any(|e| e.contains("reveal_key") && e.contains("chain=cosmos"))
    );
    assert!(!log(&fixture).iter().any(|e| e.contains(&wallet.address)));
}

#[test]
fn a_sui_key_is_shown_as_its_suiprivkey_line() {
    let fixture = opened();
    let vectors: serde_json::Value =
        serde_json::from_str(include_str!("../../signer/sui/vectors.json")).expect("parse");
    let vector = &vectors["rfc8032"][1];
    let line = vector["base64"].as_str().expect("base64");
    let (report, _) = fixture.call(|v| Ok(super::import_evm_lines_with(v, &[line])));
    let wallet = report.expect("runs").expect("imports").accepted.remove(0);
    assert_eq!(wallet.address, vector["address"]);
    let shown = reveal(&fixture, &wallet.id, PASSWORD).expect("shows");
    assert_eq!(shown.value, vector["suiprivkey"]);
    assert_eq!(shown.hide_after_ms, 30_000);
    assert!(
        log(&fixture)
            .iter()
            .any(|e| e.contains("reveal_key") && e.contains("chain=sui"))
    );
    assert!(!log(&fixture).iter().any(|e| e.contains(&wallet.address)));
}
