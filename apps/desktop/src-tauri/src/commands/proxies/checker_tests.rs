//! `proxy.check` as the core asks it (P05, ADR 0072): the password goes into the request, the answer is read
//! strictly, a sidecar that ran out of time counts as a silent proxy and a missing one is not a result at all.

use std::cell::RefCell;

use serde_json::{Value, json};

use super::{CheckOutcome, CheckTarget, CheckerError, ProxyChecker, ProxySpec, SidecarChecker};
use crate::sidecar::SidecarError;

fn spec() -> ProxySpec {
    ProxySpec {
        scheme: "http".to_owned(),
        host: "203.0.113.8".to_owned(),
        port: 8080,
        login: Some("user14".to_owned()),
    }
}

fn target() -> CheckTarget {
    CheckTarget {
        url: "https://example.test/".to_owned(),
        timeout_ms: 10_000,
    }
}

fn ask(
    reply: Result<Value, SidecarError>,
) -> (Result<CheckOutcome, CheckerError>, Vec<(String, Value)>) {
    let sent = RefCell::new(Vec::new());
    let checker = SidecarChecker(|method: &str, params: Value| {
        sent.borrow_mut().push((method.to_owned(), params));
        reply.clone()
    });
    let outcome = checker.check(&spec(), Some("fictional-proxy-pass-14"), &target());
    (outcome, sent.into_inner())
}

#[test]
fn the_request_carries_the_proxy_its_password_and_the_target() {
    let (outcome, sent) = ask(Ok(json!({ "ok": true, "replyMs": 182 })));
    assert_eq!(outcome, Ok(CheckOutcome::Ok { reply_ms: 182 }));
    assert_eq!(
        sent,
        [(
            "proxy.check".to_owned(),
            json!({
                "scheme": "http", "host": "203.0.113.8", "port": 8080, "login": "user14",
                "password": "fictional-proxy-pass-14", "target": "https://example.test/", "timeoutMs": 10_000,
            })
        )]
    );
}

#[test]
fn a_failure_keeps_its_known_reason_and_anything_else_is_malformed() {
    let fail = ask(Ok(json!({ "ok": false, "reason": "auth" }))).0;
    assert_eq!(
        fail,
        Ok(CheckOutcome::Fail {
            reason: "auth".to_owned()
        })
    );
    for reply in [
        json!({ "ok": false, "reason": "the password was fictional-proxy-pass-14" }),
        json!({ "ok": true }),
        json!({ "ok": true, "replyMs": 0 }),
        json!({ "replyMs": 5 }),
    ] {
        assert_eq!(ask(Ok(reply)).0, Err(CheckerError::Malformed));
    }
}

#[test]
fn a_sidecar_out_of_time_is_a_silent_proxy_and_a_missing_one_is_no_result() {
    assert_eq!(
        ask(Err(SidecarError::Timeout)).0,
        Ok(CheckOutcome::Fail {
            reason: "timeout".to_owned()
        })
    );
    assert_eq!(
        ask(Err(SidecarError::NotRunning)).0,
        Err(CheckerError::NoSidecar)
    );
}
