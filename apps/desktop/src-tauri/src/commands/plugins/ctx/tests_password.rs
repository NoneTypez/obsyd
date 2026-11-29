//! `account_password` (PL03): the password of the target profile's account goes to the sidecar only to be typed into a
//! page of one of the service's own hosts in the core's table — a host outside it is refused before the target or the
//! vault is read — and only for the target in flight of a run: a trial types nothing, so it gets no password.

use serde_json::json;

use super::CallError;
use super::stand::Stand;
use crate::runs::RunError;

const PASSWORD: &str = "fictional-twitter-pass-7Qw!";

fn password(stand: &Stand, service: &str, host: &str) -> Result<String, CallError> {
    let answer = stand.call(
        "account_password",
        json!({ "service": service, "host": host }),
    )?;
    Ok(answer["password"].as_str().expect("a password").to_owned())
}

#[test]
fn a_password_goes_to_the_service_s_own_hosts() {
    let stand = Stand::new();
    stand.password_account("twitter", "farm014", Some(PASSWORD));
    stand.password_account("telegram", "+0000000000", Some("fictional-tg-pass"));
    for host in ["x.com", "twitter.com"] {
        assert_eq!(password(&stand, "twitter", host), Ok(PASSWORD.to_owned()));
    }
    assert_eq!(
        password(&stand, "telegram", "web.telegram.org"),
        Ok("fictional-tg-pass".to_owned())
    );
}

#[test]
fn a_host_or_a_service_outside_the_table_is_refused_before_anything_is_read() {
    let stand = Stand::new();
    stand.password_account("twitter", "farm014", Some(PASSWORD));
    let hosts = [
        "x.com.evil.test",
        "mobile.x.com",
        "forms.example.org",
        "X.COM",
        "",
    ];
    for host in hosts {
        assert_eq!(
            password(&stand, "twitter", host),
            Err(CallError::HostNotAllowed),
            "{host}"
        );
    }
    // A service with no host of its own: no password of it is ever typed (Q107).
    for service in ["email", "phone", "other", "discord", "github"] {
        assert_eq!(
            password(&stand, service, "x.com"),
            Err(CallError::HostNotAllowed),
            "{service}"
        );
    }
    let _ = stand.fixture.call(|v| {
        v.lock();
        Ok(())
    });
    let refused = stand.call(
        "account_password",
        json!({ "runId": "nothing", "service": "twitter", "host": "evil.test" }),
    );
    assert_eq!(refused, Err(CallError::HostNotAllowed));
}

#[test]
fn several_accounts_need_the_login_and_a_missing_one_has_nothing() {
    let stand = Stand::new();
    assert_eq!(
        password(&stand, "twitter", "x.com"),
        Err(CallError::NotFound)
    );
    stand.password_account("twitter", "farm014", Some(PASSWORD));
    stand.password_account("twitter", "farm014_alt", Some("fictional-alt-pass"));
    assert_eq!(
        password(&stand, "twitter", "x.com"),
        Err(CallError::Invalid)
    );
    let chosen = stand.call(
        "account_password",
        json!({ "service": "twitter", "login": "farm014_alt", "host": "x.com" }),
    );
    assert_eq!(
        chosen.expect("a password")["password"],
        "fictional-alt-pass"
    );
    let unknown = stand.call(
        "account_password",
        json!({ "service": "twitter", "login": "nobody", "host": "x.com" }),
    );
    assert_eq!(unknown, Err(CallError::NotFound));
}

#[test]
fn an_account_without_a_password_a_token_record_or_a_pool_wallet_has_nothing() {
    let stand = Stand::new();
    stand.password_account("twitter", "farm014", None);
    assert_eq!(
        password(&stand, "twitter", "x.com"),
        Err(CallError::NotFound)
    );
    let token = Stand::new();
    token.account("twitter", "farm014", Some("fictional-token-as-password"));
    assert_eq!(
        password(&token, "twitter", "x.com"),
        Err(CallError::NotFound)
    );
    let pool = Stand::pool();
    assert_eq!(
        password(&pool, "twitter", "x.com"),
        Err(CallError::NotFound)
    );
}

#[test]
fn only_a_run_s_target_in_flight_gets_a_password_never_a_trial_s() {
    let trial = Stand::trial();
    trial.password_account("twitter", "farm014", Some(PASSWORD));
    assert_eq!(
        password(&trial, "twitter", "x.com"),
        Err(CallError::Run(RunError::UnknownRun))
    );
    let stand = Stand::new();
    stand.password_account("twitter", "farm014", Some(PASSWORD));
    let other = stand.call(
        "account_password",
        json!({ "itemId": "nothing", "service": "twitter", "host": "x.com" }),
    );
    assert_eq!(other, Err(CallError::Run(RunError::UnknownItem)));
    let extra = stand.call(
        "account_password",
        json!({ "service": "twitter", "host": "x.com", "field": "password" }),
    );
    assert_eq!(extra, Err(CallError::Invalid));
    stand.pins.release(&stand.run);
    assert_eq!(
        password(&stand, "twitter", "x.com"),
        Err(CallError::Run(RunError::UnknownRun))
    );
}
