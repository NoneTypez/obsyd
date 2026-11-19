//! Prices and the value of the portfolio (D01, ADR 0039): Σ amount × price exactly, by wallet, profile, network
//! and in total; a network or asset without a price is not valued; the last prices stay when a fetch fails; a
//! snapshot is written only when something is valued.

use super::test_support::{add_secret, memory_database};
use super::{
    BalanceUpdate, Balances, Database, NewProfile, NewWallet, Portfolio, PriceUpdate, Prices,
    Profiles, Usd, WalletOrigin, Wallets,
};

const T1: &str = "2026-11-19T10:00:00Z";
const T2: &str = "2026-11-19T11:00:00Z";
const UNLISTED: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn wallet(database: &Database, address: &str, profile_id: Option<String>) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id,
            chain_key: "evm".to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn held(wallet_id: &str, chain: &str, asset: &str, raw: &str, decimals: u32) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: chain.to_owned(),
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals,
        keep_zero: true,
    }
}

fn usd(raw: &str, decimals: u32) -> Usd {
    Usd {
        raw: raw.to_owned(),
        decimals,
    }
}

fn price(asset: &str, raw: &str, decimals: u32, change: Option<i64>) -> PriceUpdate {
    PriceUpdate {
        asset: asset.to_owned(),
        usd_raw: raw.to_owned(),
        usd_decimals: decimals,
        change_24h_bp: change,
    }
}

fn priced() -> Vec<(String, String)> {
    ["ETH", "USDC"]
        .iter()
        .map(|asset| ("evm:1".to_owned(), (*asset).to_owned()))
        .collect()
}

