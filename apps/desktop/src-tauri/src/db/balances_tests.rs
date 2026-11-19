//! Balances (N02, ADR 0038): a fetch writes amounts with the time it was made, a new zero token is not stored, a
//! held token falls to zero, the time of the last data is read per network.

use super::test_support::{add_secret, memory_database};
use super::{BalanceUpdate, Balances, Database, NewWallet, WalletOrigin, Wallets};

fn wallet(database: &Database, address: &str) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn update(wallet_id: &str, asset: &str, amount: &str, keep_zero: bool) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        asset: asset.to_owned(),
        amount_raw: amount.to_owned(),
        decimals: if asset == "ETH" { 18 } else { 6 },
        keep_zero,
    }
}

fn amounts(balances: &Balances, wallet_id: &str) -> Vec<(String, String, String)> {
    balances
        .for_wallet(wallet_id)
        .expect("reads")
        .into_iter()
        .map(|b| (b.asset, b.amount_raw, b.fetched_at))
        .collect()
}

#[test]
fn a_fetch_is_stored_with_its_time_and_read_back() {
    let database = memory_database();
    let id = wallet(&database, "0x1111111111111111111111111111111111111111");
    let balances = Balances::new(database);
    let written = balances
        .write(
            &[
                update(&id, "ETH", "1500", true),
                update(&id, "USDC", "25", false),
            ],
            "2026-11-19T10:00:00Z",
        )
        .expect("writes");
    assert_eq!(written, 2);
    let read = balances.for_wallet(&id).expect("reads");
    assert_eq!(read[0].chain_key, "evm:1");
    assert_eq!(read[0].decimals, 18);
    assert_eq!(read[1].decimals, 6);
    assert_eq!(
        amounts(&balances, &id),
        [
            ("ETH".into(), "1500".into(), "2026-11-19T10:00:00Z".into()),
            ("USDC".into(), "25".into(), "2026-11-19T10:00:00Z".into()),
        ]
    );
}

#[test]
fn a_later_fetch_replaces_the_amount_and_the_time() {
    let database = memory_database();
    let id = wallet(&database, "0x1111111111111111111111111111111111111111");
    let balances = Balances::new(database);
    balances
        .write(&[update(&id, "ETH", "1500", true)], "2026-11-19T10:00:00Z")
        .expect("writes");
    balances
        .write(&[update(&id, "ETH", "7", true)], "2026-11-19T11:00:00Z")
        .expect("writes again");
    assert_eq!(
        amounts(&balances, &id),
        [("ETH".into(), "7".into(), "2026-11-19T11:00:00Z".into())]
    );
}

#[test]
fn a_zero_token_is_not_added_but_a_held_one_falls_to_zero() {
    let database = memory_database();
    let id = wallet(&database, "0x1111111111111111111111111111111111111111");
    let balances = Balances::new(database);
    let written = balances
        .write(
            &[
                update(&id, "ETH", "0", true),
                update(&id, "USDC", "0", false),
                update(&id, "DAI", "5", false),
            ],
            "2026-11-19T10:00:00Z",
        )
        .expect("writes");
    assert_eq!(written, 2, "the native zero and the held token");
    balances
        .write(&[update(&id, "DAI", "0", false)], "2026-11-19T11:00:00Z")
        .expect("writes");
    assert_eq!(
        amounts(&balances, &id),
        [
            ("DAI".into(), "0".into(), "2026-11-19T11:00:00Z".into()),
            ("ETH".into(), "0".into(), "2026-11-19T10:00:00Z".into()),
        ]
    );
}

#[test]
fn a_refused_row_leaves_the_whole_fetch_unwritten() {
    let database = memory_database();
    let id = wallet(&database, "0x1111111111111111111111111111111111111111");
    let balances = Balances::new(database);
    balances
        .write(&[update(&id, "ETH", "1500", true)], "2026-11-19T10:00:00Z")
        .expect("writes");
    let broken = [
        update(&id, "ETH", "9", true),
        update(&id, "USDC", "1.5", false),
    ];
    assert!(balances.write(&broken, "2026-11-19T11:00:00Z").is_err());
    assert_eq!(
        amounts(&balances, &id),
        [("ETH".into(), "1500".into(), "2026-11-19T10:00:00Z".into())]
    );
}

#[test]
fn the_time_of_the_last_data_is_the_latest_fetch_of_the_network() {
    let database = memory_database();
    let first = wallet(&database, "0x1111111111111111111111111111111111111111");
    let second = wallet(&database, "0x2222222222222222222222222222222222222222");
    let balances = Balances::new(database);
    assert_eq!(balances.latest_fetched_at("evm:1"), Ok(None));
    balances
        .write(&[update(&first, "ETH", "1", true)], "2026-11-19T10:00:00Z")
        .expect("writes");
    balances
        .write(&[update(&second, "ETH", "1", true)], "2026-11-19T12:00:00Z")
        .expect("writes");
    assert_eq!(
        balances.latest_fetched_at("evm:1"),
        Ok(Some("2026-11-19T12:00:00Z".to_owned()))
    );
    assert_eq!(balances.latest_fetched_at("evm:8453"), Ok(None));
}
