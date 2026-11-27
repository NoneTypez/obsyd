//! Criterion 1 of RN01a: no run without limits (ADR 0006 p. 5). A permit is all or nothing: a refused one writes
//! no run and holds no key.

use super::testing::{Bench, allowed};
use super::*;
use crate::db::{AllowKind, RunStatus, Runs};
use crate::limits::{LimitError, LimitInput, LimitKind};

fn count_runs(bench: &Bench) -> i64 {
    crate::db::test_support::count_rows(&bench.database, "runs")
}

fn refused(bench: &mut Bench, permit: &Permit) -> RunError {
    let now = bench.now();
    let error = bench
        .book
        .approve(&mut bench.vault, &bench.database, permit, now)
        .expect_err("refused");
    assert_eq!(count_runs(bench), 0, "a refused permit writes nothing");
    assert_eq!(bench.book.active_count(), 0, "and holds no key");
    error
}

#[test]
fn a_run_without_any_one_limit_cannot_be_allowed() {
    let mut bench = Bench::new();
    let cases = [
        (
            LimitInput {
                max_usd: None,
                ..LimitInput::defaults()
            },
            LimitKind::Spend,
        ),
        (
            LimitInput {
                max_actions: None,
                ..LimitInput::defaults()
            },
            LimitKind::Actions,
        ),
        (
            LimitInput {
                hours: None,
                ..LimitInput::defaults()
            },
            LimitKind::Time,
        ),
    ];
    for (limits, kind) in cases {
        let permit = Permit {
            plugin: None,
            limits,
            ..bench.permit(&["native-ethereum"])
        };
        assert_eq!(
            refused(&mut bench, &permit),
            RunError::Limit(LimitError::Missing(kind))
        );
    }
}

#[test]
fn a_spend_limit_above_the_ceiling_cannot_be_allowed() {
    let mut bench = Bench::new();
    let limits = LimitInput {
        max_usd: Some("5000.01".to_owned()),
        ..LimitInput::defaults()
    };
    let permit = Permit {
        plugin: None,
        limits,
        ..bench.permit(&["native-ethereum"])
    };
    assert_eq!(
        refused(&mut bench, &permit),
        RunError::Limit(LimitError::AboveCeiling)
    );
}

#[test]
fn a_locked_vault_allows_no_new_run() {
    let mut bench = Bench::new();
    let permit = bench.permit(&["native-ethereum"]);
    bench.vault.lock();
    let now = bench.now();
    let error = bench
        .book
        .approve(&mut bench.vault, &bench.database, &permit, now)
        .expect_err("refused");
    assert_eq!(error, RunError::Locked);
    assert_eq!(bench.book.active_count(), 0);
}

#[test]
fn a_permit_needs_known_wallets_and_readable_addresses() {
    let mut bench = Bench::new();
    let none = Permit {
        plugin: None,
        wallet_ids: Vec::new(),
        ..bench.permit(&[])
    };
    assert_eq!(refused(&mut bench, &none), RunError::NoWallets);
    let mut unknown = bench.permit(&["native-ethereum"]);
    unknown.wallet_ids.push(crate::db::new_id());
    assert_eq!(refused(&mut bench, &unknown), RunError::UnknownWallet);
    let mut bad = bench.permit(&["native-ethereum"]);
    bad.allow
        .push(allowed(AllowKind::Recipient, "evm:1", "0x12"));
    assert_eq!(refused(&mut bench, &bad), RunError::BadAddress);
    let mut network = bench.permit(&["native-ethereum"]);
    network.allow.push(allowed(
        AllowKind::Recipient,
        "solana",
        "0x1111111111111111111111111111111111111111",
    ));
    assert_eq!(refused(&mut bench, &network), RunError::BadAddress);
}

#[test]
fn an_allowed_run_is_running_with_its_limits_wallets_and_canonical_allow_list() {
    let mut bench = Bench::new();
    let mut permit = bench.permit(&["native-ethereum", "token-transfer-arbitrum"]);
    permit.allow = vec![allowed(
        AllowKind::Recipient,
        "evm:1",
        "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
    )];
    let id = bench.approve(&permit);
    let runs = Runs::new(bench.database.clone());
    let record = runs.get(&id).expect("reads");
    assert_eq!(record.status, RunStatus::Running);
    assert_eq!(record.max_usd, ("800".to_owned(), 0));
    assert_eq!(record.max_actions, 150);
    assert_eq!(runs.wallets_of(&id).expect("reads"), permit.wallet_ids);
    let stored = runs.allow_list(&id).expect("reads");
    let canonical =
        crate::signer::evm::EvmAddress::parse("0xabcdefabcdefabcdefabcdefabcdefabcdefabcd")
            .expect("an address")
            .to_string();
    assert_eq!(stored[0].address, canonical);
    assert_ne!(
        canonical, "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
        "stored in EIP-55"
    );
    assert!(bench.book.is_active(&id));
    assert_eq!(bench.book.active_count(), 1);
}
