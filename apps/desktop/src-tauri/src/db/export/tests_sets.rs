//! Criterion 1 of O01 for the other data sets: every row and every column on the fixture.

use super::fixture::id;
use super::registry::ExportSet;
use super::test_render::all_rows;

#[test]
fn exchange_accounts_name_a_sub_account_after_its_main_one_and_point_every_gated_column_to_one_record()
 {
    assert_eq!(
        all_rows(ExportSet::Exchanges),
        [
            "binance|Main|main|100|read trade|ok|58467|#6|#6|#6",
            "binance|Main / Sub 1|sub|101|read|down||||"
        ]
    );
}

#[test]
fn exchange_balances_list_every_asset_of_every_account_with_its_value() {
    // USDT of the main account is on its trading and its funding account (E10): one row, added up.
    assert_eq!(
        all_rows(ExportSet::ExchangeBalances),
        [
            "binance|Main|BTC|0.5|0.1|58452",
            "binance|Main|USDT|15|0|15",
            "binance|Main / Sub 1|PEPE|1000|0|"
        ]
    );
}

#[test]
fn project_volume_adds_the_valued_transactions_of_each_profile_in_the_projects_networks() {
    // Aurora has no networks: every network counts. The pending transaction and Beta (no wallet) give nothing.
    assert_eq!(
        all_rows(ExportSet::ProjectVolume),
        ["Aurora|Alpha|1|500|0.042", "Nebula|Alpha|1|500|0.042"]
    );
}

#[test]
fn deposit_addresses_name_wallet_exchange_and_account() {
    assert_eq!(
        all_rows(ExportSet::ExchangeAddresses),
        [
            "Main|binance|Main|ETH|0xdep1||api",
            "Pool|binance|Sub 1|SOL|Dep2|memo 7|csv"
        ]
    );
}

#[test]
fn projects_count_tasks_profiles_and_profiles_that_finished() {
    assert_eq!(
        all_rows(ExportSet::Projects),
        [
            "Aurora||paused|0|0|0||2026-11-02T00:00:00Z",
            "Nebula|base ethereum|active|2|2|1|claim in Q1|2026-11-12T08:00:00Z"
        ]
    );
}

#[test]
fn project_tasks_keep_their_place_plugin_and_counts() {
    assert_eq!(
        all_rows(ExportSet::ProjectTasks),
        ["Nebula|Bridge|swap|1|2|2", "Nebula|Swap||2|1|2"]
    );
}

#[test]
fn runs_hold_limits_spending_and_item_counts() {
    assert_eq!(
        all_rows(ExportSet::Runs),
        [format!(
            "{}|Nebula|swap|1.2.0|running|2|1|1|50|150|12.34|2026-11-13T19:50:00Z|",
            id(80)
        )]
    );
}

#[test]
fn run_events_name_the_item_and_its_attempts() {
    assert_eq!(
        all_rows(ExportSet::RunEvents),
        [
            format!(
                "2026-11-13T19:51:00Z|{}|info|swap|done, 1 tx|Alpha|1",
                id(80)
            ),
            format!(
                "2026-11-13T19:52:00Z|{}|error|bridge|timeout|So1ccc3|3",
                id(80)
            ),
        ]
    );
}

#[test]
fn the_audit_log_reads_act_object_and_result() {
    assert_eq!(
        all_rows(ExportSet::Audit),
        ["2026-11-13T10:00:00.000Z|reveal|wallet Main|ok"]
    );
}

#[test]
fn plugins_say_whether_they_are_on_and_where_they_are_used() {
    assert_eq!(
        all_rows(ExportSet::Plugins),
        [
            "idle|0.1.0|def456|no||",
            "swap|1.2.0|abc123|yes|network signing|Nebula"
        ]
    );
}

#[test]
fn settings_networks_sources_and_proxies_are_area_name_value_rows() {
    assert_eq!(
        all_rows(ExportSet::Settings),
        [
            "general|autolock_minutes|15|",
            "general|language|en|",
            "network|Nova.chain_id|9999|",
            "network|Nova.rpc_url|https://rpc.nova.example|",
            "network|Nova.symbol|NOVA|",
            "source|ethereum.rpc_url|https://eth.example|#7",
            "proxy|socks5://10.0.0.1:1080|main proxy|",
        ]
    );
}

#[test]
fn rates_turn_basis_points_into_a_percent() {
    assert_eq!(
        all_rows(ExportSet::Prices),
        [
            "ETH|2000|-1.25|2026-11-10T10:00:00Z",
            "USDC|1||2026-11-10T10:00:00Z"
        ]
    );
}

#[test]
fn a_snapshot_of_all_networks_says_all() {
    assert_eq!(
        all_rows(ExportSet::Snapshots),
        [
            "2026-11-13T19:00:00Z|all|3025",
            "2026-11-13T19:00:00Z|ethereum|3000"
        ]
    );
}
