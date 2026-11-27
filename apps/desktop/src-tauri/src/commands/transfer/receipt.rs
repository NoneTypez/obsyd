//! What became of a signed transaction, as `evm.receipt` of the sidecar tells it (W07b, ADR 0079): mined — it went
//! or reverted, with the gas it paid in wei digits — or not mined yet, with the sender's mined nonce when asked.
//! Shared by the single transfer and the batch (B01). Anything else is a node failure.

use serde_json::{Value, json};

use crate::runs::GasPaid;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Receipt {
    Mined {
        went: bool,
        paid: GasPaid,
    },
    /// No receipt yet; `nonce` is how many transactions of the sender the chain has mined, when asked.
    Pending {
        nonce: Option<u64>,
    },
}

/// The parameters of `evm.receipt`: the node, the hash the core computed and, to tell a replaced transaction from
/// one the network may still take, the sender.
pub(crate) fn receipt_params(rpc_url: &str, hash: &str, from: Option<&str>) -> Value {
    let mut params = json!({ "rpcUrl": rpc_url, "hash": hash });
    if let Some(from) = from {
        params["from"] = json!(from);
    }
    params
}

fn digits(reply: &Value, field: &str) -> Option<String> {
    let text = reply.get(field)?.as_str()?;
    (!text.is_empty() && text.bytes().all(|b| b.is_ascii_digit())).then(|| text.to_owned())
}

/// The answer of `evm.receipt`; none when it is malformed.
pub(crate) fn read_receipt(reply: &Value) -> Option<Receipt> {
    let went = match reply.get("status").and_then(Value::as_str)? {
        "pending" => {
            let nonce = match reply.get("nonce") {
                None => None,
                Some(_) => Some(digits(reply, "nonce")?.parse().ok()?),
            };
            return Some(Receipt::Pending { nonce });
        }
        "confirmed" => true,
        "reverted" => false,
        _ => return None,
    };
    let l1_fee = match reply.get("l1Fee") {
        None => None,
        Some(_) => Some(digits(reply, "l1Fee")?),
    };
    let paid = GasPaid {
        gas_used: digits(reply, "gasUsed")?,
        effective_gas_price: digits(reply, "effectiveGasPrice")?,
        l1_fee,
    };
    Some(Receipt::Mined { went, paid })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_receipt_is_read_exactly_and_a_malformed_one_is_none() {
        let mined = read_receipt(&json!({
            "status": "reverted", "gasUsed": "9007199254740993",
            "effectiveGasPrice": "123456789012345678901", "l1Fee": "7"
        }));
        let paid = GasPaid {
            gas_used: "9007199254740993".to_owned(),
            effective_gas_price: "123456789012345678901".to_owned(),
            l1_fee: Some("7".to_owned()),
        };
        assert_eq!(mined, Some(Receipt::Mined { went: false, paid }));
        let pending = read_receipt(&json!({ "status": "pending", "nonce": "42" }));
        assert_eq!(pending, Some(Receipt::Pending { nonce: Some(42) }));
        assert_eq!(
            read_receipt(&json!({ "status": "pending" })),
            Some(Receipt::Pending { nonce: None })
        );
        for bad in [
            json!({ "status": "confirmed", "gasUsed": "21000" }),
            json!({ "status": "confirmed", "gasUsed": "0x5208", "effectiveGasPrice": "1" }),
            json!({ "status": "pending", "nonce": 42 }),
            json!({ "status": "dropped" }),
        ] {
            assert_eq!(read_receipt(&bad), None, "{bad}");
        }
    }
}
