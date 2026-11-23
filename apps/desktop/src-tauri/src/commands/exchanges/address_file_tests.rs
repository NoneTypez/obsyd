//! The CSV file of deposit addresses stays in the core (E05): the window learns its name and its rows only.

use super::address_file::{PickedAddressFile, pick_with, read_picked};
use super::*;
use crate::commands::test_fixture::opened;

#[test]
fn a_chosen_file_tells_its_name_and_rows_without_the_header() {
    let fixture = opened();
    let path = fixture.dir().join("binance-deposit-addresses.csv");
    std::fs::write(
        &path,
        "wallet,account,network,address,memo\r\nA,B,evm:1,0x1\r\n\r\nC,D,ton,UQ\r\n",
    )
    .expect("writes");
    let picked = PickedAddressFile::default();
    let info = pick_with(&picked, Some(path))
        .expect("reads")
        .expect("chosen");
    assert_eq!(
        (info.name.as_str(), info.lines),
        ("binance-deposit-addresses.csv", 2)
    );
    assert!(
        read_picked(&picked)
            .expect("reads again")
            .contains("C,D,ton")
    );
    picked.forget();
    assert_eq!(
        read_picked(&picked).err(),
        Some(ExchangeError::FileUnreadable)
    );
}

#[test]
fn a_closed_dialog_changes_nothing_and_a_large_or_missing_file_is_refused() {
    let fixture = opened();
    let picked = PickedAddressFile::default();
    assert_eq!(pick_with(&picked, None), Ok(None));
    let large = fixture.dir().join("large.csv");
    std::fs::write(&large, vec![b'a'; 1024 * 1024 + 1]).expect("writes");
    assert_eq!(
        pick_with(&picked, Some(large)),
        Err(ExchangeError::FileUnreadable)
    );
    assert_eq!(
        pick_with(&picked, Some(fixture.dir().join("gone.csv"))),
        Err(ExchangeError::FileUnreadable)
    );
    assert_eq!(
        read_picked(&picked).err(),
        Some(ExchangeError::FileUnreadable)
    );
}