/// Wallet A (in profile P): 1.5 ETH, 2.5 USDC, an unlisted token and 3 ETH of an own network; wallet B (no
/// profile): 0.25 ETH. Returns the database, the ids of A, B and P.
fn fixture() -> (Database, String, String, String) {
    let database = memory_database();
    let profile = Profiles::new(database.clone())
        .create(NewProfile {
            label: "P".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("adds a profile");
    let a = wallet(
        &database,
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
        Some(profile.clone()),
    );
    let b = wallet(
        &database,
        "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
        None,
    );
    let rows = [
        held(&a, "evm:1", "ETH", "1500000000000000000", 18),
        held(&a, "evm:1", "USDC", "2500000", 6),
        held(&a, "evm:1", UNLISTED, "1000", 18),
        held(&a, "evm:31337", "ETH", "3000000000000000000", 18),
        held(&b, "evm:1", "ETH", "250000000000000000", 18),
    ];
    Balances::new(database.clone())
        .write(&rows, T1)
        .expect("writes");
    let prices = [
        price("ETH", "180621098", 5, Some(66)),
        price("USDC", "9998889110000001", 16, Some(-1)),
    ];
    Prices::new(database.clone())
        .write(&prices, T1)
        .expect("writes");
    (database, a, b, profile)
}

#[test]
fn prices_are_stored_once_per_asset_with_their_time() {
    let (database, ..) = fixture();
    let prices = Prices::new(database.clone());
    prices
        .write(&[price("ETH", "1900", 0, None)], T2)
        .expect("writes");
    let all = prices.all().expect("reads");
    assert_eq!(all.len(), 2);
    assert_eq!(
        (
            all[0].asset.as_str(),
            all[0].usd_raw.as_str(),
            all[0].usd_decimals
        ),
        ("ETH", "1900", 0)
    );
    assert_eq!(
        (all[0].change_24h_bp, all[0].fetched_at.as_str()),
        (None, T2)
    );
    assert_eq!(
        (all[1].change_24h_bp, all[1].fetched_at.as_str()),
        (Some(-1), T1)
    );
    assert_eq!(
        prices.latest_fetched_at().expect("reads").as_deref(),
        Some(T2)
    );
}

#[test]
fn the_value_is_the_exact_sum_of_amount_times_price() {
    let (database, a, b, profile) = fixture();
    let portfolio = Portfolio::new(database.clone());
    assert_eq!(portfolio.revalue(&priced()).expect("values"), 3);
    let totals = portfolio.totals().expect("reads");
    assert_eq!(totals.total, Some(usd("316336893727750000025", 17)));
    assert_eq!(
        totals.by_network,
        [("evm:1".to_owned(), usd("316336893727750000025", 17))],
        "an own network without a price has no value"
    );
    let mut by_wallet = vec![
        (a.clone(), usd("271181619227750000025", 17)),
        (b, usd("451552745", 6)),
    ];
    by_wallet.sort_by(|x, y| x.0.cmp(&y.0));
    assert_eq!(totals.by_wallet, by_wallet, "ordered by wallet id");
    assert_eq!(
        totals.by_profile,
        [(profile, usd("271181619227750000025", 17))]
    );
    let values = portfolio.values_of(&a).expect("reads");
    assert_eq!(
        values,
        [
            ("evm:1".to_owned(), UNLISTED.to_owned(), None),
            (
                "evm:1".to_owned(),
                "ETH".to_owned(),
                Some(usd("270931647", 5))
            ),
            (
                "evm:1".to_owned(),
                "USDC".to_owned(),
                Some(usd("249972227750000025", 17))
            ),
            ("evm:31337".to_owned(), "ETH".to_owned(), None),
        ],
        "by network and asset; an unlisted token has no value"
    );
}

#[test]
fn without_prices_nothing_is_valued_and_no_snapshot_is_written() {
    let database = memory_database();
    let a = wallet(
        &database,
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
        None,
    );
    Balances::new(database.clone())
        .write(&[held(&a, "evm:1", "ETH", "1500000000000000000", 18)], T1)
        .expect("writes");
    let portfolio = Portfolio::new(database.clone());
    assert_eq!(portfolio.revalue(&priced()).expect("values"), 0);
    let totals = portfolio.totals().expect("reads");
    assert_eq!(totals.total, None);
    assert!(totals.by_network.is_empty() && totals.by_wallet.is_empty());
    assert_eq!(portfolio.write_snapshot(T1).expect("writes"), 0);
    assert!(portfolio.snapshots(None, 10).expect("reads").is_empty());
}

#[test]
fn a_snapshot_has_a_row_per_valued_network_and_the_total() {
    let (database, ..) = fixture();
    let portfolio = Portfolio::new(database.clone());
    portfolio.revalue(&priced()).expect("values");
    assert_eq!(portfolio.write_snapshot(T1).expect("writes"), 2);
    let total = portfolio.snapshots(None, 10).expect("reads");
    assert_eq!(total.len(), 1);
    assert_eq!(
        (total[0].usd.clone(), total[0].ts.as_str()),
        (usd("316336893727750000025", 17), T1)
    );
    let ethereum = portfolio.snapshots(Some("evm:1"), 10).expect("reads");
    assert_eq!(ethereum[0].chain_key.as_deref(), Some("evm:1"));
    assert!(
        portfolio
            .snapshots(Some("evm:31337"), 10)
            .expect("reads")
            .is_empty()
    );
}

#[test]
fn new_prices_revalue_and_a_missing_price_keeps_the_last_one() {
    let (database, a, ..) = fixture();
    let portfolio = Portfolio::new(database.clone());
    portfolio.revalue(&priced()).expect("values");
    // A failed fetch writes no price: the next valuation uses the stored ones.
    portfolio.revalue(&priced()).expect("values");
    assert_eq!(
        portfolio.values_of(&a).expect("reads")[1].2,
        Some(usd("270931647", 5))
    );
    Prices::new(database.clone())
        .write(&[price("ETH", "2000", 0, Some(0))], T2)
        .expect("writes");
    portfolio.revalue(&priced()).expect("values");
    assert_eq!(
        portfolio.values_of(&a).expect("reads")[1].2,
        Some(usd("3000", 0))
    );
    // A pair that is no longer priced loses its value.
    portfolio.revalue(&priced()[..1]).expect("values");
    assert_eq!(portfolio.values_of(&a).expect("reads")[2].2, None);
}
