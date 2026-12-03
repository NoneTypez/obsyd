//! The dashboard overview (B03, ADR 0105): wallet count, wallets with an unpriced balance, the top by exact value
//! and the steps of «Get started».

use super::test_support::{add_secret, memory_database};
use super::{
    BalanceUpdate, Balances, DashboardOverview, Database, NewProfile, NewWallet, Portfolio,
    PriceUpdate, Prices, Profiles, TOP_WALLETS, WalletOrigin, Wallets,
};

const AT: &str = "2026-11-19T11:00:00Z";

fn wallet(database: &Database, n: usize) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: format!("0x{n:040x}"),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: format!("Farm {n:03}"),
        })
        .expect("adds a wallet")
}

fn held(wallet_id: &str, asset: &str, raw: &str) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals: 0,
        keep_zero: true,
    }
}

fn value(database: &Database, rows: &[BalanceUpdate]) {
    Balances::new(database.clone())
        .write(rows, AT)
        .expect("writes balances");
    Prices::new(database.clone())
        .write(
            &[PriceUpdate {
                asset: "ETH".to_owned(),
                usd_raw: "1".to_owned(),
                usd_decimals: 0,
                change_24h_bp: None,
            }],
            AT,
        )
        .expect("writes a price");
    Portfolio::new(database.clone())
        .revalue(&[("evm:1".to_owned(), "ETH".to_owned())])
        .expect("values the balances");
}

fn sql(database: &Database, statement: &str) {
    database
        .with(|conn| Ok(conn.execute_batch(statement)?))
        .expect("runs the statement");
}

#[test]
fn an_empty_vault_has_nothing_and_no_step_done() {
    let summary = DashboardOverview::new(memory_database())
        .read()
        .expect("reads");
    assert_eq!(summary.wallets, 0);
    assert_eq!(summary.unpriced, 0);
    assert!(summary.top.is_empty());
    assert!(!summary.setup.profile && !summary.setup.keys);
    assert!(!summary.setup.sources && !summary.setup.backup);
}

#[test]
fn the_top_lists_valued_wallets_by_exact_value_and_keeps_the_order_made_on_a_tie() {
    let database = memory_database();
    let ids: Vec<String> = (0..4).map(|n| wallet(&database, n)).collect();
    // 9 < 10 < 100 as numbers, though not as text; wallet 3 has no balance.
    value(
        &database,
        &[
            held(&ids[0], "ETH", "9"),
            held(&ids[1], "ETH", "100"),
            held(&ids[2], "ETH", "10"),
        ],
    );
    let tie = wallet(&database, 4);
    value(&database, &[held(&tie, "ETH", "10")]);
    let summary = DashboardOverview::new(database).read().expect("reads");
    let top: Vec<&str> = summary.top.iter().map(|w| w.id.as_str()).collect();
    assert_eq!(top, [&ids[1], &ids[2], &tie, &ids[0]].map(String::as_str));
    assert_eq!(summary.wallets, 5);
}

#[test]
fn the_top_stops_at_its_limit() {
    let database = memory_database();
    let rows: Vec<BalanceUpdate> = (0..TOP_WALLETS + 3)
        .map(|n| held(&wallet(&database, n), "ETH", &(n + 1).to_string()))
        .collect();
    value(&database, &rows);
    let summary = DashboardOverview::new(database).read().expect("reads");
    assert_eq!(summary.top.len(), TOP_WALLETS);
    assert_eq!(summary.top[0].label, format!("Farm {:03}", TOP_WALLETS + 2));
}

#[test]
fn a_wallet_with_a_shown_unpriced_balance_is_counted_once() {
    let database = memory_database();
    let [a, b, c, d] = [0, 1, 2, 3].map(|n| wallet(&database, n));
    value(
        &database,
        &[
            held(&a, "0xUnlisted", "5"),
            held(&a, "0xOther", "7"),
            held(&b, "0xUnlisted", "0"),
            held(&c, "ETH", "3"),
            held(&d, "0xSpam", "9"),
        ],
    );
    // A found token without a price that the wallet never sent is spam by the N09 rule: hidden, not counted.
    sql(
        &database,
        "INSERT INTO token_meta (id, chain_key, token, symbol, decimals, found_at) VALUES \
         ('00000000-0000-0000-0000-000000000001', 'evm:1', '0xSpam', 'SPAM', 0, '2026-11-19T11:00:00Z')",
    );
    let summary = DashboardOverview::new(database).read().expect("reads");
    assert_eq!(summary.unpriced, 1);
}

#[test]
fn the_steps_follow_what_the_vault_holds() {
    let database = memory_database();
    Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("adds a profile");
    wallet(&database, 1);
    sql(
        &database,
        "INSERT INTO chain_sources (id, chain_key, rpc_url) VALUES \
         ('00000000-0000-0000-0000-000000000002', 'evm:1', 'https://rpc.example.org'); \
         INSERT INTO activity_log (id, category, action) VALUES \
         ('00000000-0000-0000-0000-000000000003', 'vault', 'backup_export')",
    );
    let setup = DashboardOverview::new(database)
        .read()
        .expect("reads")
        .setup;
    assert!(setup.profile && setup.keys && setup.sources && setup.backup);
}
