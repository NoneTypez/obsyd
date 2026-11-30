//! A real vault with one wallet whose fictional key is stored by the vault, and helpers to run the export flows.

use std::path::Path;

use super::place::{PickedExport, pick_with};
use super::run::export_with;
use super::types::{ExportError, ExportReport, ExportRequest, SetChoice};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{ActivityEntry, ActivityLog, ExportSet, NewWallet, WalletOrigin, Wallets};
use crate::vault::{SecretBytes, SecretKind, VaultError, VaultEvent};

pub const KEY: &str = "fictional-private-key-0001";

/// An open vault with one wallet (`0xfeed`, label `Main`) and its key.
pub fn seeded() -> Fixture {
    let fixture = opened();
    fixture
        .call(|v| {
            let id = v.put(
                SecretKind::PrivateKey,
                SecretBytes::new(KEY.as_bytes().to_vec()),
            )?;
            Wallets::new(v.store_mut().database())
                .insert(NewWallet {
                    profile_id: None,
                    chain_key: "ethereum".to_owned(),
                    address: "0xfeed".to_owned(),
                    secret_id: id,
                    origin: WalletOrigin::Generated,
                    label: "Main".to_owned(),
                })
                .map_err(|_| VaultError::Storage)
        })
        .0
        .expect("seeds");
    fixture
}

pub fn choice(set: ExportSet, columns: Option<&[&str]>) -> SetChoice {
    SetChoice {
        set,
        rows: None,
        columns: columns.map(|keys| keys.iter().map(|k| (*k).to_owned()).collect()),
        period: None,
    }
}

/// Address and private key of every wallet.
pub fn with_key() -> ExportRequest {
    ExportRequest {
        sets: vec![choice(
            ExportSet::Wallets,
            Some(&["address", "private_key"]),
        )],
    }
}

/// A place chosen as if by the dialog: a file, or a folder for several sets.
pub fn place(path: &Path, folder: bool) -> PickedExport {
    let picked = PickedExport::default();
    pick_with(&picked, Some(path.to_path_buf()), folder, "2026-11-18");
    picked
}

pub fn export(
    fixture: &Fixture,
    picked: &PickedExport,
    request: &ExportRequest,
    password: Option<&str>,
    word: Option<&str>,
) -> (Result<ExportReport, ExportError>, Vec<VaultEvent>) {
    let (outer, events) = fixture.call(|v| {
        Ok(export_with(
            v,
            picked,
            request,
            password.map(str::to_owned),
            word.map(str::to_owned),
        ))
    });
    (outer.expect("the vault call runs"), events)
}

pub fn audit(fixture: &Fixture) -> Vec<ActivityEntry> {
    fixture
        .call(|v| {
            ActivityLog::new(v.store_mut().database())
                .recent(50)
                .map_err(|_| VaultError::Storage)
        })
        .0
        .expect("reads the audit log")
}
