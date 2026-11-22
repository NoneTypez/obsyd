//! Exchange balances (E04, ADR 0062): a read replaces the account's assets with its time, a failure keeps the last
//! data and marks the account, assets are valued exactly with the stored price of their symbol.

use super::test_support::{add_secret, count_rows, memory_database};
use super::{
    Database, ExchangeAccountsView, ExchangeAsset, ExchangeBalances, ExchangeKind,
    ExchangeOverview, Exchanges, NewExchangeAccount, PriceUpdate, Prices, Usd,
};

pub(super) fn account(database: &Database, exchange: &str, label: &str) -> String {
    Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: exchange.to_owned(),
            kind: ExchangeKind::Main,
            parent_id: None,
            label: label.to_owned(),
            external_id: None,
            secret_id: Some(add_secret(database)),
            permissions: String::new(),
        })
        .expect("adds an account")
}

pub(super) fn asset(symbol: &str, free: &str, locked: &str) -> ExchangeAsset {
    ExchangeAsset::parse(symbol, free, locked).expect("a plain amount")
}

pub(super) fn price(database: &Database, symbol: &str, raw: &str, decimals: u32) {
    Prices::new(database.clone())
        .write(
            &[PriceUpdate {
                asset: symbol.to_owned(),
                usd_raw: raw.to_owned(),
                usd_decimals: decimals,
                change_24h_bp: None,
            }],
            "2026-11-22T10:00:00Z",
        )
        .expect("writes a price");
}

fn assets(balances: &ExchangeBalances, id: &str) -> Vec<(String, String, u32, String, u32)> {
    balances
        .of_account(id)
        .expect("reads")
        .holdings
        .into_iter()
        .map(|h| {
            let (free, locked) = (h.free, h.locked);
            (h.asset, free.0, free.1, locked.0, locked.1)
        })
        .collect()
}

#[test]
fn an_amount_is_parsed_exactly_and_the_symbol_in_capitals() {
    let parsed = ExchangeAsset::parse(" btc ", "0.12345678", "0.00100000").expect("parses");
    assert_eq!(parsed.asset, "BTC");
    assert_eq!(parsed.free, ("12345678".to_owned(), 8));
    assert_eq!(parsed.locked, ("1".to_owned(), 3));
    assert!(ExchangeAsset::parse("ETH", "-1", "0").is_none());
    assert!(ExchangeAsset::parse("ETH", "1", "abc").is_none());
    assert!(ExchangeAsset::parse("", "1", "0").is_none());
}

#[test]
fn a_read_replaces_the_assets_of_the_account_and_skips_zeros() {
    let database = memory_database();
    let id = account(&database, "binance", "Main account");
    let balances = ExchangeBalances::new(database.clone());
    let first = [
        asset("BTC", "0.5", "0"),
        asset("ETH", "0", "0"),
        asset("USDT", "1500.123456789012345678", "0"),
    ];
    assert_eq!(balances.replace(&id, &first, "2026-11-22T10:00:00Z"), Ok(2));
    assert_eq!(
        assets(&balances, &id),
        [
            ("BTC".to_owned(), "5".to_owned(), 1, "0".to_owned(), 0),
            (
                "USDT".to_owned(),
                "1500123456789012345678".to_owned(),
                18,
                "0".to_owned(),
                0
            ),
        ]
    );
    // The next read no longer has USDT: it goes.
    let second = [asset("BTC", "0.25", "0.25")];
    assert_eq!(
        balances.replace(&id, &second, "2026-11-22T10:05:00Z"),
        Ok(1)
    );
    let read = balances.of_account(&id).expect("reads");
    assert_eq!(read.holdings.len(), 1);
    assert_eq!(read.read_at.as_deref(), Some("2026-11-22T10:05:00Z"));
    assert!(!read.down);
}

#[test]
fn a_failed_read_keeps_the_last_data_and_marks_the_account_down_until_a_read() {
    let database = memory_database();
    let id = account(&database, "bybit", "Main account");
    let balances = ExchangeBalances::new(database.clone());
    balances
        .replace(&id, &[asset("ETH", "1", "0")], "2026-11-22T10:00:00Z")
        .expect("writes");
    balances
        .mark_failed(&id, "2026-11-22T10:05:00Z")
        .expect("marks");
    let read = balances.of_account(&id).expect("reads");
    assert_eq!(read.holdings.len(), 1);
    assert_eq!(read.read_at.as_deref(), Some("2026-11-22T10:00:00Z"));
    assert!(read.down);
    balances
        .replace(&id, &[asset("ETH", "2", "0")], "2026-11-22T10:10:00Z")
        .expect("writes");
    assert!(!balances.of_account(&id).expect("reads").down);
}

