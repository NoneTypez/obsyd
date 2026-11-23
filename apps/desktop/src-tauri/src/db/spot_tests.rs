//! The spot assets of an exchange (E07, ADR 0064): every asset but the quote one, summed over the accounts that
//! hold it, the main account first, with the stored price and value.

use super::exchange_balances_tests::{account, asset, price};
use super::test_support::memory_database;
use super::{ExchangeBalances, ExchangeKind, Exchanges, NewExchangeAccount, SpotHoldings};

/// A main and a sub-account on Binance and one on OKX; returns the database and the two Binance accounts.
fn accounts() -> (super::Database, String, String, String) {
    let database = memory_database();
    let main = account(&database, "binance", "Main");
    let sub = Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: "binance".to_owned(),
            kind: ExchangeKind::Sub,
            parent_id: Some(main.clone()),
            label: "Farm 014 deposit".to_owned(),
            external_id: Some("482115".to_owned()),
            secret_id: Some(super::test_support::add_secret(&database)),
            permissions: String::new(),
        })
        .expect("adds a sub-account");
    let other = account(&database, "okx", "Main");
    (database, main, sub, other)
}

#[test]
fn assets_are_summed_over_accounts_without_the_quote_asset() {
    let (database, main, sub, other) = accounts();
    let balances = ExchangeBalances::new(database.clone());
    let at = "2026-11-23T10:00:00Z";
    balances
        .replace(
            &sub,
            &[asset("ARB", "500", "0"), asset("USDT", "10", "0")],
            at,
        )
        .expect("writes");
    balances
        .replace(
            &main,
            &[asset("ARB", "1000.5", "20"), asset("OP", "3", "0")],
            at,
        )
        .expect("writes");
    balances
        .replace(&other, &[asset("ARB", "7", "0")], at)
        .expect("writes");
    price(&database, "ARB", "82", 2);
    balances.revalue(&["ARB".to_owned()]).expect("values");

    let spot = SpotHoldings::new(database)
        .of_exchange("binance", "USDT")
        .expect("reads");
    let names: Vec<&str> = spot.iter().map(|a| a.asset.as_str()).collect();
    assert_eq!(names, ["ARB", "OP"]);
    let arb = &spot[0];
    let lots: Vec<(&str, &str)> = arb
        .lots
        .iter()
        .map(|l| (l.account_id.as_str(), l.free.0.as_str()))
        .collect();
    assert_eq!(
        lots,
        [(main.as_str(), "10005"), (sub.as_str(), "500")],
        "the main account first"
    );
    assert_eq!(arb.price.as_ref().map(|p| p.raw.as_str()), Some("82"));
    // (1000.5 + 20 + 500) × 0.82 = 1246.81
    let usd = arb.usd.as_ref().expect("valued");
    assert_eq!((usd.raw.as_str(), usd.decimals), ("124681", 2));
    assert_eq!(spot[1].price, None);
    assert_eq!(spot[1].usd, None);
}
