//! The page of one profile (P03): its wallets with their exact value, its accounts without their secrets, its
//! proxy, the projects with its progress and its notes; saving the notes.

use super::test_support::{add_account, add_secret, add_secret_of, memory_database};
use super::{
    BalanceUpdate, Balances, Database, DbError, NewProfile, NewWallet, Portfolio, PriceUpdate,
    Prices, ProfileDetail, Profiles, WalletOrigin, Wallets,
};

const NOW: &str = "2026-11-24T10:00:00Z";
const PROXY: &str = "00000000-0000-4000-8000-0000000000a1";
const PROJECT: &str = "00000000-0000-4000-8000-0000000000b1";
const OTHER_PROJECT: &str = "00000000-0000-4000-8000-0000000000b2";

fn profile(database: &Database, label: &str, proxy: Option<&str>, notes: &str) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: label.to_owned(),
            group_id: None,
            proxy_id: proxy.map(str::to_owned),
            notes: notes.to_owned(),
        })
        .expect("adds a profile")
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

fn sql(database: &Database, statement: &str) {
    database
        .with(|conn| Ok(conn.execute_batch(statement)?))
        .expect("runs the statement");
}

fn value_eth(database: &Database, wallet_id: &str, raw: &str) {
    let held = BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        asset: "ETH".to_owned(),
        amount_raw: raw.to_owned(),
        decimals: 18,
        keep_zero: true,
    };
    Balances::new(database.clone())
        .write(&[held], NOW)
        .expect("writes a balance");
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "200000".to_owned(),
        usd_decimals: 2,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[price], NOW)
        .expect("writes a price");
    Portfolio::new(database.clone())
        .revalue(&[("evm:1".to_owned(), "ETH".to_owned())])
        .expect("values");
}

/// Two projects: «Nebula L2» with three tasks, «Helix Lend» with one.
fn projects(database: &Database) {
    sql(
        database,
        &format!(
            "INSERT INTO projects (id, name, status) VALUES ('{PROJECT}', 'Nebula L2', 'claim');
             INSERT INTO projects (id, name, status) VALUES ('{OTHER_PROJECT}', 'Helix Lend', 'active');
             INSERT INTO project_tasks (id, project_id, label, order_index) VALUES
               ('00000000-0000-4000-8000-0000000000c1', '{PROJECT}', 'Bridge', 0),
               ('00000000-0000-4000-8000-0000000000c2', '{PROJECT}', 'Swap', 1),
               ('00000000-0000-4000-8000-0000000000c3', '{PROJECT}', 'Claim', 2),
               ('00000000-0000-4000-8000-0000000000c4', '{OTHER_PROJECT}', 'Lend', 0);"
        ),
    );
}

fn complete(database: &Database, id: &str, task: &str, profile: &str, wallet: Option<&str>) {
    let wallet = wallet.map_or("NULL".to_owned(), |w| format!("'{w}'"));
    sql(
        database,
        &format!(
            "INSERT INTO task_completions (id, project_id, task_id, profile_id, wallet_id, completed_at) VALUES
             ('{id}', '{PROJECT}', '{task}', '{profile}', {wallet}, '{NOW}');"
        ),
    );
}

#[test]
fn an_unknown_profile_is_not_found() {
    let database = memory_database();
    let read = ProfileDetail::new(database).read("00000000-0000-4000-8000-00000000dead");
    assert_eq!(read, Err(DbError::NotFound));
}

#[test]
fn the_page_lists_the_wallets_of_the_profile_with_their_exact_value() {
    let database = memory_database();
    let a = profile(&database, "Farm 014", None, "");
    let evm = wallet(
        &database,
        Some(&a),
        "evm",
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
    );
    wallet(&database, Some(&a), "solana", "fictional-solana-address");
    let pool = wallet(
        &database,
        None,
        "evm",
        "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23",
    );
    value_eth(&database, &evm, "1500000000000000000");
    value_eth(&database, &pool, "1000000000000000000");
    let page = ProfileDetail::new(database).read(&a).expect("reads");
    assert_eq!(page.label, "Farm 014");
    let chains: Vec<&str> = page.wallets.iter().map(|w| w.chain_key.as_str()).collect();
    assert_eq!(chains, ["evm", "solana"]);
    assert_eq!(
        page.wallets[0].address,
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826"
    );
    let usd = page.wallets[0].usd.as_ref().expect("valued");
    assert_eq!((usd.raw.as_str(), usd.decimals), ("3000", 0));
    assert_eq!(page.wallets[1].usd, None);
}

