//! Criterion 1 (columns) and 4 of O01 on the fixture: for every data set the chosen columns and rows are exactly
//! those in the file, "all" is every column of the reference; gated cells come from the vault only.

use zeroize::Zeroizing;

use super::build::{csv_file, preview_rows};
use super::plan::{Plan, plans};
use super::types::{ExportError, ExportRequest, SetChoice};
use crate::db::export_fixture::{self, id};
use crate::db::{ALL_SETS, ExportSet, Exports, Reading, set_def};
use crate::vault::{SecretBytes, SecretId};

fn request(set: ExportSet, rows: Option<Vec<String>>, columns: Option<&[&str]>) -> ExportRequest {
    ExportRequest {
        sets: vec![SetChoice {
            set,
            rows,
            columns: columns.map(|keys| keys.iter().map(|k| (*k).to_owned()).collect()),
            period: None,
        }],
    }
}

fn plan(set: ExportSet, rows: Option<Vec<String>>, columns: Option<&[&str]>) -> Plan {
    plans(&request(set, rows, columns))
        .expect("the request is valid")
        .remove(0)
}

/// A fictional value per secret: `value-of-<id>`.
fn fake_vault(reading: Reading, id: SecretId) -> Result<Option<SecretBytes>, ExportError> {
    let text = format!("value-of-{}-{:?}", id.0, reading);
    Ok(Some(SecretBytes::new(text.into_bytes())))
}

fn file(plan: &Plan) -> String {
    let rows = Exports::new(export_fixture::database())
        .read(plan.set, plan.ids.as_deref(), None)
        .expect("reads");
    let bytes: Zeroizing<Vec<u8>> = csv_file(plan, &rows, &mut fake_vault).expect("builds");
    String::from_utf8(bytes.to_vec())
        .expect("UTF-8")
        .trim_start_matches('\u{feff}')
        .to_owned()
}

#[test]
fn for_every_set_all_columns_give_the_full_header_of_the_reference() {
    for set in ALL_SETS {
        let keys: Vec<&str> = set_def(set).columns.iter().map(|c| c.key).collect();
        let text = file(&plan(set, None, None));
        assert_eq!(
            text.split("\r\n").next(),
            Some(keys.join(",").as_str()),
            "{set:?}"
        );
    }
}

#[test]
fn for_every_set_chosen_columns_give_exactly_them_in_the_order_of_the_set() {
    for set in ALL_SETS {
        let columns = set_def(set).columns;
        let (first, last) = (columns[0].key, columns[columns.len() - 1].key);
        let text = file(&plan(set, None, Some(&[last, first])));
        assert_eq!(
            text.split("\r\n").next(),
            Some(format!("{first},{last}").as_str()),
            "{set:?}"
        );
    }
}

#[test]
fn chosen_rows_are_exactly_those_rows() {
    let text = file(&plan(
        ExportSet::Wallets,
        Some(vec![id(12)]),
        Some(&["address", "label"]),
    ));
    assert_eq!(text, "address,label\r\nSo1ccc3,Pool\r\n");
}

#[test]
fn gated_cells_come_from_the_vault_and_multi_line_cells_are_quoted() {
    let text = file(&plan(
        ExportSet::Profiles,
        Some(vec![id(3)]),
        Some(&["name", "account_secrets", "private_keys"]),
    ));
    assert_eq!(
        text,
        "name,account_secrets,private_keys\r\nAlpha,\"\nvalue-of-4-AccountSecret\",\
         \"value-of-2-WalletKey\nvalue-of-1-WalletKey\"\r\n"
    );
}

#[test]
fn every_exchange_column_reads_its_own_part_of_one_record() {
    let text = file(&plan(
        ExportSet::Exchanges,
        Some(vec![id(50)]),
        Some(&["api_key", "api_secret", "passphrase"]),
    ));
    assert_eq!(
        text,
        "api_key,api_secret,passphrase\r\nvalue-of-6-ExchangeApiKey,value-of-6-ExchangeApiSecret,\
         value-of-6-ExchangePassphrase\r\n"
    );
}

#[test]
fn a_secret_that_is_not_text_is_written_as_hex() {
    let p = plan(
        ExportSet::Wallets,
        Some(vec![id(12)]),
        Some(&["private_key"]),
    );
    let rows = Exports::new(export_fixture::database())
        .read(p.set, p.ids.as_deref(), None)
        .expect("reads");
    let mut binary = |_: Reading, _: SecretId| Ok(Some(SecretBytes::new(vec![0x00, 0xff, 0x10])));
    let bytes = csv_file(&p, &rows, &mut binary).expect("builds");
    assert!(
        String::from_utf8(bytes.to_vec())
            .expect("UTF-8")
            .ends_with("\r\n0x00ff10\r\n")
    );
}

#[test]
fn the_preview_withholds_gated_cells_without_asking_the_vault() {
    let p = plan(ExportSet::Wallets, Some(vec![id(10)]), None);
    let rows = Exports::new(export_fixture::database())
        .read(p.set, p.ids.as_deref(), None)
        .expect("reads");
    let preview = preview_rows(&p, &rows);
    assert_eq!(preview.len(), 1);
    assert_eq!(preview[0].len(), 8);
    assert_eq!(preview[0][0].as_deref(), Some("0xaaa1"));
    assert_eq!(preview[0][7], None);
}

#[test]
fn a_request_is_checked_against_the_registry() {
    let bad = |columns: Option<&[&str]>| plans(&request(ExportSet::Wallets, None, columns)).err();
    assert_eq!(
        bad(Some(&["address", "nope"])),
        Some(ExportError::UnknownColumn)
    );
    assert_eq!(bad(Some(&[])), Some(ExportError::NothingChosen));
    assert_eq!(
        plans(&ExportRequest { sets: vec![] }).err(),
        Some(ExportError::NothingChosen)
    );
    let twice = ExportRequest {
        sets: vec![
            request(ExportSet::Prices, None, None).sets.remove(0),
            request(ExportSet::Prices, None, None).sets.remove(0),
        ],
    };
    assert_eq!(plans(&twice).err(), Some(ExportError::UnknownColumn));
}

#[test]
fn a_plan_names_its_columns_and_its_gated_columns() {
    let p = plan(
        ExportSet::Profiles,
        None,
        Some(&["private_keys", "name", "proxy_password"]),
    );
    assert_eq!(p.keys(), ["name", "proxy_password", "private_keys"]);
    assert_eq!(p.gated_keys(), ["proxy_password", "private_keys"]);
    assert!(
        plan(ExportSet::Profiles, None, Some(&["name"]))
            .gated_keys()
            .is_empty()
    );
}