#[test]
fn assets_are_valued_exactly_and_an_unpriced_one_has_no_value() {
    let database = memory_database();
    let id = account(&database, "okx", "Main account");
    let balances = ExchangeBalances::new(database.clone());
    balances
        .replace(
            &id,
            &[
                asset("ETH", "3.2", "0.5"),
                asset("PEPE", "1000", "0"),
                asset("USDT", "10", "0"),
            ],
            "2026-11-22T10:00:00Z",
        )
        .expect("writes");
    price(&database, "ETH", "341280", 2);
    price(&database, "PEPE", "1", 5);
    price(&database, "USDT", "1", 0);
    // PEPE has a stored price but is not a priced exchange symbol.
    let priced = ["ETH".to_owned(), "USDT".to_owned()];
    assert_eq!(balances.revalue(&priced), Ok(2));
    let read = balances.of_account(&id).expect("reads");
    let value = |symbol: &str| {
        read.holdings
            .iter()
            .find(|h| h.asset == symbol)
            .and_then(|h| h.usd.clone())
    };
    assert_eq!(
        value("ETH"),
        Some(Usd {
            raw: "1262736".to_owned(),
            decimals: 2
        })
    );
    assert_eq!(value("PEPE"), None);
    assert_eq!(
        read.holdings
            .iter()
            .find(|h| h.asset == "ETH")
            .and_then(|h| h.price.clone()),
        Some(Usd {
            raw: "341280".to_owned(),
            decimals: 2
        })
    );
}

#[test]
fn removing_an_account_removes_its_balances_and_its_read() {
    let database = memory_database();
    let id = account(&database, "gate", "Main account");
    let balances = ExchangeBalances::new(database.clone());
    balances
        .replace(&id, &[asset("BTC", "1", "0")], "2026-11-22T10:00:00Z")
        .expect("writes");
    Exchanges::new(database.clone())
        .delete_account(&id)
        .expect("removes");
    assert_eq!(count_rows(&database, "exchange_balances"), 0);
    assert_eq!(count_rows(&database, "exchange_reads"), 0);
}

#[test]
fn the_exchange_and_its_accounts_add_up_their_values_with_the_oldest_read_and_a_failure() {
    let database = memory_database();
    let main = account(&database, "binance", "Main account");
    let other = account(&database, "binance", "Second main");
    account(&database, "okx", "Main account");
    let balances = ExchangeBalances::new(database.clone());
    balances
        .replace(&main, &[asset("ETH", "1", "0.5")], "2026-11-22T10:05:00Z")
        .expect("writes");
    balances
        .replace(
            &other,
            &[asset("USDT", "0.25", "0")],
            "2026-11-22T10:00:00Z",
        )
        .expect("writes");
    balances
        .mark_failed(&other, "2026-11-22T10:06:00Z")
        .expect("marks");
    price(&database, "ETH", "2000", 0);
    price(&database, "USDT", "1", 0);
    let priced = ["ETH".to_owned(), "USDT".to_owned()];
    balances.revalue(&priced).expect("values");

    let overview = ExchangeOverview::new(database.clone())
        .read()
        .expect("reads");
    let binance = &overview.exchanges[0];
    assert_eq!(
        binance.usd,
        Some(Usd {
            raw: "300025".to_owned(),
            decimals: 2
        })
    );
    assert_eq!(binance.updated_at.as_deref(), Some("2026-11-22T10:00:00Z"));
    assert!(binance.down);
    let okx_row = &overview.exchanges[1];
    assert_eq!((okx_row.usd.clone(), okx_row.down), (None, false));
    assert_eq!(okx_row.updated_at, None);

    let rows = ExchangeAccountsView::new(database)
        .read("binance")
        .expect("reads");
    let usd: Vec<Option<String>> = rows
        .iter()
        .map(|r| r.usd.as_ref().map(|u| format!("{}/{}", u.raw, u.decimals)))
        .collect();
    assert_eq!(usd, [Some("3000/0".to_owned()), Some("25/2".to_owned())]);
}
