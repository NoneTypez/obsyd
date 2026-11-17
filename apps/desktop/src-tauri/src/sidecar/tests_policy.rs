//! The restart policy of the sidecar (X01, ADR 0029): back-off, a limit of attempts, a reset after a healthy run.

use std::time::Duration;

use super::policy::{AfterExit, RestartPolicy};

const MS: fn(u64) -> Duration = Duration::from_millis;

#[test]
fn the_delays_grow_from_half_a_second_to_eight_seconds() {
    let policy = RestartPolicy::default();
    let delays: Vec<AfterExit> = (0..5)
        .map(|attempts| policy.after_exit(attempts, MS(10)))
        .collect();
    let expected: Vec<AfterExit> = [500, 1_000, 2_000, 4_000, 8_000]
        .into_iter()
        .zip(1..)
        .map(|(ms, attempt)| AfterExit::Restart {
            delay: MS(ms),
            attempt,
        })
        .collect();
    assert_eq!(delays, expected);
}

#[test]
fn after_five_quick_crashes_the_supervisor_gives_up() {
    let policy = RestartPolicy::default();
    assert_eq!(policy.after_exit(5, MS(10)), AfterExit::GiveUp);
    assert_eq!(policy.after_exit(9, MS(10)), AfterExit::GiveUp);
}

#[test]
fn a_healthy_run_resets_the_count() {
    let policy = RestartPolicy::default();
    assert_eq!(
        policy.after_exit(5, Duration::from_secs(60)),
        AfterExit::Restart {
            delay: MS(500),
            attempt: 1
        }
    );
    assert_eq!(
        policy.after_exit(3, Duration::from_secs(59)),
        AfterExit::Restart {
            delay: MS(4_000),
            attempt: 4
        }
    );
}
