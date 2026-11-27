//! The candidates of a new run (RN03, ADR 0087): every profile of the scope by name with its wallet of the network
//! and whether its proxy's last check failed; the pool's wallets of the network in the order they were made.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, NewProfile, NewProxy, NewWallet, Profiles, Proxies, RunCandidates, WalletOrigin,
    Wallets,
};

fn profile(database: &Database, label: &str, group: Option<&str>, proxy: Option<&str>) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: label.to_owned(),
            group_id: group.map(str::to_owned),
            proxy_id: proxy.map(str::to_owned),
            notes: String::new(),
        })
        .expect("adds a profile")
}

fn wallet(database: &Database, profile: Option<&str>, chain: &str, byte: u8) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: profile.map(str::to_owned),
            chain_key: chain.to_owned(),
            address: format!("0x{}", hex_of(byte)),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: format!("w{byte}"),
        })
        .expect("adds a wallet")
}

fn hex_of(byte: u8) -> String {
    format!("{byte:02x}").repeat(20)
}

fn proxy(database: &Database, works: bool) -> String {
    let proxies = Proxies::new(database.clone());
    let id = proxies
        .add(NewProxy {
            scheme: "socks5".to_owned(),
            host: "198.51.100.7".to_owned(),
            port: 1080,
            login: None,
            secret_id: None,
        })
        .expect("adds a proxy");
    let reply = works.then_some(120);
    proxies
        .record_check(&id, reply, "2026-11-27T10:00:00Z")
        .expect("records");
    id
}

#[test]
fn profiles_come_by_name_with_their_wallet_of_the_network() {
    let database = memory_database();
    let b = profile(&database, "Farm 002", None, None);
    let a = profile(&database, "farm 001", None, None);
    let solana_only = profile(&database, "Farm 003", None, None);
    let evm_b = wallet(&database, Some(&b), "evm", 0xb2);
    wallet(&database, Some(&a), "evm", 0xa1);
    wallet(&database, Some(&solana_only), "solana", 0xc3);

    let rows = RunCandidates::new(database)
        .profiles(None, "evm")
        .expect("reads");

    let names: Vec<&str> = rows.iter().map(|row| row.name.as_str()).collect();
    assert_eq!(names, ["farm 001", "Farm 002", "Farm 003"]);
    let second = rows[1].wallet.as_ref().expect("a wallet");
    assert_eq!(
        (second.0.as_str(), second.1.as_str()),
        (evm_b.as_str(), format!("0x{}", hex_of(0xb2)).as_str())
    );
    assert!(rows[2].wallet.is_none());
    assert!(rows.iter().all(|row| !row.proxy_failed));
}

#[test]
fn a_group_narrows_the_profiles_and_a_failed_proxy_is_marked() {
    let database = memory_database();
    let group = Profiles::new(database.clone())
        .create_group("Main farm")
        .expect("adds a group");
    let (bad, good) = (proxy(&database, false), proxy(&database, true));
    profile(&database, "Farm 001", Some(&group), Some(&bad));
    profile(&database, "Farm 002", Some(&group), Some(&good));
    profile(&database, "Farm 003", None, None);

    let rows = RunCandidates::new(database)
        .profiles(Some(&group), "evm")
        .expect("reads");

    let marks: Vec<(&str, bool)> = rows
        .iter()
        .map(|row| (row.name.as_str(), row.proxy_failed))
        .collect();
    assert_eq!(marks, [("Farm 001", true), ("Farm 002", false)]);
}

#[test]
fn the_pool_gives_its_wallets_of_the_network_in_the_order_they_were_made() {
    let database = memory_database();
    let owner = profile(&database, "Farm 001", None, None);
    let first = wallet(&database, None, "evm", 0x01);
    wallet(&database, Some(&owner), "evm", 0x02);
    wallet(&database, None, "bitcoin", 0x03);
    let second = wallet(&database, None, "evm", 0x04);

    let rows = RunCandidates::new(database).pool("evm").expect("reads");

    let ids: Vec<&str> = rows
        .iter()
        .map(|row| row.wallet.as_ref().expect("a wallet").0.as_str())
        .collect();
    assert_eq!(ids, [first.as_str(), second.as_str()]);
    assert_eq!(rows[0].name, "w1");
}
