//! The check of a proxy as the core sees it: one question to the sidecar, `proxy.check` (P05, ADR 0072). The password
//! goes into that one request and nowhere else; the answer holds no part of it.

use serde_json::{Value, json};

use crate::sidecar::SidecarError;

/// A public service the application already asks (the default Ethereum node): a reply through the proxy means the
/// proxy carries requests. No new third party learns the address of the proxy.
pub const PROXY_CHECK_URL: &str = "https://ethereum-rpc.publicnode.com/";
/// «No reply within 10 seconds» (`pr.px.result.fail`).
pub const CHECK_TIMEOUT_MS: u32 = 10_000;

/// Where a check goes and how long it may take; tests point it at a local server.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CheckTarget {
    pub url: String,
    pub timeout_ms: u32,
}

/// A proxy to check, without its password.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProxySpec {
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub login: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CheckOutcome {
    Ok {
        reply_ms: u32,
    },
    /// `refused`, `auth`, `timeout`, `proxy` or `tls`, for the log only.
    Fail {
        reason: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckerError {
    /// The sidecar is not running.
    NoSidecar,
    /// The sidecar answered with something that is not a check result.
    Malformed,
}

pub trait ProxyChecker {
    fn check(
        &self,
        spec: &ProxySpec,
        password: Option<&str>,
        target: &CheckTarget,
    ) -> Result<CheckOutcome, CheckerError>;
}

/// The checker behind the sidecar: `call` sends one protocol v1 request (`Supervisor::call` in the application).
pub struct SidecarChecker<F>(pub F);

const REASONS: [&str; 5] = ["refused", "auth", "timeout", "proxy", "tls"];

fn outcome(reply: &Value) -> Result<CheckOutcome, CheckerError> {
    match reply.get("ok").and_then(Value::as_bool) {
        Some(true) => reply
            .get("replyMs")
            .and_then(Value::as_u64)
            .and_then(|ms| u32::try_from(ms).ok())
            .filter(|ms| *ms >= 1)
            .map(|reply_ms| CheckOutcome::Ok { reply_ms })
            .ok_or(CheckerError::Malformed),
        Some(false) => reply
            .get("reason")
            .and_then(Value::as_str)
            .filter(|reason| REASONS.contains(reason))
            .map(|reason| CheckOutcome::Fail {
                reason: reason.to_owned(),
            })
            .ok_or(CheckerError::Malformed),
        None => Err(CheckerError::Malformed),
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> ProxyChecker for SidecarChecker<F> {
    fn check(
        &self,
        spec: &ProxySpec,
        password: Option<&str>,
        target: &CheckTarget,
    ) -> Result<CheckOutcome, CheckerError> {
        let params = json!({
            "scheme": spec.scheme,
            "host": spec.host,
            "port": spec.port,
            "login": spec.login,
            "password": password,
            "target": target.url,
            "timeoutMs": target.timeout_ms,
        });
        match (self.0)("proxy.check", params) {
            Ok(reply) => outcome(&reply),
            // A sidecar that did not answer in time: the proxy did not either.
            Err(SidecarError::Timeout) => Ok(CheckOutcome::Fail {
                reason: "timeout".to_owned(),
            }),
            Err(SidecarError::Rpc(_) | SidecarError::BadReply) => Err(CheckerError::Malformed),
            Err(_) => Err(CheckerError::NoSidecar),
        }
    }
}
