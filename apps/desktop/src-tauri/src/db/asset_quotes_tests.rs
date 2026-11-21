//! The quotes of the dashboard (D03, ADR 0049): the assets held in wallets by their value across every wallet and
//! network, at most the limit, each with its cached price, 24-hour change and fetch time; no price, no quote.

use super::test_support::{add_secret, memory_database};
use super::{
    AssetQuote, BalanceUpdate, Balances, Database, NewWallet, Portfolio, PortfolioHistory,
    PriceUpdate, Prices, Usd, WalletOrigin, Wallets,
};

const T1: &str = "2026-11-21T10:00:00Z";
const T2: &str = "2026-11-21T11:00:00Z";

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

fn held(wallet_id: &str, chain: &str, asset: &str, raw: &str) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: chain.to_owned(),
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals: 0,
        keep_zero: true,
    }
}

fn price(asset: &str, raw: &str, change: Option<i64>) -> PriceUpdate {
    PriceUpdate {
        asset: asset.to_owned(),
        usd_raw: raw.to_owned(),
        usd_decimals: 2,
        change_24h_bp: change,
    }
}

fn usd(raw: &str, decimals: u32) -> Usd {
    Usd {
        raw: raw.to_owned(),
        decimals,
    }
}

/// Two wallets: ETH on Ethereum and Arbitrum (one price), USDC on Ethereum, ARB without a price.
fn holdings(database: &Database) {
    let one = wallet(database, "0x00000000000000000000000000000000000000a1");
    let two = wallet(database, "0x00000000000000000000000000000000000000a2");
    let rows = [
        held(&one, "evm:1", "ETH", "1"),
        held(&two, "evm:42161", "ETH", "2"),
        held(&one, "evm:1", "USDC", "5000"),
        held(&two, "evm:42161", "ARB", "900"),
    ];
    Balances::new(database.clone())
        .write(&rows, T1)
        .expect("writes balances");
    let prices = Prices::new(database.clone());
    prices
        .write(&[price("ETH", "341280", Some(120))], T1)
        .expect("prices");
    prices
        .write(&[price("USDC", "100", None)], T2)
        .expect("prices");
    let pairs: Vec<(String, String)> = [("evm:1", "ETH"), ("evm:42161", "ETH"), ("evm:1", "USDC")]
        .iter()
        .map(|(c, a)| ((*c).to_owned(), (*a).to_owned()))
        .collect();
    Portfolio::new(database.clone())
        .revalue(&pairs)
        .expect("values");
}

#[test]
fn no_valued_asset_gives_no_quote() {
    let database = memory_database();
    let one = wallet(&database, "0x00000000000000000000000000000000000000a1");
    Balances::new(database.clone())
        .write(&[held(&one, "evm:1", "ETH", "1")], T1)
        .expect("writes");
    let quotes = PortfolioHistory::new(database).quote_assets(8);
    assert_eq!(
        quotes,
        Ok(vec![]),
        "a balance without a price is not quoted"
    );
}

#[test]
fn assets_come_by_their_value_in_wallets_with_the_cached_price() {
    let database = memory_database();
    holdings(&database);
    let quotes = PortfolioHistory::new(database)
        .quote_assets(8)
        .expect("reads");
    assert_eq!(
        quotes,
        vec![
            AssetQuote {
                asset: "ETH".to_owned(),
                value: usd("102384", 1),
                price: usd("341280", 2),
                change_24h_bp: Some(120),
                fetched_at: T1.to_owned(),
            },
            AssetQuote {
                asset: "USDC".to_owned(),
                value: usd("5000", 0),
                price: usd("100", 2),
                change_24h_bp: None,
                fetched_at: T2.to_owned(),
            },
        ]
    );
}

#[test]
fn the_limit_keeps_the_most_valuable_and_ties_go_by_name() {
    let database = memory_database();
    let one = wallet(&database, "0x00000000000000000000000000000000000000a1");
    let assets = ["DDD", "AAA", "CCC", "BBB", "EEE"];
    let rows: Vec<BalanceUpdate> = assets
        .iter()
        .zip(["1", "7", "7", "9", "2"])
        .map(|(asset, raw)| held(&one, "evm:1", asset, raw))
        .collect();
    Balances::new(database.clone())
        .write(&rows, T1)
        .expect("writes");
    let prices: Vec<PriceUpdate> = assets.iter().map(|a| price(a, "100", None)).collect();
    Prices::new(database.clone())
        .write(&prices, T1)
        .expect("prices");
    let pairs: Vec<(String, String)> = assets
        .iter()
        .map(|a| ("evm:1".to_owned(), (*a).to_owned()))
        .collect();
    Portfolio::new(database.clone())
        .revalue(&pairs)
        .expect("values");
    let order: Vec<String> = PortfolioHistory::new(database)
        .quote_assets(3)
        .expect("reads")
        .into_iter()
        .map(|quote| quote.asset)
        .collect();
    assert_eq!(order, ["BBB", "AAA", "CCC"]);
}
