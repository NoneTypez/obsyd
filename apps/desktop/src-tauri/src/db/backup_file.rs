//! The `.obsyd` backup file (ADR 0027): the container around the snapshot of the database.
//!
//! Layout: magic `OBSYDBAK`, format version (1), the envelope under the backup password (tag 3 and 89 bytes, the
//! same codec as in `vault.keys`), the MAC (32), the length of the database (u64 big endian), the database.
//! Only ciphertext and public parameters are in it; the whole file is read into memory, which is fine for a vault.

use std::ffi::OsString;
use std::fs;
use std::path::Path;

use crate::vault::BackupFile;

use super::error::DbError;
use super::keyfile::{Reader, put_envelope, sync_folder, write_whole};

const MAGIC: &[u8; 8] = b"OBSYDBAK";
const FORMAT_VERSION: u8 = 1;
const TAG_BACKUP: u8 = 3;

pub fn encode(file: &BackupFile) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(file.database.len() + 160);
    bytes.extend_from_slice(MAGIC);
    bytes.push(FORMAT_VERSION);
    put_envelope(&mut bytes, TAG_BACKUP, &file.envelope);
    bytes.extend_from_slice(&file.mac);
    bytes.extend_from_slice(&(file.database.len() as u64).to_be_bytes());
    bytes.extend_from_slice(&file.database);
    bytes
}

pub fn decode(bytes: &[u8]) -> Result<BackupFile, DbError> {
    if !bytes.starts_with(MAGIC) {
        return Err(DbError::NotABackup);
    }
    let mut reader = Reader(&bytes[MAGIC.len()..]);
    let [format] = reader.array()?;
    if format != FORMAT_VERSION {
        return Err(DbError::FutureSchema {
            found: u32::from(format),
            known: u32::from(FORMAT_VERSION),
        });
    }
    let envelope = reader.envelope(TAG_BACKUP)?;
    let mac = reader.array()?;
    let length = u64::from_be_bytes(reader.array()?);
    // The declared length must be exactly what is left: nothing is allocated from a number in the file.
    if u64::try_from(reader.0.len()).map_err(|_| DbError::Corrupt)? != length {
        return Err(DbError::Corrupt);
    }
    Ok(BackupFile {
        envelope,
        mac,
        database: reader.0.to_vec(),
    })
}

/// Writes next to the target and renames over it: a crash leaves the old file or the new one, never half.
pub fn write(path: &Path, file: &BackupFile) -> Result<(), DbError> {
    let mut name: OsString = path.as_os_str().to_owned();
    name.push(".partial");
    let temporary = Path::new(&name);
    let result = write_whole(temporary, &encode(file))
        .and_then(|()| fs::rename(temporary, path))
        .map_err(|_| DbError::Io);
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result?;
    sync_folder(path)
}

pub fn read(path: &Path) -> Result<BackupFile, DbError> {
    decode(&fs::read(path).map_err(|_| DbError::Io)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_support::TempDir;
    use crate::vault::{KdfParams, KeyEnvelope, Sealed};

    fn file() -> BackupFile {
        BackupFile {
            envelope: KeyEnvelope {
                version: 1,
                params: KdfParams {
                    memory_kib: 262_144,
                    iterations: 3,
                    lanes: 4,
                },
                salt: [7; 16],
                wrapped: Sealed {
                    nonce: [9; 12],
                    ciphertext: vec![5; 48],
                },
            },
            mac: [0xAB; 32],
            database: b"fictional database bytes".to_vec(),
        }
    }

    const ENVELOPE_END: usize = 8 + 1 + 1 + 89;

    #[test]
    fn a_backup_survives_encoding_and_decoding_and_has_the_documented_layout() {
        let bytes = encode(&file());
        assert!(bytes.starts_with(b"OBSYDBAK"));
        assert_eq!(bytes[8], 1, "format version");
        assert_eq!(bytes[9], 3, "the envelope tag");
        assert_eq!(&bytes[ENVELOPE_END..ENVELOPE_END + 32], &[0xAB; 32]);
        let length = u64::from_be_bytes(
            bytes[ENVELOPE_END + 32..ENVELOPE_END + 40]
                .try_into()
                .expect("eight bytes"),
        );
        assert_eq!(length, 24);
        assert_eq!(bytes.len(), ENVELOPE_END + 40 + 24);
        assert_eq!(decode(&bytes), Ok(file()));
    }

    #[test]
    fn what_is_not_a_backup_is_told_apart_from_a_damaged_backup() {
        for bytes in [
            Vec::new(),
            b"OBSYD".to_vec(),
            b"SQLite format 3\0 and then the rest of an ordinary database file".to_vec(),
            b"OBSYDKEY".to_vec(),
        ] {
            assert_eq!(decode(&bytes), Err(DbError::NotABackup), "{bytes:?}");
        }
    }

    #[test]
    fn a_backup_of_a_newer_format_is_refused_as_newer() {
        let mut bytes = encode(&file());
        bytes[8] = 2;
        assert_eq!(
            decode(&bytes),
            Err(DbError::FutureSchema { found: 2, known: 1 })
        );
    }

    #[test]
    fn a_cut_extended_or_inconsistent_backup_is_damaged() {
        let good = encode(&file());
        let mut absurd_length = good.clone();
        absurd_length[ENVELOPE_END + 32..ENVELOPE_END + 40]
            .copy_from_slice(&u64::MAX.to_be_bytes());
        let mut wrong_tag = good.clone();
        wrong_tag[9] = 1;
        let mut extended = good.clone();
        extended.push(0);
        for bytes in [
            good[..good.len() - 1].to_vec(),
            good[..ENVELOPE_END + 10].to_vec(),
            good[..12].to_vec(),
            absurd_length,
            wrong_tag,
            extended,
        ] {
            assert_eq!(decode(&bytes), Err(DbError::Corrupt), "{}", bytes.len());
        }
    }

    #[test]
    fn writing_replaces_the_target_whole_and_leaves_no_temporary_file() {
        let dir = TempDir::new();
        let path = dir.path().join("vault.obsyd");
        write(&path, &file()).expect("writes");
        let mut changed = file();
        changed.database = b"another fictional database".to_vec();
        write(&path, &changed).expect("replaces");
        assert_eq!(read(&path), Ok(changed));
        let names: Vec<_> = fs::read_dir(dir.path())
            .expect("lists")
            .map(|e| e.expect("entry").file_name())
            .collect();
        assert_eq!(names, ["vault.obsyd"]);
    }

    #[test]
    fn a_missing_file_is_an_io_error() {
        let dir = TempDir::new();
        assert_eq!(read(&dir.path().join("none.obsyd")), Err(DbError::Io));
    }
}
