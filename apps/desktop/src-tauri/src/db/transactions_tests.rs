//! Transaction history (N02, ADR 0038): stored once per (hash, asset, direction), a pending entry settles on a later
//! fetch, read newest first by pages, and a settled hash is known.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, Fee, NewTransaction, NewWallet, Transactions, TxDirection, TxStatus, WalletOrigin,
    Wallets,
};

fn wallet(database: &Database) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: "0x1111111111111111111111111111111111111111".to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn entry(wallet_id: &str, hash: &str, ts: &str, status: TxStatus) -> NewTransaction {
    NewTransaction {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        hash: hash.to_owned(),
        direction: TxDirection::Out,
        asset: "ETH".to_owned(),
        amount_raw: "250000000000000000".to_owned(),
        decimals: 18,
        fee: Some(Fee {
            raw: "21000000000000".to_owned(),
            decimals: 18,
        }),
        status,
        ts: ts.to_owned(),
    }
}

#[test]
fn history_is_stored_and_read_newest_first_by_pages() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database);
    let written = history
        .write(&[
            entry(&id, "0xa1", "2026-11-01T00:00:00Z", TxStatus::Confirmed),
            entry(&id, "0xa3", "2026-11-03T00:00:00Z", TxStatus::Failed),
            entry(&id, "0xa2", "2026-11-02T00:00:00Z", TxStatus::Confirmed),
        ])
        .expect("writes");
    assert_eq!(written, 3);
    let first = history.for_wallet(&id, 2, 0).expect("reads");
    assert_eq!(
        first.iter().map(|t| t.hash.as_str()).collect::<Vec<_>>(),
        ["0xa3", "0xa2"]
    );
    assert_eq!(first[0].status, TxStatus::Failed);
    assert_eq!(first[0].direction, TxDirection::Out);
    assert_eq!(
        first[0].fee.as_ref().map(|f| f.raw.as_str()),
        Some("21000000000000")
    );
    assert_eq!(first[0].decimals, 18);
    let second = history.for_wallet(&id, 2, 2).expect("reads");
    assert_eq!(second.len(), 1);
    assert_eq!(second[0].hash, "0xa1");
}

#[test]
fn the_same_entry_twice_is_stored_once_and_a_pending_one_settles() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database);
    let mut pending = entry(&id, "0xb1", "2026-11-01T00:00:00Z", TxStatus::Pending);
    pending.fee = None;
    history.write(&[pending]).expect("writes");
    assert!(
        !history
            .is_settled(&id, "evm:1", "0xb1", "ETH")
            .expect("reads")
    );
    history
        .write(&[entry(
            &id,
            "0xb1",
            "2026-11-01T00:00:05Z",
            TxStatus::Confirmed,
        )])
        .expect("writes again");
    let read = history.for_wallet(&id, 10, 0).expect("reads");
    assert_eq!(read.len(), 1);
    assert_eq!(read[0].status, TxStatus::Confirmed);
    assert_eq!(read[0].ts, "2026-11-01T00:00:05Z");
    assert_eq!(
        read[0].fee.as_ref().map(|f| f.raw.as_str()),
        Some("21000000000000")
    );
    assert!(
        history
            .is_settled(&id, "evm:1", "0xb1", "ETH")
            .expect("reads")
    );
    assert!(
        !history
            .is_settled(&id, "evm:1", "0xb2", "ETH")
            .expect("reads")
    );
    assert!(
        !history
            .is_settled(&id, "evm:1", "0xb1", "USDC")
            .expect("reads"),
        "a token side of a known hash is not known yet"
    );
}

#[test]
fn an_incoming_and_an_outgoing_side_of_one_hash_are_two_entries() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database);
    let mut back = entry(&id, "0xc1", "2026-11-01T00:00:00Z", TxStatus::Confirmed);
    back.direction = TxDirection::In;
    back.asset = "USDC".to_owned();
    back.decimals = 6;
    back.fee = None;
    history
        .write(&[
            entry(&id, "0xc1", "2026-11-01T00:00:00Z", TxStatus::Confirmed),
            back,
        ])
        .expect("writes");
    let read = history.for_wallet(&id, 10, 0).expect("reads");
    assert_eq!(read.len(), 2);
    assert!(
        read.iter()
            .any(|t| t.direction == TxDirection::In && t.asset == "USDC")
    );
}

#[test]
fn a_refused_entry_leaves_the_whole_page_unwritten() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database);
    let mut broken = entry(&id, "0xd2", "2026-11-01T00:00:00Z", TxStatus::Confirmed);
    broken.amount_raw = "-1".to_owned();
    let page = [
        entry(&id, "0xd1", "2026-11-01T00:00:00Z", TxStatus::Confirmed),
        broken,
    ];
    assert!(history.write(&page).is_err());
    assert!(history.for_wallet(&id, 10, 0).expect("reads").is_empty());
}
