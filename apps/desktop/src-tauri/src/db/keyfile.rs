//! `vault.keys`: the key envelope outside the database (ADR 0026). The envelope is needed before the database
//! can be opened, so it cannot live inside it. Only wrapped data is stored here, never a key in the clear.
//!
//! Layout: magic `OBSYDKEY`, file version (1), number of envelopes (1 or 2), then per envelope a tag (1 = password,
//! 2 = recovery key) and 89 fixed bytes: version, Argon2id memory/iterations/lanes (u32 big endian), salt 16,
//! nonce 12, ciphertext 48. The tags come in this order only; without a recovery key the file is the K02 file.

use std::fs;
use std::io::Write;
use std::path::Path;

use crate::vault::{KdfParams, KeyEnvelope, KeySet, Sealed};

use super::error::DbError;

const MAGIC: &[u8; 8] = b"OBSYDKEY";
const FILE_VERSION: u8 = 1;
const TAG_PASSWORD: u8 = 1;
const TAG_RECOVERY: u8 = 2;
pub(super) const NONCE_LEN: usize = 12;
const WRAPPED_LEN: usize = 48;
const ENVELOPE_LEN: usize = 1 + 12 + 16 + NONCE_LEN + WRAPPED_LEN;
const HEADER_LEN: usize = MAGIC.len() + 2;

pub fn encode(keys: &KeySet) -> Vec<u8> {
    let count = 1 + usize::from(keys.recovery.is_some());
    let mut bytes = Vec::with_capacity(HEADER_LEN + count * (1 + ENVELOPE_LEN));
    bytes.extend_from_slice(MAGIC);
    bytes.push(FILE_VERSION);
    bytes.push(u8::try_from(count).expect("at most two envelopes"));
    put_envelope(&mut bytes, TAG_PASSWORD, &keys.password);
    if let Some(recovery) = &keys.recovery {
        put_envelope(&mut bytes, TAG_RECOVERY, recovery);
    }
    bytes
}

pub(super) fn put_envelope(bytes: &mut Vec<u8>, tag: u8, envelope: &KeyEnvelope) {
    bytes.push(tag);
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
}

/// A small cursor over the bytes; every read fails with `Corrupt` when the file is too short.
pub(super) struct Reader<'a>(pub(super) &'a [u8]);

impl<'a> Reader<'a> {
    pub(super) fn take(&mut self, count: usize) -> Result<&'a [u8], DbError> {
        if self.0.len() < count {
            return Err(DbError::Corrupt);
        }
        let (head, rest) = self.0.split_at(count);
        self.0 = rest;
        Ok(head)
    }

    pub(super) fn array<const N: usize>(&mut self) -> Result<[u8; N], DbError> {
        self.take(N)?.try_into().map_err(|_| DbError::Corrupt)
    }

    pub(super) fn number(&mut self) -> Result<u32, DbError> {
        Ok(u32::from_be_bytes(self.array()?))
    }

    /// One envelope, whose tag must be the expected one: the tags come in a fixed order.
    pub(super) fn envelope(&mut self, expected_tag: u8) -> Result<KeyEnvelope, DbError> {
        let [tag, version] = self.array()?;
        if tag != expected_tag {
            return Err(DbError::Corrupt);
        }
        let params = KdfParams {
            memory_kib: self.number()?,
            iterations: self.number()?,
            lanes: self.number()?,
        };
        let salt = self.array()?;
        let nonce = self.array()?;
        let ciphertext = self.take(WRAPPED_LEN)?.to_vec();
        Ok(KeyEnvelope {
            version,
            params,
            salt,
            wrapped: Sealed { nonce, ciphertext },
        })
    }
}

pub fn decode(bytes: &[u8]) -> Result<KeySet, DbError> {
    let mut reader = Reader(bytes);
    if reader.take(MAGIC.len())? != MAGIC {
        return Err(DbError::Corrupt);
    }
    let [file_version, count] = reader.array()?;
    if file_version != FILE_VERSION || !(1..=2).contains(&count) {
        return Err(DbError::Corrupt);
    }
    let password = reader.envelope(TAG_PASSWORD)?;
    let recovery = if count == 2 {
        Some(reader.envelope(TAG_RECOVERY)?)
    } else {
        None
    };
    if !reader.0.is_empty() {
        return Err(DbError::Corrupt);
    }
    Ok(KeySet { password, recovery })
}

/// Writes next to the target and renames over it: a crash leaves the old file or the new one, never half.
pub fn write(path: &Path, keys: &KeySet) -> Result<(), DbError> {
    let temporary = path.with_extension("keys.tmp");
    let result = write_whole(&temporary, &encode(keys))
        .and_then(|()| fs::rename(&temporary, path))
        .map_err(|_| DbError::Io);
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result?;
    sync_folder(path)
}

