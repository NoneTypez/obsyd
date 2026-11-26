//! Volume and fees of a project (J03, criterion 1): counted from `transactions` of each profile's wallets in the
//! project's networks (every network when it has none), without pending rows. Transactions are distinct hashes of a
//! wallet; volume is the value of every movement of the confirmed ones; fees are the value of the fees of the
//! confirmed and failed ones; a row without a value is counted but adds no dollars.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, Fee, NewProfile, NewProject, NewTransaction, NewWallet, PriceUpdate, Prices,
    Profiles, ProjectVolumes, Projects, Transactions, TxDirection, TxStatus, Usd, WalletOrigin,
    Wallets,
};

const NOW: &str = "2026-11-26T12:00:00Z";
const UNLISTED: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";
const ETH: &str = "000000000000000000";

fn profile(database: &Database, label: &str) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: label.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile")
}

fn wallet(database: &Database, profile: Option<&str>, chain: &str, address: &str) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: profile.map(str::to_owned),
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn project(database: &Database, chains: &[&str]) -> String {
    Projects::new(database.clone())
        .create(NewProject {
            name: "Nebula L2".to_owned(),
            description: String::new(),
            status: "active".to_owned(),
            chains: chains.iter().map(|c| (*c).to_owned()).collect(),
        })
        .expect("creates a project")
}

struct Row<'a> {
    wallet: &'a str,
    chain: &'a str,
    hash: &'a str,
    direction: TxDirection,
    asset: &'a str,
    raw: String,
    fee: Option<String>,
    status: TxStatus,
    ts: &'a str,
}

fn write(database: &Database, rows: Vec<Row<'_>>) {
    let entries: Vec<NewTransaction> = rows
        .into_iter()
        .map(|r| NewTransaction {
            wallet_id: r.wallet.to_owned(),
            chain_key: r.chain.to_owned(),
            hash: r.hash.to_owned(),
            direction: r.direction,
            asset: r.asset.to_owned(),
            amount_raw: r.raw,
            decimals: if r.asset == "USDC" { 6 } else { 18 },
            fee: r.fee.map(|raw| Fee { raw, decimals: 18 }),
            status: r.status,
            ts: r.ts.to_owned(),
        })
        .collect();
    Transactions::new(database.clone())
        .write(&entries)
        .expect("writes history");
}

fn out<'a>(wallet: &'a str, hash: &'a str, raw: String, fee: &str, status: TxStatus) -> Row<'a> {
    Row {
        wallet,
        chain: "evm:1",
        hash,
        direction: TxDirection::Out,
        asset: "ETH",
        raw,
        fee: Some(fee.to_owned()),
        status,
        ts: "2026-11-20T10:00:00Z",
    }
}

fn value(database: &Database) {
    let price = |asset: &str, raw: &str| PriceUpdate {
        asset: asset.to_owned(),
        usd_raw: raw.to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[price("ETH", "3000"), price("USDC", "1")], NOW)
        .expect("writes prices");
    let pair = |c: &str, a: &str| (c.to_owned(), a.to_owned());
    Transactions::new(database.clone())
        .value_new(
            &[pair("evm:1", "ETH"), pair("evm:1", "USDC")],
            &[pair("evm:1", "ETH")],
            NOW,
        )
        .expect("values");
}

fn usd(raw: &str, decimals: u32) -> Option<Usd> {
    Some(Usd {
        raw: raw.to_owned(),
        decimals,
    })
}

/// The EVM wallet: a transfer, a swap (two rows of one hash), a failed call, a pending one and an unlisted token.
fn evm_rows(evm: &str) -> Vec<Row<'_>> {
    let swap_in = Row {
        direction: TxDirection::In,
        asset: "USDC",
        raw: "1500000000".to_owned(),
        fee: None,
        ..out(evm, "0xa2", String::new(), "0", TxStatus::Confirmed)
    };
    let unlisted = Row {
        direction: TxDirection::In,
        asset: UNLISTED,
        fee: None,
        ts: "2026-11-24T09:00:00Z",
        ..out(evm, "0xa5", "7".to_owned(), "0", TxStatus::Confirmed)
    };
    vec![
        out(
            evm,
            "0xa1",
            format!("1{ETH}"),
            "1000000000000000",
            TxStatus::Confirmed,
        ),
        out(
            evm,
            "0xa2",
            format!("5{}", &ETH[1..]),
            "500000000000000",
            TxStatus::Confirmed,
        ),
        swap_in,
        out(
            evm,
            "0xa3",
            "0".to_owned(),
            "200000000000000",
            TxStatus::Failed,
        ),
        out(
            evm,
            "0xa4",
            format!("9{ETH}"),
            "1000000000000000",
            TxStatus::Pending,
        ),
        unlisted,
    ]
}

