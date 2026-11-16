//! Argon2id: the master password becomes a 32-byte key ([[0024]]).

use argon2::{Algorithm, Argon2, AssociatedData, ParamsBuilder, Version};
use zeroize::Zeroizing;

use super::error::VaultError;
use super::secret::{Key, KeyBytes};

/// Argon2id cost. Stored in the key envelope, so it can be raised later.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfParams {
    pub memory_kib: u32,
    pub iterations: u32,
    pub lanes: u32,
}

impl KdfParams {
    /// 256 MiB, 3 passes, 4 lanes: about 0.5 s on an Apple M1 Pro (release), see ADR 0024.
    pub const PRODUCTION: Self = Self {
        memory_kib: 262_144,
        iterations: 3,
        lanes: 4,
    };
    /// The floor for an envelope read from storage: weaker parameters are refused.
    pub const FLOOR: Self = Self {
        memory_kib: 65_536,
        iterations: 3,
        lanes: 1,
    };

    pub fn at_least(&self, floor: &Self) -> bool {
        self.memory_kib >= floor.memory_kib
            && self.iterations >= floor.iterations
            && self.lanes >= floor.lanes
    }
}

/// What the vault uses to create new envelopes and to accept stored ones.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfPolicy {
    pub create: KdfParams,
    pub floor: KdfParams,
}

impl KdfPolicy {
    pub const fn production() -> Self {
        Self {
            create: KdfParams::PRODUCTION,
            floor: KdfParams::FLOOR,
        }
    }

    /// A custom policy. Only tests use a cheap one; the application uses `production()`.
    pub const fn new(create: KdfParams, floor: KdfParams) -> Self {
        Self { create, floor }
    }
}

/// The general form: optional secret value and associated data exist for the RFC 9106 vector.
pub(super) fn derive_into(
    params: &KdfParams,
    secret: Option<&[u8]>,
    associated: Option<&[u8]>,
    password: &[u8],
    salt: &[u8],
    out: &mut [u8],
) -> Result<(), VaultError> {
    let mut builder = ParamsBuilder::new();
    builder
        .m_cost(params.memory_kib)
        .t_cost(params.iterations)
        .p_cost(params.lanes)
        .output_len(out.len());
    if let Some(data) = associated {
        builder.data(AssociatedData::new(data).map_err(|_| VaultError::Crypto)?);
    }
    let built = builder.build().map_err(|_| VaultError::Crypto)?;
    let argon = match secret {
        Some(key) => Argon2::new_with_secret(key, Algorithm::Argon2id, Version::V0x13, built),
        None => Ok(Argon2::new(Algorithm::Argon2id, Version::V0x13, built)),
    }
    .map_err(|_| VaultError::Crypto)?;
    argon
        .hash_password_into(password, salt, out)
        .map_err(|_| VaultError::Crypto)
}

/// Derives the key that wraps the data key. The result is wiped when dropped.
pub(super) fn derive_key(
    params: &KdfParams,
    password: &[u8],
    salt: &[u8; 16],
) -> Result<Key, VaultError> {
    let mut key = Zeroizing::new(KeyBytes([0; 32]));
    derive_into(params, None, None, password, salt, &mut key.0)?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    const CHEAP: KdfParams = KdfParams {
        memory_kib: 64,
        iterations: 1,
        lanes: 1,
    };

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn argon2id_matches_the_rfc_9106_test_vector() {
        // RFC 9106, section 5.3: password 32 x 0x01, salt 16 x 0x02, secret 8 x 0x03, associated data 12 x 0x04.
        let params = KdfParams {
            memory_kib: 32,
            iterations: 3,
            lanes: 4,
        };
        let mut tag = [0u8; 32];
        derive_into(
            &params,
            Some(&[3; 8]),
            Some(&[4; 12]),
            &[1; 32],
            &[2; 16],
            &mut tag,
        )
        .expect("the vector parameters are valid");
        assert_eq!(
            hex(&tag),
            "0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659"
        );
    }

    #[test]
    fn the_derived_key_depends_on_password_salt_and_cost() {
        let base = derive_key(&CHEAP, b"fictional-pass-1", &[5; 16]).expect("derives");
        let again = derive_key(&CHEAP, b"fictional-pass-1", &[5; 16]).expect("derives");
        let other_password = derive_key(&CHEAP, b"fictional-pass-2", &[5; 16]).expect("derives");
        let other_salt = derive_key(&CHEAP, b"fictional-pass-1", &[6; 16]).expect("derives");
        let other_cost = KdfParams {
            iterations: 2,
            ..CHEAP
        };
        let other_cost = derive_key(&other_cost, b"fictional-pass-1", &[5; 16]).expect("derives");
        assert_eq!(base.0, again.0);
        assert_ne!(base.0, other_password.0);
        assert_ne!(base.0, other_salt.0);
        assert_ne!(base.0, other_cost.0);
    }

    #[test]
    fn invalid_parameters_are_an_error_not_a_panic() {
        let broken = KdfParams {
            memory_kib: 1,
            iterations: 1,
            lanes: 1,
        };
        assert_eq!(
            derive_key(&broken, b"fictional-pass-1", &[5; 16]).map(|_| ()),
            Err(VaultError::Crypto)
        );
    }

    #[test]
    fn the_floor_refuses_weaker_parameters_and_the_production_cost_passes_it() {
        assert!(KdfParams::PRODUCTION.at_least(&KdfParams::FLOOR));
        assert!(!CHEAP.at_least(&KdfParams::FLOOR));
        let weak_memory = KdfParams {
            memory_kib: 65_535,
            ..KdfParams::PRODUCTION
        };
        assert!(!weak_memory.at_least(&KdfParams::FLOOR));
        let weak_passes = KdfParams {
            iterations: 2,
            ..KdfParams::PRODUCTION
        };
        assert!(!weak_passes.at_least(&KdfParams::FLOOR));
        assert_eq!(KdfPolicy::production().create, KdfParams::PRODUCTION);
    }

    #[test]
    fn the_derived_key_is_wiped_when_it_goes_out_of_scope() {
        let before = super::super::secret::probe::wipes();
        drop(derive_key(&CHEAP, b"fictional-pass-1", &[5; 16]).expect("derives"));
        assert_eq!(super::super::secret::probe::wipes(), before + 1);
    }
}
