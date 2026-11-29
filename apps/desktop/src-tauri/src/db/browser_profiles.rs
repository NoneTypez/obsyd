//! The folders of the profiles' browsers (PL03, ADR 0093): `<app data>/browser/<profile id>`, filled by the browser the
//! sidecar starts for a profile. Their cookies and sessions are not encrypted by OBSYD — the disk's own encryption
//! covers them (Q15) — so a profile's folder is deleted with the profile and a wipe deletes them all. Only a folder
//! named by a row id (a UUID, `ids.rs`) is ever removed.

use std::io;
use std::path::Path;

/// The name of the folder of the profiles' browsers in the application's data folder.
pub const BROWSER_FOLDER: &str = "browser";

fn is_row_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte),
        })
}

fn remove_folder(dir: &Path) -> io::Result<()> {
    match std::fs::remove_dir_all(dir) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        done => done,
    }
}

/// Removes the browser folder of one profile; a profile without one is no error, an id that is not a row id is.
pub fn remove_browser_profile(root: &Path, profile_id: &str) -> io::Result<()> {
    if !is_row_id(profile_id) {
        return Err(io::Error::from(io::ErrorKind::InvalidInput));
    }
    remove_folder(&root.join(profile_id))
}

/// Removes the browser folders of every profile (the vault's wipe).
pub fn remove_browser_profiles(root: &Path) -> io::Result<()> {
    remove_folder(root)
}

#[cfg(test)]
#[path = "browser_profiles_tests.rs"]
mod tests;
