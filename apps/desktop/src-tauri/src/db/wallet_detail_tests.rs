//! The balances of one wallet for its panel (W02, ADR 0043): every stored row with its exact value and, when the
//! row is valued, the price of its asset.

use super::test_support::{add_secret, memory_database};
use super::{
    BalanceUpdate, Balances, Database, HeldAsset, NewWallet, Portfolio, PriceUpdate, Prices, Usd,
    WalletDetail, WalletOrigin, Wallets,
};

const AT: &str = "2026-11-20T10:00:00Z";
const A: &str = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const B: &str = "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23";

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

/// A: 1.5 ETH on Ethereum (priced, valued), 2 ETH on an own network (the same asset name, not priced there) and
/// an unlisted token. B: 1 ETH on Ethereum. ETH costs $2000.
fn fixture() -> (Database, String, String) {
    let database = memory_database();
    let a = wallet(&database, A);
    let b = wallet(&database, B);
    let rows = [
        held(&a, "evm:1", "ETH", "1500000000000000000", 18),
        held(&a, "evm:777", "ETH", "2000000000000000000", 18),
        held(&a, "evm:1", "0xUnlisted", "5", 0),
        held(&b, "evm:1", "ETH", "1000000000000000000", 18),
    ];
    Balances::new(database.clone())
        .write(&rows, AT)
        .expect("writes balances");
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "200000".to_owned(),
        usd_decimals: 2,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[price], AT)
        .expect("writes a price");
    Portfolio::new(database.clone())
        .revalue(&[("evm:1".to_owned(), "ETH".to_owned())])
        .expect("values");
    (database, a, b)
}

#[test]
fn reads_every_balance_of_one_wallet_with_its_value_and_price() {
    let (database, a, _) = fixture();
    let held = WalletDetail::new(database).assets(&a).expect("reads");
    let eth = HeldAsset {
        chain_key: "evm:1".to_owned(),
        asset: "ETH".to_owned(),
        amount_raw: "1500000000000000000".to_owned(),
        decimals: 18,
        usd: Some(usd("3000", 0)),
        price: Some(usd("200000", 2)),
    };
    let unlisted = HeldAsset {
        chain_key: "evm:1".to_owned(),
        asset: "0xUnlisted".to_owned(),
        amount_raw: "5".to_owned(),
        decimals: 0,
        usd: None,
        price: None,
    };
    let own = HeldAsset {
        chain_key: "evm:777".to_owned(),
        asset: "ETH".to_owned(),
        amount_raw: "2000000000000000000".to_owned(),
        decimals: 18,
        usd: None,
        price: None,
    };
    assert_eq!(held, vec![unlisted, eth, own]);
}

#[test]
fn a_wallet_without_balances_reads_empty() {
    let database = memory_database();
    let a = wallet(&database, A);
    assert_eq!(WalletDetail::new(database).assets(&a), Ok(Vec::new()));
}
