//! The profile list of the screen (P01, ADR 0042): each profile with its group, the networks of its wallets, whether
//! it has a proxy, the exact sum of its valued balances and its task progress; the groups with their counts.

use super::test_support::{add_secret, memory_database};
use super::{
    BalanceUpdate, Balances, Database, NewProfile, NewWallet, Portfolio, PriceUpdate, Prices,
    ProfileOverview, ProfileSummary, Profiles, WalletOrigin, Wallets,
};

const NOW: &str = "2026-11-20T10:00:00Z";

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

/// One proxy, one project with three tasks; two of them done by the profile (one twice, for two wallets).
fn proxy_and_tasks(database: &Database) -> String {
    let proxy = "00000000-0000-4000-8000-0000000000a1".to_owned();
    sql(
        database,
        &format!(
            "INSERT INTO proxies (id, scheme, host, port) VALUES ('{proxy}', 'socks5', '198.51.100.24', 1080);
             INSERT INTO projects (id, name, status) VALUES ('00000000-0000-4000-8000-0000000000b1', 'Nebula L2', 'active');
             INSERT INTO project_tasks (id, project_id, label, order_index) VALUES
               ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'Bridge', 0),
               ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b1', 'Swap', 1),
               ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000b1', 'Claim', 2);"
        ),
    );
    proxy
}

fn complete(database: &Database, id: &str, task: &str, profile: &str, wallet: Option<&str>) {
    let wallet = wallet.map_or("NULL".to_owned(), |w| format!("'{w}'"));
    sql(
        database,
        &format!(
            "INSERT INTO task_completions (id, project_id, task_id, profile_id, wallet_id, completed_at) VALUES
             ('{id}', '00000000-0000-4000-8000-0000000000b1', '{task}', '{profile}', {wallet}, '{NOW}');"
        ),
    );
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

fn find<'a>(list: &'a [ProfileSummary], id: &str) -> &'a ProfileSummary {
    list.iter().find(|p| p.id == id).expect("listed")
}

#[test]
fn profiles_are_listed_in_the_order_they_were_made_with_their_group() {
    let database = memory_database();
    let group = Profiles::new(database.clone())
        .create_group("Main farm")
        .expect("creates");
    let a = profile(&database, "Farm 014", Some(&group), None);
    let b = profile(&database, "Farm 051", None, None);
    let list = ProfileOverview::new(database).list().expect("lists");
    let ids: Vec<&str> = list.iter().map(|p| p.id.as_str()).collect();
    assert_eq!(ids, [a.as_str(), b.as_str()]);
    assert_eq!(list[0].label, "Farm 014");
    assert_eq!(list[0].group_id.as_deref(), Some(group.as_str()));
    assert_eq!(list[1].group_id, None);
}

#[test]
fn a_profile_lists_each_network_of_its_wallets_once() {
    let database = memory_database();
    let a = profile(&database, "Farm 014", None, None);
    wallet(
        &database,
        Some(&a),
        "evm",
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
    );
    wallet(&database, Some(&a), "solana", "fictional-solana-address");
    wallet(
        &database,
        None,
        "evm",
        "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23",
    );
    let empty = profile(&database, "Farm 051", None, None);
    let list = ProfileOverview::new(database).list().expect("lists");
    assert_eq!(find(&list, &a).chains, ["evm", "solana"]);
    assert!(find(&list, &empty).chains.is_empty());
}

#[test]
fn a_profile_lists_the_ids_of_its_wallets_in_the_order_they_were_made() {
    let database = memory_database();
    let a = profile(&database, "Farm 014", None, None);
    let first = wallet(
        &database,
        Some(&a),
        "evm",
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
    );
    let pool = wallet(
        &database,
        None,
        "evm",
        "0x2c7536E3605D9C16a7a3D7b1898e529396a65c23",
    );
    let second = wallet(&database, Some(&a), "solana", "fictional-solana-address");
    let empty = profile(&database, "Farm 051", None, None);
    let list = ProfileOverview::new(database).list().expect("lists");
    assert_eq!(find(&list, &a).wallet_ids, [first, second]);
    assert!(!find(&list, &a).wallet_ids.contains(&pool));
    assert!(find(&list, &empty).wallet_ids.is_empty());
}

#[test]
fn the_value_is_the_exact_sum_of_the_valued_balances_of_its_wallets() {
    let database = memory_database();
    let a = profile(&database, "Farm 014", None, None);
    let none = profile(&database, "Farm 051", None, None);
    let w = wallet(
        &database,
        Some(&a),
        "evm",
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
    );
    value_eth(&database, &w, "1750000000000000000");
    let list = ProfileOverview::new(database).list().expect("lists");
    let usd = find(&list, &a).usd.clone().expect("valued");
    let digits = usd.raw.trim_start_matches('0');
    let whole = &digits[..digits.len() - usd.decimals as usize];
    assert_eq!(whole, "3500");
    assert!(digits[whole.len()..].bytes().all(|b| b == b'0'));
    assert_eq!(find(&list, &none).usd, None);
}

#[test]
fn proxy_and_task_progress_come_from_the_stored_data() {
    let database = memory_database();
    let proxy = proxy_and_tasks(&database);
    let a = profile(&database, "Farm 014", None, Some(&proxy));
    let b = profile(&database, "Farm 051", None, None);
    let w1 = wallet(
        &database,
        Some(&a),
        "evm",
        "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
    );
    let w2 = wallet(&database, Some(&a), "solana", "fictional-solana-address");
    let c1 = "00000000-0000-4000-8000-0000000000c1";
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d1",
        c1,
        &a,
        Some(&w1),
    );
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d2",
        c1,
        &a,
        Some(&w2),
    );
    complete(
        &database,
        "00000000-0000-4000-8000-0000000000d3",
        "00000000-0000-4000-8000-0000000000c2",
        &a,
        None,
    );
    let list = ProfileOverview::new(database).list().expect("lists");
    let first = find(&list, &a);
    assert!(first.has_proxy);
    assert_eq!((first.tasks_done, first.tasks_total), (2, 3));
    let second = find(&list, &b);
    assert!(!second.has_proxy);
    assert_eq!((second.tasks_done, second.tasks_total), (0, 3));
}

#[test]
fn groups_carry_their_counts_with_the_profiles_without_a_group() {
    let database = memory_database();
    let profiles = Profiles::new(database.clone());
    let main = profiles.create_group("Main farm").expect("creates");
    profiles.create_group("Cold storage").expect("creates");
    profile(&database, "Farm 014", Some(&main), None);
    profile(&database, "Farm 007", Some(&main), None);
    profile(&database, "Farm 051", None, None);
    let counts = ProfileOverview::new(database).groups().expect("counts");
    let pairs: Vec<(&str, u32)> = counts
        .groups
        .iter()
        .map(|g| (g.name.as_str(), g.count))
        .collect();
    assert_eq!(pairs, [("Main farm", 2), ("Cold storage", 0)]);
    assert_eq!(counts.ungrouped, 1);
    assert_eq!(counts.total, 3);
}

#[test]
fn an_empty_vault_lists_nothing() {
    let overview = ProfileOverview::new(memory_database());
    assert!(overview.list().expect("lists").is_empty());
    let counts = overview.groups().expect("counts");
    assert!(counts.groups.is_empty());
    assert_eq!((counts.ungrouped, counts.total), (0, 0));
}
