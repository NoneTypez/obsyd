//! The unlocked state: the data key in memory, the idle timer and the active reveals.

use serde::Serialize;
use specta::Type;

use super::error::VaultError;
use super::recovery_key::RecoveryKey;
use super::secret::{Key, SecretId, SecretKind};

pub const MIN_AUTO_LOCK_MINUTES: u32 = 5;
pub const MAX_AUTO_LOCK_MINUTES: u32 = 120;
pub const DEFAULT_AUTO_LOCK_MINUTES: u32 = 15;
/// How long a revealed API secret stays visible ([[0020]]).
pub const REVEAL_VISIBLE_MS: u32 = 20_000;
/// How long a wallet key or seed stays visible: the 30 seconds the screen promises (`wl.key.body`, ADR 0046).
pub const KEY_REVEAL_VISIBLE_MS: u32 = 30_000;

/// The visible time of a revealed secret by its kind.
pub fn reveal_visible_ms(kind: SecretKind) -> u32 {
    match kind {
        SecretKind::PrivateKey | SecretKind::Seed => KEY_REVEAL_VISIBLE_MS,
        _ => REVEAL_VISIBLE_MS,
    }
}

/// The idle time after which the vault locks itself: 5 minutes to 2 hours. There is no "never" ([[0020]]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AutoLockMinutes(u32);

impl AutoLockMinutes {
    pub fn new(minutes: u32) -> Result<Self, VaultError> {
        if (MIN_AUTO_LOCK_MINUTES..=MAX_AUTO_LOCK_MINUTES).contains(&minutes) {
            Ok(Self(minutes))
        } else {
            Err(VaultError::AutoLockOutOfRange)
        }
    }

    pub fn minutes(self) -> u32 {
        self.0
    }

    pub fn millis(self) -> u64 {
        u64::from(self.0) * 60_000
    }
}

impl Default for AutoLockMinutes {
    fn default() -> Self {
        Self(DEFAULT_AUTO_LOCK_MINUTES)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum VaultState {
    Uninitialized,
    Locked,
    Unlocked,
}

/// What the vault tells the outside world. No variant carries a secret.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VaultEvent {
    StateChanged(VaultState),
    /// The visible time of a revealed secret ran out, or the vault locked.
    RevealExpired(SecretId),
}

/// The data key, the time of the last activity and the just-issued recovery key of the first-run step (ADR 0030).
/// Dropping it wipes both keys.
pub(super) struct Session {
    pub data_key: Key,
    pub last_activity_ms: u64,
    pub held_recovery: Option<RecoveryKey>,
}

impl Session {
    /// Idle for too long, or the clock went backwards (then the vault locks: the safe direction).
    pub fn is_expired(&self, now_ms: u64, auto_lock: AutoLockMinutes) -> bool {
        now_ms < self.last_activity_ms || now_ms - self.last_activity_ms >= auto_lock.millis()
    }
}

#[derive(Debug, Clone, Copy)]
pub(super) struct ActiveReveal {
    pub id: SecretId,
    pub until_ms: u64,
}

#[cfg(test)]
mod tests {
    use zeroize::Zeroizing;

    use super::*;
    use crate::vault::secret::KeyBytes;

    fn session(last: u64) -> Session {
        Session {
            data_key: Zeroizing::new(KeyBytes([1; 32])),
            last_activity_ms: last,
            held_recovery: None,
        }
    }

    #[test]
    fn auto_lock_accepts_five_minutes_to_two_hours_and_nothing_else() {
        assert_eq!(AutoLockMinutes::new(5).map(AutoLockMinutes::minutes), Ok(5));
        assert_eq!(
            AutoLockMinutes::new(120).map(AutoLockMinutes::minutes),
            Ok(120)
        );
        for bad in [0, 4, 121, u32::MAX] {
            assert_eq!(
                AutoLockMinutes::new(bad),
                Err(VaultError::AutoLockOutOfRange)
            );
        }
        assert_eq!(AutoLockMinutes::default().minutes(), 15);
        assert_eq!(AutoLockMinutes::default().millis(), 900_000);
    }

    #[test]
    fn a_session_expires_exactly_at_the_deadline_and_when_the_clock_goes_back() {
        let auto = AutoLockMinutes::default();
        let open = session(1_000);
        assert!(!open.is_expired(1_000, auto));
        assert!(!open.is_expired(1_000 + 899_999, auto));
        assert!(open.is_expired(1_000 + 900_000, auto));
        assert!(open.is_expired(999, auto));
    }
}
