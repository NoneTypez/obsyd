//! Deposit addresses from a CSV file (E05, ADR 0063): `wallet, account, network, address, memo`, one row per
//! wallet, read by the core. The report names refused rows by their physical line and a reason, never by their
//! text; nothing is written unless the whole file was read; an address of another wallet is refused (`shared`).

use std::sync::atomic::AtomicBool;

use super::address_csv::{CsvReason, import_csv_with};
use super::addresses::{AddressSource, list_addresses_with};
use super::addresses_tests::{EVM_A, account, wallet};
use super::manage_tests::audit;
use super::*;
use crate::commands::test_fixture::{Fixture, opened};

const EVM_B: &str = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
const EVM_C: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";
const TON: &str = "UQCUp64SJJ505dIdcgHDG1oD8JKMLXpQzu5W6lLFdQGtA8kY";

struct Bench {
    fixture: Fixture,
}

fn bench() -> Bench {
    let fixture = opened();
    let main = account(&fixture, "binance", None, "Main account");
    account(&fixture, "binance", Some(&main), "Farm 040 deposit");
    account(&fixture, "binance", Some(&main), "Farm 022 deposit");
    wallet(
        &fixture,
        "evm",
        "0x0000000000000000000000000000000000000A01",
        "Farm 040 · EVM",
    );
    wallet(
        &fixture,
        "evm",
        "0x0000000000000000000000000000000000000a02",
        "Farm 022 · EVM",
    );
    wallet(
        &fixture,
        "ton",
        "UQBx2Yz6K6jt5-LHl8nPWHjAhlHNsd41eBPLmrSSCaurFR02",
        "Farm 031 · TON",
    );
    wallet(
        &fixture,
        "evm",
        "0x0000000000000000000000000000000000000a03",
        "Twin",
    );
    wallet(
        &fixture,
        "evm",
        "0x0000000000000000000000000000000000000a04",
        "Twin",
    );
    Bench { fixture }
}

fn import(b: &Bench, text: &str) -> Result<super::address_csv::CsvReport, ExchangeError> {
    let mut seen = Vec::new();
    let report = import_csv_with(
        &b.fixture,
        "binance",
        text,
        &AtomicBool::new(false),
        &mut |done, total| {
            seen.push((done, total));
        },
    )
    .0;
    if let Some(&(done, total)) = seen.last() {
        assert_eq!(done, total, "the last progress is the whole file");
    }
    report
}

#[test]
fn rows_are_read_by_wallet_label_or_address_account_label_or_uid_and_network_key_or_name() {
    let b = bench();
    let text = format!(
        "\u{feff}wallet,account,network,address,memo\r\n\
         Farm 040 · EVM,Farm 040 deposit,evm:42161,{},\r\n\
         0x0000000000000000000000000000000000000a02,uid-Farm 022 deposit,Arbitrum,{EVM_B}\r\n\
         \r\n\
         \"Farm 031 · TON\",Main account,ton,{TON},\" 5092841 \"\r\n",
        EVM_A.to_lowercase()
    );
    let report = import(&b, &text).expect("imports");
    assert_eq!((report.accepted, report.refused.len()), (3, 0));
    let list = list_addresses_with(&b.fixture, "binance").0.expect("lists");
    assert_eq!(list.rows.len(), 3);
    assert!(
        list.rows
            .iter()
            .all(|row| row.source == Some(AddressSource::Csv))
    );
    assert_eq!(list.rows[0].address.as_deref(), Some(EVM_A));
    assert_eq!(list.rows[2].memo.as_deref(), Some("5092841"));
    assert_eq!(
        audit(&b.fixture)[0],
        (
            "address_import".to_owned(),
            "exchange=binance; accepted=3; refused=0".to_owned()
        )
    );
}

#[test]
fn refused_rows_name_their_physical_line_and_reason() {
    let b = bench();
    let text = format!(
        "Farm 040 · EVM,Farm 040 deposit,evm:1,{EVM_A}\n\
         Farm 040 · EVM,Farm 040 deposit,evm:1,{EVM_B}\n\
         Farm 022 · EVM,Farm 022 deposit,evm:1,{EVM_A}\n\
         Nobody,Farm 022 deposit,evm:1,{EVM_C}\n\
         Twin,Farm 022 deposit,evm:1,{EVM_C}\n\
         Farm 022 · EVM,No such account,evm:1,{EVM_C}\n\
         Farm 022 · EVM,Farm 022 deposit,solana,{EVM_C}\n\
         Farm 022 · EVM,Farm 022 deposit,evm:1,0x12\n\
         just one field\n\
         Farm 022 · EVM,Farm 022 deposit,evm:1,{EVM_C}\n"
    );
    let report = import(&b, &text).expect("imports");
    let refused: Vec<(u32, CsvReason)> =
        report.refused.iter().map(|r| (r.line, r.reason)).collect();
    assert_eq!(
        refused,
        vec![
            (2, CsvReason::Duplicate),
            (3, CsvReason::Duplicate),
            (4, CsvReason::UnknownWallet),
            (5, CsvReason::UnknownWallet),
            (6, CsvReason::Format),
            (7, CsvReason::Format),
            (8, CsvReason::Format),
            (9, CsvReason::Format),
        ]
    );
    assert_eq!(report.accepted, 2);
}

#[test]
fn an_address_already_bound_to_another_wallet_is_refused_as_shared() {
    let b = bench();
    let first = format!("Farm 040 · EVM,Farm 040 deposit,evm:1,{EVM_A}\n");
    assert_eq!(import(&b, &first).expect("imports").accepted, 1);
    let second = format!("Farm 022 · EVM,Farm 022 deposit,evm:1,{EVM_A}\n");
    let report = import(&b, &second).expect("imports");
    assert_eq!(report.accepted, 0);
    assert_eq!(report.refused[0].reason, CsvReason::Shared);
    assert_eq!(
        list_addresses_with(&b.fixture, "binance")
            .0
            .expect("lists")
            .rows
            .len(),
        1
    );
}

#[test]
fn an_empty_address_binds_the_wallet_to_wait_for_one() {
    let b = bench();
    let report = import(&b, "Farm 040 · EVM,Farm 040 deposit,evm:1,,\n").expect("imports");
    assert_eq!(report.accepted, 1);
    let row = list_addresses_with(&b.fixture, "binance")
        .0
        .expect("lists")
        .rows
        .remove(0);
    assert_eq!(
        (row.address, row.source, row.account.as_str()),
        (None, None, "Farm 040 deposit")
    );
}

#[test]
fn a_cancelled_import_writes_nothing() {
    let b = bench();
    let text = format!("Farm 040 · EVM,Farm 040 deposit,evm:1,{EVM_A}\n");
    let result = import_csv_with(
        &b.fixture,
        "binance",
        &text,
        &AtomicBool::new(true),
        &mut |_, _| {},
    )
    .0;
    assert_eq!(result.err(), Some(ExchangeError::Cancelled));
    assert!(
        list_addresses_with(&b.fixture, "binance")
            .0
            .expect("lists")
            .rows
            .is_empty()
    );
}
