//! O02 through the real export: «Export everything» writes all 17 data sets into one dated folder, a file a set with
//! the header of its set (criterion 1), and the exchange accounts leave in part — the chosen rows, the chosen
//! columns, the API secret only after the master password and the word (criterion 2).

use zeroize::Zeroizing;

use super::place::file_name;
use super::run::{sets_with, today_with};
use super::test_seed::{audit, choice, export, place, seeded};
use super::types::{ExportError, ExportRequest, SetChoice};
use crate::commands::exchanges::{ConnectExchange, connect_with};
use crate::commands::test_fixture::{Fixture, PASSWORD};
use crate::db::{ALL_SETS, ExportSet};
use crate::vault::VaultError;

// check:secrets-allow: fictional secrets of the test
const SECRET_A: &str = "fictional-api-secret-a";
// check:secrets-allow: fictional secrets of the test
const SECRET_B: &str = "fictional-api-secret-b";

fn connect(fixture: &Fixture, exchange: &str, secret: &str) -> String {
    let request = ConnectExchange {
        exchange: exchange.to_owned(),
        label: format!("Main {exchange}"),
        api_key: format!("key-{exchange}"),
        secret: Zeroizing::new(secret.to_owned()),
        passphrase: None,
    };
    connect_with(fixture, request).0.expect("connects")
}

fn today(fixture: &Fixture) -> String {
    fixture
        .call(|v| today_with(v).map_err(|_| VaultError::Storage))
        .0
        .expect("date")
}

#[test]
fn everything_goes_to_one_dated_folder_with_a_file_and_the_header_of_every_set() {
    let fixture = seeded();
    connect(&fixture, "binance", SECRET_A);
    let infos = fixture
        .call(|v| sets_with(v).map_err(|_| VaultError::Storage))
        .0
        .expect("lists");
    let everything = ExportRequest {
        sets: ALL_SETS.iter().map(|set| choice(*set, None)).collect(),
    };
    let picked = place(fixture.dir(), true);
    let (refused, _) = export(&fixture, &picked, &everything, None, None);
    assert_eq!(refused, Err(ExportError::ConfirmationRequired));
    let (result, _) = export(
        &fixture,
        &picked,
        &everything,
        Some(PASSWORD),
        Some("EXPORT"),
    );
    let report = result.expect("exports everything");
    let date = today(&fixture);
    assert_eq!(
        (report.name.clone(), report.files),
        (format!("obsyd-export-{date}"), 17)
    );
    let folder = fixture.dir().join(&report.name);
    assert_eq!(std::fs::read_dir(&folder).expect("a folder").count(), 17);
    for info in infos {
        let text =
            std::fs::read_to_string(folder.join(file_name(info.set, &date))).expect("a file");
        let header: Vec<&str> = info.columns.iter().map(|c| c.key.as_str()).collect();
        let first = text
            .trim_start_matches('\u{feff}')
            .split("\r\n")
            .next()
            .unwrap_or("");
        assert_eq!(first, header.join(","), "{:?}", info.set);
    }
}

fn accounts(rows: Vec<String>, columns: &[&str]) -> ExportRequest {
    let SetChoice {
        set,
        columns,
        period,
        ..
    } = choice(ExportSet::Exchanges, Some(columns));
    ExportRequest {
        sets: vec![SetChoice {
            set,
            rows: Some(rows),
            columns,
            period,
        }],
    }
}

#[test]
fn exchange_accounts_leave_in_part_and_their_secret_only_after_the_password_and_the_word() {
    let fixture = seeded();
    let chosen = connect(&fixture, "binance", SECRET_A);
    connect(&fixture, "bybit", SECRET_B);
    let file = fixture.dir().join("accounts.csv");
    let picked = || place(&file, false);
    let open = accounts(vec![chosen.clone()], &["exchange", "account"]);
    let (result, _) = export(&fixture, &picked(), &open, None, None);
    assert_eq!(result.expect("exports").rows, 1);
    let text = std::fs::read_to_string(&file).expect("written");
    assert_eq!(text, "\u{feff}exchange,account\r\nbinance,Main binance\r\n");

    let gated = accounts(vec![chosen], &["account", "api_secret"]);
    for (password, word) in [(None, None), (Some(PASSWORD), None), (None, Some("EXPORT"))] {
        let (refused, _) = export(&fixture, &picked(), &gated, password, word);
        assert_eq!(refused, Err(ExportError::ConfirmationRequired));
    }
    let (result, _) = export(&fixture, &picked(), &gated, Some(PASSWORD), Some("EXPORT"));
    assert_eq!(result.expect("exports").gated_columns, 1);
    let text = std::fs::read_to_string(&file).expect("written");
    assert_eq!(
        text,
        format!("\u{feff}account,api_secret\r\nMain binance,{SECRET_A}\r\n")
    );
    assert!(
        !text.contains(SECRET_B),
        "the other account's secret stays in the vault"
    );
    let log = format!("{:?}", audit(&fixture));
    assert!(
        !log.contains(SECRET_A) && !log.contains(SECRET_B),
        "no secret in the audit log"
    );
}