#[test]
fn accounts_show_their_kind_and_login_and_only_whether_a_secret_is_stored() {
    let database = memory_database();
    let a = profile(&database, "Farm 014", None, "");
    let other = profile(&database, "Farm 051", None, "");
    add_account(
        &database,
        &a,
        "farm014#2210",
        Some(add_secret_of(&database, 4)),
    );
    add_account(&database, &a, "farm014#0001", None);
    add_account(&database, &other, "farm051#7777", None);
    let page = ProfileDetail::new(database).read(&a).expect("reads");
    let accounts: Vec<(&str, &str, bool)> = page
        .accounts
        .iter()
        .map(|x| (x.kind.as_str(), x.login.as_str(), x.stored))
        .collect();
    assert_eq!(
        accounts,
        [
            ("discord", "farm014#2210", true),
            ("discord", "farm014#0001", false)
        ]
    );
}

#[test]
fn the_proxy_shows_its_address_and_login_and_only_whether_a_password_is_stored() {
    let database = memory_database();
    let secret = add_secret_of(&database, 4);
    sql(
        &database,
        &format!(
            "INSERT INTO proxies (id, scheme, host, port, login, secret_id) \
             VALUES ('{PROXY}', 'socks5', '198.51.100.24', 1080, 'user14', {});",
            secret.0
        ),
    );
    let with = profile(&database, "Farm 014", Some(PROXY), "");
    let without = profile(&database, "Farm 051", None, "");
    let detail = ProfileDetail::new(database);
    let proxy = detail
        .read(&with)
        .expect("reads")
        .proxy
        .expect("has a proxy");
    assert_eq!(
        (proxy.scheme.as_str(), proxy.host.as_str(), proxy.port),
        ("socks5", "198.51.100.24", 1080)
    );
    assert_eq!(proxy.login.as_deref(), Some("user14"));
    assert!(proxy.stored);
    assert_eq!(detail.read(&without).expect("reads").proxy, None);
}

#[test]
fn every_project_shows_the_tasks_this_profile_finished_once_each() {
    let database = memory_database();
    projects(&database);
    let a = profile(&database, "Farm 014", None, "");
    let other = profile(&database, "Farm 051", None, "");
    let w = wallet(
        &database,
        Some(&a),
        "evm",
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
    );
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d1",
        "00000000-0000-4000-8000-0000000000c1",
        &a,
        None,
    );
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d2",
        "00000000-0000-4000-8000-0000000000c1",
        &a,
        Some(&w),
    );
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d3",
        "00000000-0000-4000-8000-0000000000c2",
        &a,
        None,
    );
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d4",
        "00000000-0000-4000-8000-0000000000c3",
        &other,
        None,
    );
    let page = ProfileDetail::new(database).read(&a).expect("reads");
    let projects: Vec<(&str, &str, u32, u32)> = page
        .projects
        .iter()
        .map(|p| (p.name.as_str(), p.status.as_str(), p.done, p.total))
        .collect();
    assert_eq!(
        projects,
        [("Nebula L2", "claim", 2, 3), ("Helix Lend", "active", 0, 1)]
    );
    assert_eq!(page.projects[0].id, PROJECT);
}

#[test]
fn the_notes_are_read_and_a_saved_note_reads_back() {
    let database = memory_database();
    let a = profile(&database, "Farm 014", None, "Season 2 snapshot");
    let detail = ProfileDetail::new(database.clone());
    assert_eq!(detail.read(&a).expect("reads").notes, "Season 2 snapshot");
    Profiles::new(database)
        .set_notes(&a, "Keep bridge volume under the weekly cap")
        .expect("saves");
    assert_eq!(
        detail.read(&a).expect("reads").notes,
        "Keep bridge volume under the weekly cap"
    );
}

#[test]
fn notes_of_an_unknown_profile_are_refused() {
    let database = memory_database();
    let saved = Profiles::new(database).set_notes("00000000-0000-4000-8000-00000000dead", "x");
    assert_eq!(saved, Err(DbError::NotFound));
}
