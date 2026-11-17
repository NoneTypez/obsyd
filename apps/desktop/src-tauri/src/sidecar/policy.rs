//! When the supervisor starts a crashed sidecar again (X01, ADR 0029): a growing delay, at most five quick
//! attempts in a row, and a fresh count after a run that lasted long enough to count as healthy.

use std::time::Duration;

/// What to do after the process exited by itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AfterExit {
    /// Wait `delay`, then start attempt number `attempt` (1-based).
    Restart { delay: Duration, attempt: u32 },
    /// Too many quick crashes: stay down until started on purpose.
    GiveUp,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RestartPolicy {
    pub delays: Vec<Duration>,
    /// A run at least this long resets the count of attempts.
    pub healthy_after: Duration,
}

impl Default for RestartPolicy {
    fn default() -> Self {
        Self {
            delays: [500, 1_000, 2_000, 4_000, 8_000]
                .map(Duration::from_millis)
                .to_vec(),
            healthy_after: Duration::from_secs(60),
        }
    }
}

impl RestartPolicy {
    /// `attempts` restarts happened since the last healthy run; the process then ran for `ran_for`.
    pub fn after_exit(&self, attempts: u32, ran_for: Duration) -> AfterExit {
        let attempts = if ran_for >= self.healthy_after {
            0
        } else {
            attempts
        };
        match self.delays.get(attempts as usize) {
            Some(&delay) => AfterExit::Restart {
                delay,
                attempt: attempts + 1,
            },
            None => AfterExit::GiveUp,
        }
    }
}
