//! One refresh at a time (N02, ADR 0038): a second call while one runs is answered `Busy`.

use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Default)]
pub struct RefreshGate(AtomicBool);

/// Held while a refresh runs; dropping it opens the gate.
pub struct Pass<'a>(&'a RefreshGate);

impl RefreshGate {
    pub fn enter(&self) -> Option<Pass<'_>> {
        self.0
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .is_ok()
            .then_some(Pass(self))
    }
}

impl Drop for Pass<'_> {
    fn drop(&mut self) {
        self.0.0.store(false, Ordering::Release);
    }
}

#[cfg(test)]
mod tests {
    use super::RefreshGate;

    #[test]
    fn a_second_refresh_waits_for_the_first_to_end() {
        let gate = RefreshGate::default();
        let first = gate.enter().expect("the gate is open");
        assert!(gate.enter().is_none(), "one refresh at a time");
        drop(first);
        assert!(gate.enter().is_some(), "the gate opens again");
    }
}