/// Farm 001 has the EVM rows and a Solana wallet; Farm 002 has no wallet; a pool wallet has a transfer too.
fn fixture(database: &Database) -> (String, String) {
    let a = profile(database, "Farm 001");
    let b = profile(database, "Farm 002");
    let evm = wallet(
        database,
        Some(&a),
        "evm",
        "0x52908400098527886E0F7030069857D2E4169EE7",
    );
    let sol = wallet(
        database,
        Some(&a),
        "solana",
        "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T",
    );
    let pool = wallet(
        database,
        None,
        "evm",
        "0x8617E340B3D01FA5F11F306F4090FD50E238070D",
    );
    let mut rows = evm_rows(&evm);
    rows.push(Row {
        chain: "solana",
        asset: "SOL",
        ts: "2026-11-25T09:00:00Z",
        ..out(&sol, "5sol", "1".to_owned(), "5000", TxStatus::Confirmed)
    });
    rows.push(out(
        &pool,
        "0xa6",
        format!("2{ETH}"),
        "1000000000000000",
        TxStatus::Confirmed,
    ));
    write(database, rows);
    value(database);
    (a, b)
}

#[test]
fn volume_and_fees_come_from_the_transactions_of_the_profiles_wallets_in_the_projects_networks() {
    let database = memory_database();
    let (a, b) = fixture(&database);
    let id = project(&database, &["evm"]);
    let volume = ProjectVolumes::new(database.clone())
        .of(&id)
        .expect("reads");
    assert_eq!(volume.rows.len(), 2);
    let first = &volume.rows[0];
    assert_eq!(
        (first.profile_id.as_str(), first.name.as_str()),
        (a.as_str(), "Farm 001")
    );
    assert_eq!(first.transactions, 4);
    assert_eq!(first.volume, usd("6000", 0));
    assert_eq!(first.fees, usd("51", 1));
    assert_eq!(first.last.as_deref(), Some("2026-11-24T09:00:00Z"));
    let second = &volume.rows[1];
    assert_eq!(second.profile_id, b);
    assert_eq!(
        (
            second.transactions,
            second.volume.clone(),
            second.fees.clone()
        ),
        (0, None, None)
    );
    assert_eq!(second.last, None);
    assert_eq!(volume.transactions, 4);
    assert_eq!(
        (volume.volume.clone(), volume.fees.clone()),
        (usd("6000", 0), usd("51", 1))
    );
}

#[test]
fn a_project_without_networks_counts_every_network_and_another_network_counts_its_own() {
    let database = memory_database();
    fixture(&database);
    let volumes = ProjectVolumes::new(database.clone());
    let all = volumes.of(&project(&database, &[])).expect("reads");
    assert_eq!(all.rows[0].transactions, 5);
    assert_eq!(all.rows[0].last.as_deref(), Some("2026-11-25T09:00:00Z"));
    let solana = volumes.of(&project(&database, &["solana"])).expect("reads");
    assert_eq!(solana.transactions, 1);
    assert_eq!((solana.volume.clone(), solana.fees.clone()), (None, None));
}

#[test]
fn a_project_with_no_profiles_has_no_rows_and_no_totals() {
    let database = memory_database();
    let volume = ProjectVolumes::new(database.clone())
        .of(&project(&database, &["evm"]))
        .expect("reads");
    assert!(volume.rows.is_empty());
    assert_eq!(
        (volume.transactions, volume.volume, volume.fees),
        (0, None, None)
    );
}
