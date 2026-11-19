//! The wallet list of the screen (W01, ADR 0041): each wallet with its profile name, the exact sum of its valued
//! balances over every network, and the time of its oldest data.

use super::test_support::{add_secret, memory_database};
use super::{
    BalanceUpdate, Balances, Database, NewProfile, NewWallet, Portfolio, PriceUpdate, Prices,
    Profiles, Usd, WalletOrigin, WalletOverview, WalletSummary, Wallets,
};

const OLD: &str = "2026-11-19T10:00:00Z";
const NEW: &str = "2026-11-19T11:00:00Z";
const A: &str = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const B: &str = "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23";
const C: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn wallet(database: &Database, address: &str, profile_id: Option<String>, label: &str) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id,
            chain_key: "evm".to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: label.to_owned(),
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

fn eth_price(database: &Database) {
    Prices::new(database.clone())
        .write(
            &[PriceUpdate {
                asset: "ETH".to_owned(),
                usd_raw: "200000".to_owned(),
                usd_decimals: 2,
                change_24h_bp: None,
            }],
            NEW,
        )
        .expect("writes a price");
}

/// A (profile «Farm 014», label «Main»): 1.5 ETH on Ethereum at the old time, 0.25 ETH on Base and an unpriced
/// token at the new time. B (pool, no label): no balance yet. C (pool): 0 ETH, valued at $0.
fn fixture() -> (Database, String, String, String) {
    let database = memory_database();
    let profile = Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("adds a profile");
    let a = wallet(&database, A, Some(profile), "Main");
    let b = wallet(&database, B, None, "");
    let c = wallet(&database, C, None, "");
    let balances = Balances::new(database.clone());
    balances
        .write(&[held(&a, "evm:1", "ETH", "1500000000000000000", 18)], OLD)
        .expect("writes the old fetch");
    let new = [
        held(&a, "evm:8453", "ETH", "250000000000000000", 18),
        held(&a, "evm:8453", "0xUnlisted", "5", 0),
        held(&c, "evm:1", "ETH", "0", 18),
    ];
    balances.write(&new, NEW).expect("writes the new fetch");
    eth_price(&database);
    let priced: Vec<(String, String)> = ["evm:1", "evm:8453"]
        .iter()
        .map(|chain| ((*chain).to_owned(), "ETH".to_owned()))
        .collect();
    Portfolio::new(database.clone())
        .revalue(&priced)
        .expect("values the balances");
    (database, a, b, c)
}

fn find<'a>(list: &'a [WalletSummary], id: &str) -> &'a WalletSummary {
    list.iter()
        .find(|w| w.id == id)
        .expect("the wallet is listed")
}

#[test]
fn lists_every_wallet_in_the_order_they_were_made() {
    let (database, a, b, c) = fixture();
    let list = WalletOverview::new(database)
        .list()
        .expect("reads the list");
    let ids: Vec<&str> = list.iter().map(|w| w.id.as_str()).collect();
    assert_eq!(ids, [a.as_str(), b.as_str(), c.as_str()]);
}

#[test]
fn a_wallet_carries_its_public_data_and_the_name_of_its_profile() {
    let (database, a, b, _) = fixture();
    let list = WalletOverview::new(database)
        .list()
        .expect("reads the list");
    let first = find(&list, &a);
    assert_eq!(first.chain_key, "evm");
    assert_eq!(first.address, A);
    assert_eq!(first.label, "Main");
    assert_eq!(first.profile.as_deref(), Some("Farm 014"));
    assert_eq!(find(&list, &b).profile, None);
}

#[test]
fn the_value_is_the_exact_sum_of_the_valued_balances_over_every_network() {
    let (database, a, _, _) = fixture();
    let list = WalletOverview::new(database)
        .list()
        .expect("reads the list");
    // 1.5 ETH + 0.25 ETH at $2000.00; the unpriced token adds nothing.
    let usd = find(&list, &a).usd.clone().expect("valued");
    let digits = usd.raw.trim_start_matches('0');
    let whole = &digits[..digits.len() - usd.decimals as usize];
    assert_eq!(whole, "3500");
    assert!(digits[whole.len()..].bytes().all(|b| b == b'0'));
}

#[test]
fn the_time_is_the_oldest_data_of_the_wallet() {
    let (database, a, _, c) = fixture();
    let list = WalletOverview::new(database)
        .list()
        .expect("reads the list");
    assert_eq!(find(&list, &a).updated_at.as_deref(), Some(OLD));
    assert_eq!(find(&list, &c).updated_at.as_deref(), Some(NEW));
}

#[test]
fn a_wallet_never_read_has_no_value_and_no_time() {
    let (database, _, b, _) = fixture();
    let list = WalletOverview::new(database)
        .list()
        .expect("reads the list");
    let pool = find(&list, &b);
    assert_eq!(pool.usd, None);
    assert_eq!(pool.updated_at, None);
}

#[test]
fn a_zero_valued_at_a_price_is_zero_dollars_not_missing() {
    let (database, _, _, c) = fixture();
    let list = WalletOverview::new(database)
        .list()
        .expect("reads the list");
    let usd: Usd = find(&list, &c).usd.clone().expect("valued");
    assert!(usd.raw.bytes().all(|b| b == b'0'));
}

#[test]
fn an_empty_vault_lists_nothing() {
    let list = WalletOverview::new(memory_database())
        .list()
        .expect("reads the list");
    assert!(list.is_empty());
}
