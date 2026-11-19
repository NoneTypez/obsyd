//! The node of a network as the core sees it: two questions answered by the sidecar (ADR 0036 item 7).

use std::time::Duration;

use serde_json::{Value, json};

use crate::sidecar::SidecarError;

/// Why the node gave no answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NodeError {
    /// The node did not answer, answered with an error or with something malformed.
    Network,
    /// The sidecar is not running.
    NoSidecar,
}

pub trait EvmNode {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError>;
    /// Wei as decimal digits.
    fn balance(&self, rpc_url: &str, address: &str) -> Result<String, NodeError>;
}

/// The node behind the sidecar: `call` sends one protocol v1 request (`Supervisor::call` in the application).
pub struct SidecarNode<F>(pub F);

/// How long the core waits for one answer: the sidecar gives the node 10 s.
pub const NODE_CALL_TIMEOUT: Duration = Duration::from_secs(15);

pub(crate) fn from_sidecar(error: SidecarError) -> NodeError {
    match error {
        SidecarError::Rpc(_) | SidecarError::Timeout | SidecarError::BadReply => NodeError::Network,
        SidecarError::Missing
        | SidecarError::Spawn
        | SidecarError::Exited
        | SidecarError::NotRunning
        | SidecarError::Protocol(_)
        | SidecarError::ProtocolMismatch => NodeError::NoSidecar,
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> SidecarNode<F> {
    fn ask(&self, method: &str, params: Value, field: &str) -> Result<Value, NodeError> {
        let reply = (self.0)(method, params).map_err(from_sidecar)?;
        reply.get(field).cloned().ok_or(NodeError::Network)
    }
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> EvmNode for SidecarNode<F> {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        self.ask("evm.chainId", json!({ "rpcUrl": rpc_url }), "chainId")?
            .as_u64()
            .ok_or(NodeError::Network)
    }

    fn balance(&self, rpc_url: &str, address: &str) -> Result<String, NodeError> {
        let params = json!({ "rpcUrl": rpc_url, "address": address });
        let amount = self.ask("evm.balance", params, "amountRaw")?;
        match amount.as_str() {
            Some(digits) if !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()) => {
                Ok(digits.to_owned())
            }
            _ => Err(NodeError::Network),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sidecar::rpc::{ErrorCode, RpcError};

    fn node(
        reply: Result<Value, SidecarError>,
    ) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError>> {
        SidecarNode(move |_: &str, _: Value| reply.clone())
    }

    #[test]
    fn the_requests_carry_only_the_rpc_address_and_the_wallet_address() {
        let seen = std::sync::Mutex::new(Vec::new());
        let asking = SidecarNode(|method: &str, params: Value| {
            seen.lock().expect("lock").push((method.to_owned(), params));
            Ok(json!({ "chainId": 7, "amountRaw": "5" }))
        });
        assert_eq!(asking.chain_id("http://127.0.0.1:1"), Ok(7));
        assert_eq!(
            asking.balance("http://127.0.0.1:1", "0xAbc"),
            Ok("5".to_owned())
        );
        let seen = seen.into_inner().expect("lock");
        assert_eq!(
            seen[0],
            (
                "evm.chainId".to_owned(),
                json!({ "rpcUrl": "http://127.0.0.1:1" })
            )
        );
        assert_eq!(
            seen[1],
            (
                "evm.balance".to_owned(),
                json!({ "rpcUrl": "http://127.0.0.1:1", "address": "0xAbc" })
            )
        );
    }

    #[test]
    fn a_malformed_answer_counts_as_a_network_failure() {
        for reply in [
            json!({}),
            json!({ "chainId": "7" }),
            json!({ "chainId": -1 }),
            json!(null),
        ] {
            assert_eq!(
                node(Ok(reply.clone())).chain_id("http://x"),
                Err(NodeError::Network),
                "{reply}"
            );
        }
        for reply in [
            json!({}),
            json!({ "amountRaw": 5 }),
            json!({ "amountRaw": "1.5" }),
            json!({ "amountRaw": "" }),
        ] {
            assert_eq!(
                node(Ok(reply.clone())).balance("http://x", "0x1"),
                Err(NodeError::Network),
                "{reply}"
            );
        }
    }

    #[test]
    fn sidecar_failures_split_into_the_network_and_a_missing_sidecar() {
        let network = [
            SidecarError::Rpc(RpcError::new(ErrorCode::NetworkUnavailable)),
            SidecarError::Rpc(RpcError::new(ErrorCode::InvalidParams)),
            SidecarError::Timeout,
            SidecarError::BadReply,
        ];
        for error in network {
            assert_eq!(
                node(Err(error.clone())).chain_id("http://x"),
                Err(NodeError::Network),
                "{error}"
            );
        }
        for error in [
            SidecarError::NotRunning,
            SidecarError::Exited,
            SidecarError::Missing,
            SidecarError::Spawn,
        ] {
            assert_eq!(
                node(Err(error.clone())).chain_id("http://x"),
                Err(NodeError::NoSidecar),
                "{error}"
            );
        }
    }
}
