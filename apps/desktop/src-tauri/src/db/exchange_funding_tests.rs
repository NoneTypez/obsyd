//! The funding account of OKX and KuCoin (E10, ADR 0068): one read stores the trading and the funding account of
//! an exchange account apart; the balances of the account add both up by asset, while orders see trading only.

use super::exchange_balances_tests::{account, asset, price};
use super::test_support::memory_database;
use super::{ExchangeBalances, ExchangeWallet, SpotHoldings};

type Amounts = Vec<(String, (String, u32), (String, u32))>;

fn amounts(holdings: &super::AccountHoldings) -> Amounts {
    holdings
        .holdings
        .iter()
        .map(|h| (h.asset.clone(), h.free.clone(), h.locked.clone()))
        .collect()
}

fn amount(raw: &str, decimals: u32) -> (String, u32) {
    (raw.to_owned(), decimals)
}

#[test]
fn the_account_adds_up_trading_and_funding_by_asset() {
    let database = memory_database();
    let id = account(&database, "okx", "Main");
    let balances = ExchangeBalances::new(database.clone());
    let trading = [asset("ETH", "0.1", "0.05"), asset("USDT", "15", "0")];
    let funding = [asset("ETH", "0.5", "0"), asset("USDC", "20.25", "0.5")];
    let stored = balances.replace_wallets(
        &id,
        &[
            (ExchangeWallet::Trading, &trading[..]),
            (ExchangeWallet::Funding, &funding[..]),
        ],
        "2026-11-24T10:00:00Z",
    );
    assert_eq!(stored, Ok(4));
    let all = balances.of_account(&id).expect("reads");
    assert_eq!(
        amounts(&all),
        [
            ("ETH".into(), amount("6", 1), amount("5", 2)),
            ("USDC".into(), amount("2025", 2), amount("5", 1)),
            ("USDT".into(), amount("15", 0), amount("0", 0)),
        ]
    );
    assert_eq!(all.read_at.as_deref(), Some("2026-11-24T10:00:00Z"));
    let traded = balances.trading_of(&id).expect("reads");
    assert_eq!(
        amounts(&traded),
        [
            ("ETH".into(), amount("1", 1), amount("5", 2)),
            ("USDT".into(), amount("15", 0), amount("0", 0)),
        ]
    );
}

#[test]
fn the_value_of_an_asset_counts_both_accounts() {
    let database = memory_database();
    let id = account(&database, "kucoin", "Main");
    let balances = ExchangeBalances::new(database.clone());
    let trading = [asset("ETH", "1", "0")];
    let funding = [asset("ETH", "0.5", "0")];
    balances
        .replace_wallets(
            &id,
            &[
                (ExchangeWallet::Trading, &trading[..]),
                (ExchangeWallet::Funding, &funding[..]),
            ],
            "2026-11-24T10:00:00Z",
        )
        .expect("stores");
    price(&database, "ETH", "300000", 2);
    assert_eq!(balances.revalue(&["ETH".to_owned()]), Ok(2));
    let eth = balances.of_account(&id).expect("reads").holdings.remove(0);
    let usd = eth.usd.expect("valued");
    assert_eq!((usd.raw.as_str(), usd.decimals), ("4500", 0));
    let rate = eth.price.expect("priced");
    assert_eq!((rate.raw.as_str(), rate.decimals), ("300000", 2));
}

#[test]
fn a_read_of_trading_alone_replaces_the_whole_account() {
    let database = memory_database();
    let id = account(&database, "okx", "Main");
    let balances = ExchangeBalances::new(database.clone());
    let funding = [asset("ETH", "0.5", "0")];
    balances
        .replace_wallets(
            &id,
            &[(ExchangeWallet::Funding, &funding[..])],
            "2026-11-24T10:00:00Z",
        )
        .expect("stores");
    balances
        .replace(&id, &[asset("BTC", "1", "0")], "2026-11-24T10:05:00Z")
        .expect("stores");
    let all = balances.of_account(&id).expect("reads");
    assert_eq!(
        amounts(&all),
        [("BTC".into(), amount("1", 0), amount("0", 0))]
    );
}

#[test]
fn orders_see_the_trading_account_only() {
    let database = memory_database();
    let id = account(&database, "okx", "Main");
    let balances = ExchangeBalances::new(database.clone());
    let trading = [asset("ETH", "0.1", "0")];
    let funding = [asset("ETH", "0.5", "0"), asset("ARB", "100", "0")];
    balances
        .replace_wallets(
            &id,
            &[
                (ExchangeWallet::Trading, &trading[..]),
                (ExchangeWallet::Funding, &funding[..]),
            ],
            "2026-11-24T10:00:00Z",
        )
        .expect("stores");
    let spot = SpotHoldings::new(database.clone())
        .of_exchange("okx", "USDT")
        .expect("reads");
    let seen: Vec<(String, Vec<(String, u32)>)> = spot
        .iter()
        .map(|a| {
            (
                a.asset.clone(),
                a.lots.iter().map(|l| l.free.clone()).collect(),
            )
        })
        .collect();
    assert_eq!(seen, [("ETH".to_owned(), vec![amount("1", 1)])]);
}
