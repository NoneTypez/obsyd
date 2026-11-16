//! `vault.keys`: the key envelope outside the database (ADR 0026). The envelope is needed before the database
//! can be opened, so it cannot live inside it. Only wrapped data is stored here, never a key in the clear.
//!
//! Layout: magic `OBSYDKEY`, file version, number of envelopes, then per envelope a tag (1 = password) and
//! 89 fixed bytes: version, Argon2id memory/iterations/lanes (u32 big endian), salt 16, nonce 12, ciphertext 48.

use std::fs;
use std::io::Write;
use std::path::Path;

use crate::vault::{KdfParams, KeyEnvelope, Sealed};

use super::error::DbError;

const MAGIC: &[u8; 8] = b"OBSYDKEY";
const FILE_VERSION: u8 = 1;
const TAG_PASSWORD: u8 = 1;
const NONCE_LEN: usize = 12;
const WRAPPED_LEN: usize = 48;
const ENVELOPE_LEN: usize = 1 + 12 + 16 + NONCE_LEN + WRAPPED_LEN;
const HEADER_LEN: usize = MAGIC.len() + 2;

pub fn encode(envelope: &KeyEnvelope) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(HEADER_LEN + 1 + ENVELOPE_LEN);
    bytes.extend_from_slice(MAGIC);
    bytes.push(FILE_VERSION);
    bytes.push(1);
    bytes.push(TAG_PASSWORD);
    bytes.push(envelope.version);
    for number in [
        envelope.params.memory_kib,
        envelope.params.iterations,
        envelope.params.lanes,
    ] {
        bytes.extend_from_slice(&number.to_be_bytes());
    }
    bytes.extend_from_slice(&envelope.salt);
    bytes.extend_from_slice(&envelope.wrapped.nonce);
    bytes.extend_from_slice(&envelope.wrapped.ciphertext);
    bytes
}

/// A small cursor over the bytes; every read fails with `Corrupt` when the file is too short.
struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, count: usize) -> Result<&'a [u8], DbError> {
        if self.0.len() < count {
            return Err(DbError::Corrupt);
        }
        let (head, rest) = self.0.split_at(count);
        self.0 = rest;
        Ok(head)
    }

    fn array<const N: usize>(&mut self) -> Result<[u8; N], DbError> {
        self.take(N)?.try_into().map_err(|_| DbError::Corrupt)
    }

    fn number(&mut self) -> Result<u32, DbError> {
        Ok(u32::from_be_bytes(self.array()?))
    }
}

pub fn decode(bytes: &[u8]) -> Result<KeyEnvelope, DbError> {
    let mut reader = Reader(bytes);
    if reader.take(MAGIC.len())? != MAGIC {
        return Err(DbError::Corrupt);
    }
    let [file_version, count, tag] = reader.array()?;
    // K02 knows one password envelope; the recovery envelope of K03 adds a tag and a count.
    if file_version != FILE_VERSION || count != 1 || tag != TAG_PASSWORD {
        return Err(DbError::Corrupt);
    }
    let [version] = reader.array()?;
    let params = KdfParams {
        memory_kib: reader.number()?,
        iterations: reader.number()?,
        lanes: reader.number()?,
    };
    let salt = reader.array()?;
    let nonce = reader.array()?;
    let ciphertext = reader.take(WRAPPED_LEN)?.to_vec();
    if !reader.0.is_empty() {
        return Err(DbError::Corrupt);
    }
    Ok(KeyEnvelope {
        version,
        params,
        salt,
        wrapped: Sealed { nonce, ciphertext },
    })
}

/// Writes next to the target and renames over it: a crash leaves the old file or the new one, never half.
pub fn write(path: &Path, envelope: &KeyEnvelope) -> Result<(), DbError> {
    let temporary = path.with_extension("keys.tmp");
    let result = write_whole(&temporary, &encode(envelope))
        .and_then(|()| fs::rename(&temporary, path))
        .map_err(|_| DbError::Io);
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result?;
    sync_folder(path)
}

fn write_whole(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = fs::File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Makes the rename itself durable. Windows cannot open a folder as a file, and needs no such step.
fn sync_folder(path: &Path) -> Result<(), DbError> {
    if cfg!(unix)
        && let Some(folder) = path.parent()
    {
        fs::File::open(folder)
            .and_then(|dir| dir.sync_all())
            .map_err(|_| DbError::Io)?;
    }
    Ok(())
}

pub fn read(path: &Path) -> Result<Option<KeyEnvelope>, DbError> {
    match fs::read(path) {
        Ok(bytes) => decode(&bytes).map(Some),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err(DbError::Io),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_support::TempDir;

    fn envelope() -> KeyEnvelope {
        KeyEnvelope {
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
        }
    }

    #[test]
    fn an_envelope_survives_encoding_and_decoding() {
        let bytes = encode(&envelope());
        assert_eq!(bytes.len(), 8 + 1 + 1 + 1 + 89);
        assert!(bytes.starts_with(b"OBSYDKEY"));
        assert_eq!(decode(&bytes), Ok(envelope()));
    }

    #[test]
    fn damaged_files_are_refused_as_corrupt() {
        let good = encode(&envelope());
        let mut wrong_magic = good.clone();
        wrong_magic[0] ^= 1;
        let mut wrong_version = good.clone();
        wrong_version[8] = 2;
        let mut two_envelopes = good.clone();
        two_envelopes[9] = 2;
        let mut unknown_tag = good.clone();
        unknown_tag[10] = 9;
        let mut trailing = good.clone();
        trailing.push(0);
        let cases = [
            wrong_magic,
            wrong_version,
            two_envelopes,
            unknown_tag,
            trailing,
            good[..good.len() - 1].to_vec(),
            Vec::new(),
        ];
        for bytes in cases {
            assert_eq!(decode(&bytes), Err(DbError::Corrupt), "{bytes:?}");
        }
    }

    #[test]
    fn writing_replaces_the_old_file_whole_and_leaves_no_temporary_file() {
        let dir = TempDir::new();
        let path = dir.path().join("vault.keys");
        assert_eq!(read(&path), Ok(None));
        write(&path, &envelope()).expect("writes");
        let mut changed = envelope();
        changed.salt = [1; 16];
        write(&path, &changed).expect("replaces");
        assert_eq!(read(&path), Ok(Some(changed)));
        let names: Vec<_> = std::fs::read_dir(dir.path())
            .expect("lists")
            .map(|e| e.expect("entry").file_name())
            .collect();
        assert_eq!(names, ["vault.keys"]);
    }

    #[test]
    fn a_damaged_file_on_disk_is_corrupt_not_missing() {
        let dir = TempDir::new();
        let path = dir.path().join("vault.keys");
        std::fs::write(&path, b"not a key file").expect("writes");
        assert_eq!(read(&path), Err(DbError::Corrupt));
    }
}
