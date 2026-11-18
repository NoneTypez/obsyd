//! Criterion 1 of O01 for wallets, profiles, balances and transactions: every row and every column on the fixture,
//! and the selection of rows by id.

use super::fixture::{self, id};
use super::reader::Exports;
use super::registry::ExportSet;
use super::test_render::{all_rows, render};

#[test]
fn wallets_hold_address_network_label_profile_balances_value_update_and_the_key_id() {
    assert_eq!(
        all_rows(ExportSet::Wallets),
        [
            "0xaaa1|ethereum|Main|Alpha|ethereum ETH 1.5\nethereum USDC 2.5|3002.5|2026-11-10T11:00:00Z|#1",
            "0xbbb2|base||Alpha|base ETH 0.000000000000000001||2026-11-09T09:00:00Z|#2",
            "So1ccc3|solana|Pool|||||#3",
        ]
    );
}

#[test]
fn profiles_fold_group_proxy_accounts_wallets_progress_and_line_up_their_secrets() {
    assert_eq!(
        all_rows(ExportSet::Profiles),
        [
            "Alpha|Farm A|first, \"quoted\"|base 0xbbb2\nethereum 0xaaa1\
             |base ETH 0.000000000000000001\nethereum ETH 1.5\nethereum USDC 2.5\
             |socks5://10.0.0.1:1080|user1|#5|discord alpha#1\ntwitter @alpha|-\n#4|#2\n#1|Nebula 2/2|3002.5",
            format!("Beta{}Nebula 1/2|", "|".repeat(11)).as_str(),
        ]
    );
}

#[test]
fn balances_name_the_wallet_and_take_the_price_from_the_rates() {
    assert_eq!(
        all_rows(ExportSet::Balances),
        [
            "Main|ethereum|ETH|1.5|2000|3000",
            "Main|ethereum|USDC|2.5|1|2.5",
            "0xbbb2|base|ETH|0.000000000000000001|2000|",
        ]
    );
}

#[test]
fn transactions_keep_every_digit_of_amount_and_fee() {
    assert_eq!(
        all_rows(ExportSet::Transactions),
        [
            "Main|ethereum|0xfeed01|in|ETH|0.25|0.000021|confirmed|2026-11-05T12:00:00Z",
            "0xbbb2|base|0xfeed02|out|ETH|0.000000000000000001||pending|2026-11-06T12:00:00Z",
        ]
    );
}

#[test]
fn chosen_rows_come_back_in_the_order_of_the_set_and_unknown_ids_are_ignored() {
    let exports = Exports::new(fixture::database());
    let ids = [id(12), id(10), id(999)];
    let rows = exports
        .read(ExportSet::Wallets, Some(&ids), None)
        .expect("reads");
    let got: Vec<(String, String)> = rows
        .iter()
        .map(|row| (row.id.clone(), render(row)))
        .collect();
    assert_eq!(got.len(), 2);
    assert_eq!(got[0].0, id(10));
    assert_eq!(got[1], (id(12), "So1ccc3|solana|Pool|||||#3".to_owned()));
}

#[test]
fn a_limit_cuts_the_rows_and_the_count_sees_them_all() {
    let exports = Exports::new(fixture::database());
    assert_eq!(
        exports
            .read(ExportSet::Transactions, None, Some(1))
            .expect("reads")
            .len(),
        1
    );
    assert_eq!(exports.count(ExportSet::Wallets).expect("counts"), 3);
    assert_eq!(
        exports.count(ExportSet::ExchangeBalances).expect("counts"),
        0
    );
}

#[test]
fn an_empty_choice_of_rows_gives_no_rows() {
    let exports = Exports::new(fixture::database());
    assert!(
        exports
            .read(ExportSet::Profiles, Some(&[]), None)
            .expect("reads")
            .is_empty()
    );
}

#[test]
fn today_is_a_local_iso_date() {
    let today = Exports::new(fixture::database())
        .today()
        .expect("reads the date");
    let shape: String = today
        .chars()
        .map(|c| if c.is_ascii_digit() { '9' } else { c })
        .collect();
    assert_eq!(shape, "9999-99-99");
}
