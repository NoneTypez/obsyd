//! Wallet generation and key import behind the commands (N01, ADR 0036), on a real database in a scratch folder.
//! Import lines are the public vectors of ethereum/tests; no key here belongs to anybody.

use serde_json::Value;

use super::flow::{generate_with, import_evm_lines_with};
use super::{ChainKey, GenerateWallets, LineRefusal, RefusedLine, WalletError};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{ActivityLog, WalletOrigin, Wallets};
use crate::signer::evm::EvmAddress;
use crate::vault::{SecretId, SecretStore};

fn vector_keys() -> Vec<(String, String)> {
    let vectors: Value =
        serde_json::from_str(include_str!("../../signer/evm/vectors.json")).expect("parse");
    vectors["keyaddr"]
        .as_array()
        .expect("pairs")
        .iter()
        .map(|p| {
            (
                p["key"].as_str().expect("key").to_owned(),
                p["addr"].as_str().expect("addr").to_owned(),
            )
        })
        .collect()
}

fn generate(fixture: &Fixture, count: u32) -> Result<Vec<super::CreatedWallet>, WalletError> {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count,
    };
    fixture
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("runs")
}

fn next_secret_id(fixture: &Fixture) -> SecretId {
    fixture
        .call(|v| v.store_mut().allocate_id())
        .0
        .expect("reads")
}

#[test]
fn generated_wallets_go_to_the_pool_with_eip55_addresses_of_their_stored_keys() {
    let fixture = opened();
    let created = generate(&fixture, 3).expect("generates");
    assert_eq!(created.len(), 3);
    let (stored, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let stored = stored.expect("runs").expect("lists");
    for (made, row) in created.iter().zip(&stored) {
        assert_eq!(
            (made.id.as_str(), made.chain_key),
            (row.id.as_str(), ChainKey::Evm)
        );
        assert_eq!(
            (row.chain_key.as_str(), row.profile_id.as_deref()),
            ("evm", None)
        );
        assert_eq!(row.origin, WalletOrigin::Generated);
        assert_eq!(
            EvmAddress::parse(&made.address).expect("valid").to_string(),
            made.address
        );
        let public = fixture
            .call(|v| v.evm_public_key(row.secret_id))
            .0
            .expect("reads");
        assert_eq!(
            EvmAddress::from_public_key(&public).to_string(),
            row.address
        );
    }
    assert_ne!(created[0].address, created[1].address);
}

#[test]
fn a_count_outside_one_to_a_thousand_is_refused_and_stores_nothing() {
    let fixture = opened();
    let before = next_secret_id(&fixture);
    assert_eq!(generate(&fixture, 0), Err(WalletError::CountOutOfRange));
    assert_eq!(generate(&fixture, 1001), Err(WalletError::CountOutOfRange));
    assert_eq!(next_secret_id(&fixture), before);
}

#[test]
fn a_locked_vault_generates_nothing() {
    let fixture = opened();
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(generate(&fixture, 1), Err(WalletError::Locked));
}

#[test]
fn generation_is_audited_with_the_network_and_the_count_only() {
    let fixture = opened();
    let created = generate(&fixture, 2).expect("generates");
    let (log, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(5)));
    let entry = log.expect("runs").expect("reads").remove(0);
    assert_eq!(
        (entry.category.as_str(), entry.action.as_str()),
        ("wallets", "generate")
    );
    assert_eq!(entry.details, "chain=evm; count=2");
    assert!(!entry.details.contains(&created[0].address));
}

/// Two vector keys, a blank line, garbage, zero and the first key again; returns the fixture and the report.
fn import_sample() -> (Fixture, super::ImportReport) {
    let fixture = opened();
    let keys = vector_keys();
    let lines = [
        format!("0x{}", keys[0].0),
        String::new(),
        "not a key".to_owned(),
        format!("{:064x}", 0),
        format!("  {} ", keys[1].0),
        keys[0].0.clone(),
    ];
    let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
    let report = fixture
        .call(|v| Ok(import_evm_lines_with(v, &lines)))
        .0
        .expect("runs")
        .expect("imports");
    (fixture, report)
}

fn refused(line: u32, reason: LineRefusal) -> RefusedLine {
    RefusedLine { line, reason }
}

#[test]
fn an_import_accepts_keys_reports_bad_lines_by_number_and_leaves_no_stray_secret() {
    let (fixture, report) = import_sample();
    let keys = vector_keys();
    let accepted: Vec<String> = report
        .accepted
        .iter()
        .map(|w| w.address.to_lowercase())
        .collect();
    assert_eq!(
        accepted,
        [format!("0x{}", keys[0].1), format!("0x{}", keys[1].1)]
    );
    assert_eq!(
        report.refused,
        [
            refused(3, LineRefusal::Format),
            refused(4, LineRefusal::OutOfRange),
            refused(6, LineRefusal::Duplicate),
        ]
    );
    assert_eq!(next_secret_id(&fixture), SecretId(3));
}

#[test]
fn an_import_is_audited_with_counts_and_stores_imported_wallets() {
    let (fixture, _) = import_sample();
    let (log, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(1)));
    let entry = log.expect("runs").expect("reads").remove(0);
    assert_eq!(
        (entry.action.as_str(), entry.details.as_str()),
        (
            "import",
            "count=2; evm=2; bitcoin=0; solana=0; cosmos=0; ton=0; sui=0; refused=3"
        )
    );
    let (rows, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let rows = rows.expect("runs").expect("lists");
    assert_eq!(rows.len(), 2);
    assert!(rows.iter().all(|w| w.origin == WalletOrigin::Imported));
}

#[test]
fn a_locked_vault_imports_nothing() {
    let fixture = opened();
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    let line = format!("{:064x}", 1);
    let result = fixture
        .call(|v| Ok(import_evm_lines_with(v, &[line.as_str()])))
        .0
        .expect("runs");
    assert_eq!(result.err(), Some(WalletError::Locked));
}

#[test]
fn a_thousand_wallets_are_made_at_once_and_all_differ() {
    let fixture = opened();
    let created = generate(&fixture, super::flow::MAX_COUNT).expect("generates");
    let mut addresses: Vec<&str> = created.iter().map(|w| w.address.as_str()).collect();
    addresses.sort_unstable();
    addresses.dedup();
    assert_eq!(addresses.len(), 1000);
}
