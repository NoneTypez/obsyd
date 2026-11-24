//! `sign_exchange_request` of protocol v1 (ADR 0028): the sidecar's request reaches the signer here. The handler
//! checks the parameters and turns signing errors into protocol codes; the signing itself is a function given by
//! whoever owns the vault (the application: the vault behind its lock; tests: a vault in memory).

use serde::Deserialize;
use serde_json::Value;

use super::{ExchangeId, SignError, SignedRequest, WireRequest};
use crate::sidecar::Handler;
use crate::sidecar::rpc::{ErrorCode, RpcError};

pub const METHOD: &str = "sign_exchange_request";

/// Signs for an account and an exchange, inside a run when the sidecar names one (E07).
type SignFn = dyn Fn(&str, ExchangeId, Option<&str>, WireRequest) -> Result<SignedRequest, SignError>
    + Send
    + Sync;

pub struct SigningHandler(Box<SignFn>);

impl SigningHandler {
    pub fn new(
        sign: impl Fn(&str, ExchangeId, Option<&str>, WireRequest) -> Result<SignedRequest, SignError>
        + Send
        + Sync
        + 'static,
    ) -> Self {
        Self(Box::new(sign))
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Params {
    account: String,
    exchange: String,
    request: WireRequest,
    /// The run an order belongs to (E07); reads name none.
    #[serde(default)]
    run: Option<String>,
}

fn code(error: SignError) -> ErrorCode {
    match error {
        SignError::Locked => ErrorCode::Locked,
        SignError::UnknownAccount => ErrorCode::UnknownAccount,
        SignError::ExchangeMismatch => ErrorCode::ExchangeMismatch,
        SignError::MalformedRequest => ErrorCode::MalformedRequest,
        SignError::SigningFailed => ErrorCode::SigningFailed,
        SignError::HostNotAllowed => ErrorCode::HostNotAllowed,
        SignError::StaleTimestamp => ErrorCode::StaleTimestamp,
        SignError::OperationNotAllowed => ErrorCode::OperationNotAllowed,
        SignError::RunNotAllowed => ErrorCode::RunNotAllowed,
        SignError::RunStopped => ErrorCode::RunStopped,
        SignError::OrderMismatch | SignError::WithdrawalMismatch | SignError::TransferMismatch => {
            ErrorCode::ClaimMismatch
        }
    }
}

impl Handler for SigningHandler {
    fn handle(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        if method != METHOD {
            return Err(RpcError::new(ErrorCode::MethodNotFound));
        }
        let params: Params =
            serde_json::from_value(params).map_err(|_| RpcError::new(ErrorCode::InvalidParams))?;
        let exchange = ExchangeId::parse(&params.exchange)
            .ok_or_else(|| RpcError::new(ErrorCode::UnsupportedExchange))?;
        let run = params.run.as_deref();
        let signed = (self.0)(&params.account, exchange, run, params.request)
            .map_err(|error| RpcError::new(code(error)))?;
        serde_json::to_value(signed).map_err(|_| RpcError::new(ErrorCode::Internal))
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn echo() -> SigningHandler {
        SigningHandler::new(|account, _, run, request| {
            if run == Some("stopped") {
                return Err(SignError::RunStopped);
            }
            if account == "locked" {
                return Err(SignError::Locked);
            }
            Ok(SignedRequest {
                url: request.url,
                headers: request.headers,
                body: request.body,
            })
        })
    }

    fn request() -> Value {
        json!({"method": "GET", "url": "https://x.test/a", "headers": {"A": "b"}, "body": null})
    }

    #[test]
    fn a_valid_call_returns_the_signed_request() {
        let params = json!({"account": "a", "exchange": "okx", "request": request()});
        let result = echo().handle(METHOD, params);
        assert_eq!(
            result,
            Ok(json!({"url": "https://x.test/a", "headers": {"A": "b"}, "body": null}))
        );
    }

    #[test]
    fn wrong_methods_parameters_and_exchanges_are_protocol_errors() {
        let error = |code| Err(RpcError::new(code));
        assert_eq!(
            echo().handle("other", json!({})),
            error(ErrorCode::MethodNotFound)
        );
        assert_eq!(
            echo().handle(METHOD, json!({"account": "a"})),
            error(ErrorCode::InvalidParams)
        );
        let extra = json!({"account": "a", "exchange": "okx", "request": request(), "secret": "x"});
        assert_eq!(
            echo().handle(METHOD, extra),
            error(ErrorCode::InvalidParams)
        );
        let huobi = json!({"account": "a", "exchange": "huobi", "request": request()});
        assert_eq!(
            echo().handle(METHOD, huobi),
            error(ErrorCode::UnsupportedExchange)
        );
        let locked = json!({"account": "locked", "exchange": "okx", "request": request()});
        assert_eq!(echo().handle(METHOD, locked), error(ErrorCode::Locked));
        let stopped =
            json!({"account": "a", "exchange": "okx", "request": request(), "run": "stopped"});
        assert_eq!(echo().handle(METHOD, stopped), error(ErrorCode::RunStopped));
    }
}