/// Deletes the key file and the temporary file a crashed write may have left; a missing file is fine.
pub fn remove(path: &Path) -> Result<(), DbError> {
    for target in [path.to_owned(), path.with_extension("keys.tmp")] {
        match fs::remove_file(&target) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err(DbError::Io),
        }
    }
    sync_folder(path)
}

pub(super) fn write_whole(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = fs::File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Makes the rename itself durable. Windows cannot open a folder as a file, and needs no such step.
pub(super) fn sync_folder(path: &Path) -> Result<(), DbError> {
    if cfg!(unix)
        && let Some(folder) = path.parent()
    {
        fs::File::open(folder)
            .and_then(|dir| dir.sync_all())
            .map_err(|_| DbError::Io)?;
    }
    Ok(())
}

pub fn read(path: &Path) -> Result<Option<KeySet>, DbError> {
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

    /// A real `vault.keys` made by K02 (fictional password, 64 KiB / 1 / 1): the format must not change for it.
    const K02_FILE: &str = "4f425359444b4559010101010000004000000001000000013b7d2c628b57f45052fc0f76691a6618549fec897a4eca2bc904e35e4a16a2fe3a0f3f63f30ffd5834368d3d0526a7e10bd4a0b15c06389079770c42e90be959cafaa9458dfbdb1133f65d5e";

    fn from_hex(text: &str) -> Vec<u8> {
        (0..text.len())
            .step_by(2)
            .map(|at| u8::from_str_radix(&text[at..at + 2], 16).expect("hex"))
            .collect()
    }

    fn envelope(seed: u8) -> KeyEnvelope {
        KeyEnvelope {
            version: 1,
            params: KdfParams {
                memory_kib: 262_144,
                iterations: 3,
                lanes: 4,
            },
            salt: [seed; 16],
            wrapped: Sealed {
                nonce: [seed + 1; 12],
                ciphertext: vec![seed + 2; 48],
            },
        }
    }

    fn password_only() -> KeySet {
        KeySet {
            password: envelope(7),
            recovery: None,
        }
    }

    fn both() -> KeySet {
        KeySet {
            password: envelope(7),
            recovery: Some(envelope(20)),
        }
    }

    #[test]
    fn a_password_envelope_survives_encoding_and_decoding() {
        let bytes = encode(&password_only());
        assert_eq!(bytes.len(), 8 + 1 + 1 + 1 + 89);
        assert!(bytes.starts_with(b"OBSYDKEY"));
        assert_eq!(decode(&bytes), Ok(password_only()));
    }

    #[test]
    fn both_envelopes_survive_encoding_and_decoding_and_the_recovery_one_has_tag_2() {
        let bytes = encode(&both());
        assert_eq!(bytes.len(), 8 + 1 + 1 + (1 + 89) * 2);
        assert_eq!(bytes[9], 2, "two envelopes");
        assert_eq!(bytes[10], 1, "the password envelope comes first");
        assert_eq!(bytes[10 + 90], 2, "then the recovery envelope");
        assert_eq!(decode(&bytes), Ok(both()));
    }

    #[test]
    fn the_file_of_k02_is_read_and_written_back_byte_for_byte() {
        let bytes = from_hex(K02_FILE);
        let keys = decode(&bytes).expect("a K02 file is readable");
        assert_eq!(keys.recovery, None);
        assert_eq!(keys.password.params.memory_kib, 64);
        assert_eq!(encode(&keys), bytes);
    }

    #[test]
    fn damaged_files_are_refused_as_corrupt() {
        let good = encode(&both());
        let mut wrong_magic = good.clone();
        wrong_magic[0] ^= 1;
        let mut wrong_version = good.clone();
        wrong_version[8] = 2;
        let mut no_envelopes = good.clone();
        no_envelopes[9] = 0;
        let mut three_envelopes = good.clone();
        three_envelopes[9] = 3;
        let mut unknown_first_tag = good.clone();
        unknown_first_tag[10] = 9;
        let mut recovery_first = good.clone();
        recovery_first[10] = 2;
        let mut password_twice = good.clone();
        password_twice[10 + 90] = 1;
        let mut unknown_second_tag = good.clone();
        unknown_second_tag[10 + 90] = 3;
        let mut one_declared_two_present = good.clone();
        one_declared_two_present[9] = 1;
        let mut two_declared_one_present = encode(&password_only());
        two_declared_one_present[9] = 2;
        let mut trailing = good.clone();
        trailing.push(0);
        let cases = [
            wrong_magic,
            wrong_version,
            no_envelopes,
            three_envelopes,
            unknown_first_tag,
            recovery_first,
            password_twice,
            unknown_second_tag,
            one_declared_two_present,
            two_declared_one_present,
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
        write(&path, &password_only()).expect("writes");
        let mut changed = both();
        changed.password.salt = [1; 16];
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
