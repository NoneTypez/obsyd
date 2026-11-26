//! The USD value of transactions (J03, migration 0012): amount × price and fee × the price of the network's coin,
//! exactly, once, with a price of the last day; a pair without a price (own network, unlisted contract) stays
//! without a value, and a later fetch that changes the amount or the fee clears that part.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, Fee, NewTransaction, NewWallet, PriceUpdate, Prices, Transactions, TxDirection,
    TxStatus, WalletOrigin, Wallets,
};

const NOW: &str = "2026-11-26T12:00:00Z";
const UNLISTED: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn wallet(database: &Database) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: "0x52908400098527886E0F7030069857D2E4169EE7".to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn tx(
    wallet: &str,
    chain: &str,
    hash: &str,
    asset: &str,
    raw: &str,
    fee: Option<&str>,
) -> NewTransaction {
    NewTransaction {
        wallet_id: wallet.to_owned(),
        chain_key: chain.to_owned(),
        hash: hash.to_owned(),
        direction: TxDirection::Out,
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals: if asset == "USDC" { 6 } else { 18 },
        fee: fee.map(|raw| Fee {
            raw: raw.to_owned(),
            decimals: 18,
        }),
        status: TxStatus::Confirmed,
        ts: "2026-11-26T11:00:00Z".to_owned(),
    }
}

fn prices(database: &Database, at: &str) {
    let price = |asset: &str, raw: &str| PriceUpdate {
        asset: asset.to_owned(),
        usd_raw: raw.to_owned(),
        usd_decimals: 2,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[price("ETH", "300000"), price("USDC", "100")], at)
        .expect("writes prices");
}

fn pairs(list: &[(&str, &str)]) -> Vec<(String, String)> {
    list.iter()
        .map(|(c, a)| ((*c).to_owned(), (*a).to_owned()))
        .collect()
}

fn priced() -> Vec<(String, String)> {
    pairs(&[("evm:1", "ETH"), ("evm:1", "USDC")])
}

fn natives() -> Vec<(String, String)> {
    pairs(&[("evm:1", "ETH")])
}

type Values = Vec<(String, Option<(String, u32)>, Option<(String, u32)>)>;

fn values(database: &Database) -> Values {
    database
        .with(|conn| {
            let mut query = conn.prepare(
                "SELECT hash, usd_raw, usd_decimals, fee_usd_raw, fee_usd_decimals FROM transactions ORDER BY hash",
            )?;
            let rows = query.query_map([], |row| {
                Ok((
                    row.get(0)?,
                    row.get::<_, Option<String>>(1)?.zip(row.get(2)?),
                    row.get::<_, Option<String>>(3)?.zip(row.get(4)?),
                ))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
        .expect("reads values")
}

fn some(raw: &str, decimals: u32) -> Option<(String, u32)> {
    Some((raw.to_owned(), decimals))
}

#[test]
fn amounts_and_fees_are_valued_exactly_with_the_price_of_their_pair() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database.clone());
    history
        .write(&[
            tx(
                &id,
                "evm:1",
                "0xa1",
                "ETH",
                "1500000000000000000",
                Some("21000000000000"),
            ),
            tx(&id, "evm:1", "0xa2", "USDC", "2500000", None),
            tx(&id, "evm:1", "0xa3", UNLISTED, "7", None),
            tx(
                &id,
                "evm:31337",
                "0xa4",
                "ETH",
                "1000000000000000000",
                Some("1"),
            ),
        ])
        .expect("writes history");
    prices(&database, "2026-11-26T11:30:00Z");
    let valued = history
        .value_new(&priced(), &natives(), NOW)
        .expect("values");
    assert_eq!(valued, 2);
    assert_eq!(
        values(&database),
        [
            ("0xa1".to_owned(), some("4500", 0), some("63", 3)),
            ("0xa2".to_owned(), some("25", 1), None),
            ("0xa3".to_owned(), None, None),
            ("0xa4".to_owned(), None, None),
        ]
    );
}

#[test]
fn a_value_is_written_once_and_a_price_older_than_a_day_values_nothing() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database.clone());
    history
        .write(&[tx(&id, "evm:1", "0xb1", "ETH", "1000000000000000000", None)])
        .expect("writes history");
    prices(&database, "2026-11-25T11:59:59Z");
    assert_eq!(
        history
            .value_new(&priced(), &natives(), NOW)
            .expect("values"),
        0
    );
    assert_eq!(values(&database)[0].1, None);
    prices(&database, "2026-11-26T11:00:00Z");
    history
        .value_new(&priced(), &natives(), NOW)
        .expect("values");
    let price = |raw: &str| PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: raw.to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[price("9999")], NOW)
        .expect("writes a new price");
    assert_eq!(
        history
            .value_new(&priced(), &natives(), NOW)
            .expect("values"),
        0
    );
    assert_eq!(values(&database)[0].1, some("3000", 0));
}

#[test]
fn a_fetch_that_changes_the_amount_or_the_fee_clears_that_value() {
    let database = memory_database();
    let id = wallet(&database);
    let history = Transactions::new(database.clone());
    let first = tx(
        &id,
        "evm:1",
        "0xc1",
        "ETH",
        "1000000000000000000",
        Some("1000000000000000"),
    );
    history
        .write(std::slice::from_ref(&first))
        .expect("writes history");
    prices(&database, "2026-11-26T11:00:00Z");
    history
        .value_new(&priced(), &natives(), NOW)
        .expect("values");
    history
        .write(std::slice::from_ref(&first))
        .expect("writes the same row");
    assert_eq!(values(&database)[0].1, some("3000", 0));
    let mut changed = first;
    changed.fee = Some(Fee {
        raw: "2000000000000000".to_owned(),
        decimals: 18,
    });
    history.write(&[changed]).expect("writes a new fee");
    let row = &values(&database)[0];
    assert_eq!((row.1.clone(), row.2.clone()), (some("3000", 0), None));
}
