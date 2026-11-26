//! Several sets into a folder, the place checks, the preview and the list of sets on a real vault.

use super::place::PickedExport;
use super::run::{preview_with, sets_with, today_with};
use super::test_seed::{KEY, choice, export, place, seeded, with_key};
use super::types::{ExportError, ExportRequest};
use crate::commands::test_fixture::PASSWORD;
use crate::db::ExportSet;
use crate::vault::VaultError;

fn two_sets() -> ExportRequest {
    ExportRequest {
        sets: vec![
            choice(ExportSet::Wallets, None),
            choice(ExportSet::Prices, None),
        ],
    }
}

#[test]
fn several_sets_go_to_a_new_dated_folder_with_one_file_each_and_a_second_run_gets_a_new_folder() {
    let fixture = seeded();
    let today = fixture
        .call(|v| today_with(v).map_err(|_| crate::vault::VaultError::Storage))
        .0
        .expect("date");
    let open = ExportRequest {
        sets: vec![
            choice(ExportSet::Wallets, Some(&["address"])),
            choice(ExportSet::Prices, None),
        ],
    };
    let (first, _) = export(&fixture, &place(fixture.dir(), true), &open, None, None);
    let report = first.expect("exports");
    assert_eq!(
        (report.name.clone(), report.files, report.rows),
        (format!("obsyd-export-{today}"), 2, 1)
    );
    let folder = fixture.dir().join(&report.name);
    assert!(folder.join(format!("obsyd-wallets-{today}.csv")).is_file());
    assert_eq!(
        std::fs::read_to_string(folder.join(format!("obsyd-prices-{today}.csv"))).expect("written"),
        "\u{feff}token,price_usd,change_24h,updated\r\n"
    );
    let (second, _) = export(&fixture, &place(fixture.dir(), true), &open, None, None);
    assert_eq!(
        second.expect("exports").name,
        format!("obsyd-export-{today}-2")
    );
}

#[test]
fn the_place_must_fit_the_number_of_sets() {
    let fixture = seeded();
    let (file_for_two, _) = export(
        &fixture,
        &place(&fixture.dir().join("x.csv"), false),
        &two_sets(),
        None,
        None,
    );
    assert_eq!(file_for_two, Err(ExportError::PlaceMismatch));
    let (folder_for_one, _) = export(
        &fixture,
        &place(fixture.dir(), true),
        &with_key(),
        Some(PASSWORD),
        Some("EXPORT"),
    );
    assert_eq!(folder_for_one, Err(ExportError::PlaceMismatch));
    let (none, _) = export(
        &fixture,
        &PickedExport::default(),
        &with_key(),
        Some(PASSWORD),
        Some("EXPORT"),
    );
    assert_eq!(none, Err(ExportError::NoPlace));
}

#[test]
fn the_preview_shows_open_cells_withholds_gated_ones_and_needs_no_password() {
    let fixture = seeded();
    let (result, _) = fixture.call(|v| Ok(preview_with(v, &with_key())));
    let preview = result.expect("runs").expect("previews");
    assert_eq!(preview.len(), 1);
    assert_eq!(preview[0].columns, ["address", "private_key"]);
    assert_eq!(preview[0].rows, [vec![Some("0xfeed".to_owned()), None]]);
    assert_eq!(preview[0].total, 1);
    let json = serde_json::to_string(&preview).expect("serializes");
    assert!(!json.contains(KEY) && !format!("{preview:?}").contains(KEY));
}

#[test]
fn the_list_of_sets_counts_rows_and_marks_gated_columns() {
    let fixture = seeded();
    let sets = fixture
        .call(|v| sets_with(v).map_err(|_| crate::vault::VaultError::Storage))
        .0
        .expect("lists");
    assert_eq!(sets.len(), 17);
    assert_eq!((sets[0].set, sets[0].rows), (ExportSet::Wallets, 1));
    let gated: Vec<&str> = sets[0]
        .columns
        .iter()
        .filter(|c| c.gated)
        .map(|c| c.key.as_str())
        .collect();
    assert_eq!(gated, ["private_key"]);
}

#[test]
fn a_locked_vault_lists_previews_and_exports_nothing() {
    let fixture = seeded();
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    let (sets, _) = fixture.call(|v| Ok(sets_with(v)));
    assert_eq!(sets.expect("runs").err(), Some(ExportError::Locked));
    let (preview, _) = fixture.call(|v| Ok(preview_with(v, &with_key())));
    assert_eq!(preview.expect("runs").err(), Some(ExportError::Locked));
    let file = fixture.dir().join("out.csv");
    let (result, _) = export(
        &fixture,
        &place(&file, false),
        &with_key(),
        Some(PASSWORD),
        Some("EXPORT"),
    );
    assert_eq!(result, Err(ExportError::Locked));
    assert!(!file.exists());
}

#[test]
fn an_account_token_is_exported_like_a_password() {
    use crate::commands::{
        NewAccountRequest, NewProfileRequest, add_account_with, create_profile_with,
    };
    // check:secrets-allow: a fictional token of the test
    const TOKEN: &str = "fictional-discord-token-01";
    let fixture = seeded();
    fixture
        .call(|v| {
            let profile = NewProfileRequest {
                name: "Farm 014".to_owned(),
                group_id: None,
                proxy_id: None,
                notes: String::new(),
            };
            let id = create_profile_with(v, &profile).map_err(|_| VaultError::Storage)?;
            let account = NewAccountRequest {
                profile_id: id,
                kind: "discord".to_owned(),
                login: "farm014#2210".to_owned(),
                secret: Some(TOKEN.to_owned()),
            };
            add_account_with(v, account).map_err(|_| VaultError::Storage)
        })
        .0
        .expect("adds an account with a token");
    let file = fixture.dir().join("profiles.csv");
    let picked = place(&file, false);
    let request = ExportRequest {
        sets: vec![choice(
            ExportSet::Profiles,
            Some(&["name", "account_secrets"]),
        )],
    };
    let (result, _) = export(&fixture, &picked, &request, Some(PASSWORD), Some("EXPORT"));
    result.expect("exports");
    let text = std::fs::read_to_string(&file).expect("the file is written");
    assert!(text.contains(TOKEN), "{text}");
}
