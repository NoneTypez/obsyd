//! The `ctx` calls of a trial's target (RN03b, ADR 0088): reads are served as for a run's target in flight — the
//! token of the profile's account — but nothing is signed, not even a message: a trial is no run.

use serde_json::json;

use super::CallError;
use super::stand::{Stand, TOKEN};
use crate::runs::RunError;

#[test]
fn the_token_of_the_trial_s_target_is_served() {
    let stand = Stand::trial();
    stand.account("discord", "farm014", Some(TOKEN));
    let answer = stand
        .call(
            "account_token",
            json!({ "service": "discord", "host": "discord.com" }),
        )
        .expect("served");
    assert_eq!(answer["header"], json!(TOKEN));
}

#[test]
fn a_trial_signs_no_message() {
    let stand = Stand::trial();
    assert_eq!(
        stand.call("sign_message", json!({ "text": "hello" })),
        Err(CallError::Run(RunError::UnknownRun))
    );
}

#[test]
fn a_cancelled_trial_serves_nothing() {
    let stand = Stand::trial();
    stand.account("discord", "farm014", Some(TOKEN));
    stand.trials.cancel(&stand.run);
    assert_eq!(
        stand.call(
            "account_token",
            json!({ "service": "discord", "host": "discord.com" })
        ),
        Err(CallError::Run(RunError::Finished))
    );
}
