//! Tokens outside the list as the core asks the sidecar (N09, ADR 0098). Every answer is checked here: amounts are
//! digits, names have their network's form (an EIP-55 contract is asked by the core itself, a mint is base58, a TON
//! master raw `0:<hex>`, a Sui coin type `0x<64 hex>::module::NAME`), lists have the asked lengths. Anything else
//! counts as a network failure. A stand-in node that never answers about such tokens keeps the defaults: the
//! listed balances as before and no found token.

use serde_json::{Value, json};

use super::settle::{ChainMeta, Held};
use crate::commands::evm_chains::node::from_sidecar;
use crate::commands::sol_data::{SolBalances, SolanaNode};
use crate::commands::sui_data::{SuiBalances, SuiNode};
use crate::commands::ton_data::{TonBalances, TonNode};
use crate::commands::{NodeError, SidecarNode};
use crate::sidecar::SidecarError;
use crate::signer::ton::TonAddress;
use crate::vault::base58;

/// Found tokens of one answer, wallet by wallet.
pub type Others = Vec<Vec<Held>>;

pub trait FoundNode: SolanaNode + TonNode + SuiNode {
    /// The units of each (wallet, contract) pair; `None` where the contract did not answer.
    fn evm_token_balances(
        &self,
        _rpc_url: &str,
        _pairs: &[(String, String)],
    ) -> Result<Vec<Option<String>>, NodeError> {
        Err(NodeError::Network)
    }

    fn evm_token_meta(
        &self,
        _rpc_url: &str,
        _tokens: &[String],
    ) -> Result<Vec<ChainMeta>, NodeError> {
        Err(NodeError::Network)
    }

    /// Listed balances and every other mint; Token-2022 accounts only of the `token2022` wallets.
    fn sol_found(
        &self,
        rpc_url: &str,
        addresses: &[String],
        mints: &[String],
        _token2022: &[String],
    ) -> Result<(SolBalances, Others), NodeError> {
        let listed = self.sol_balances(rpc_url, addresses, mints)?;
        Ok((listed, vec![Vec::new(); addresses.len()]))
    }

    fn sol_mint_meta(
        &self,
        _rpc_url: &str,
        _mints: &[String],
    ) -> Result<Vec<ChainMeta>, NodeError> {
        Err(NodeError::Network)
    }

    /// Listed balances and every other jetton (named by its bounceable master).
    fn ton_found(
        &self,
        api_url: &str,
        addresses: &[String],
        masters: &[String],
    ) -> Result<(TonBalances, Others), NodeError> {
        let listed = self.ton_balances(api_url, addresses, masters)?;
        Ok((listed, vec![Vec::new(); addresses.len()]))
    }

    /// Masters in raw form.
    fn ton_jetton_meta(
        &self,
        _api_url: &str,
        _masters: &[String],
    ) -> Result<Vec<ChainMeta>, NodeError> {
        Err(NodeError::Network)
    }

    fn sui_found(
        &self,
        api_url: &str,
        addresses: &[String],
        coins: &[String],
    ) -> Result<(SuiBalances, Others), NodeError> {
        let listed = self.sui_balances(api_url, addresses, coins)?;
        Ok((listed, vec![Vec::new(); addresses.len()]))
    }

    fn sui_coin_meta(
        &self,
        _api_url: &str,
        _coins: &[String],
    ) -> Result<Vec<ChainMeta>, NodeError> {
        Err(NodeError::Network)
    }
}

fn digits(value: Option<&Value>) -> Result<String, NodeError> {
    let text = value.and_then(Value::as_str).ok_or(NodeError::Network)?;
    let ok = !text.is_empty() && text.len() <= 78 && text.bytes().all(|b| b.is_ascii_digit());
    ok.then(|| text.to_owned()).ok_or(NodeError::Network)
}

fn list(value: Option<&Value>, length: usize) -> Result<&Vec<Value>, NodeError> {
    value
        .and_then(Value::as_array)
        .filter(|l| l.len() == length)
        .ok_or(NodeError::Network)
}

fn decimals(value: Option<&Value>) -> Result<Option<u32>, NodeError> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(v) => v
            .as_u64()
            .filter(|d| *d <= 255)
            .and_then(|d| u32::try_from(d).ok())
            .map(Some)
            .ok_or(NodeError::Network),
    }
}

fn metas(reply: &Value, field: &str, length: usize) -> Result<Vec<ChainMeta>, NodeError> {
    list(reply.get(field), length)?
        .iter()
        .map(|item| {
            Ok(ChainMeta {
                symbol: item
                    .get("symbol")
                    .and_then(Value::as_str)
                    .map(str::to_owned),
                decimals: decimals(item.get("decimals"))?,
            })
        })
        .collect()
}

/// A long Sui coin type: `0x` and 64 lower-case hex digits, then two identifiers.
pub fn is_coin_type(text: &str) -> bool {
    let mut parts = text.split("::");
    let (Some(package), Some(module), Some(name), None) =
        (parts.next(), parts.next(), parts.next(), parts.next())
    else {
        return false;
    };
    let hex = package.strip_prefix("0x").unwrap_or("");
    let ident = |s: &str| {
        s.chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
            && s.len() <= 128
            && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    };
    hex.len() == 64
        && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        && ident(module)
        && ident(name)
}

fn others(
    reply: &Value,
    wallets: usize,
    held: impl Fn(&Value) -> Result<Held, NodeError>,
) -> Result<Others, NodeError> {
    list(reply.get("others"), wallets)?
        .iter()
        .map(|row| {
            row.as_array()
                .ok_or(NodeError::Network)?
                .iter()
                .map(&held)
                .collect()
        })
        .collect()
}

fn sol_held(item: &Value) -> Result<Held, NodeError> {
    let mint = item
        .get("mint")
        .and_then(Value::as_str)
        .ok_or(NodeError::Network)?;
    if base58::decode(mint).map(|bytes| bytes.len()) != Some(32) {
        return Err(NodeError::Network);
    }
    let token2022 = match item.get("program").and_then(Value::as_str) {
        Some("token") => false,
        Some("token2022") => true,
        _ => return Err(NodeError::Network),
    };
    let decimals = decimals(item.get("decimals"))?.ok_or(NodeError::Network)?;
    Ok(Held {
        token: mint.to_owned(),
        amount: Some(digits(item.get("amount"))?),
        decimals: Some(decimals),
        token2022,
    })
}

fn ton_held(item: &Value) -> Result<Held, NodeError> {
    let master = item
        .get("master")
        .and_then(Value::as_str)
        .ok_or(NodeError::Network)?;
    let address = TonAddress::parse(master).map_err(|_| NodeError::Network)?;
    Ok(Held {
        token: address.bounceable(),
        amount: Some(digits(item.get("amount"))?),
        decimals: None,
        token2022: false,
    })
}

fn sui_held(item: &Value) -> Result<Held, NodeError> {
    let coin = item
        .get("coinType")
        .and_then(Value::as_str)
        .ok_or(NodeError::Network)?;
    if !is_coin_type(coin) {
        return Err(NodeError::Network);
    }
    Ok(Held {
        token: coin.to_owned(),
        amount: Some(digits(item.get("amount"))?),
        decimals: None,
        token2022: false,
    })
}

impl<F: Fn(&str, Value) -> Result<Value, SidecarError>> FoundNode for SidecarNode<F> {
    fn evm_token_balances(
        &self,
        rpc_url: &str,
        pairs: &[(String, String)],
    ) -> Result<Vec<Option<String>>, NodeError> {
        let pairs: Vec<Value> = pairs
            .iter()
            .map(|(owner, token)| json!({ "owner": owner, "token": token }))
            .collect();
        let reply = (self.0)(
            "evm.tokenBalances",
            json!({ "rpcUrl": rpc_url, "pairs": pairs }),
        )
        .map_err(from_sidecar)?;
        list(reply.get("amounts"), pairs.len())?
            .iter()
            .map(|v| {
                if v.is_null() {
                    Ok(None)
                } else {
                    digits(Some(v)).map(Some)
                }
            })
            .collect()
    }

    fn evm_token_meta(
        &self,
        rpc_url: &str,
        tokens: &[String],
    ) -> Result<Vec<ChainMeta>, NodeError> {
        let reply = (self.0)(
            "evm.tokenMeta",
            json!({ "rpcUrl": rpc_url, "tokens": tokens }),
        )
        .map_err(from_sidecar)?;
        metas(&reply, "tokens", tokens.len())
    }

    fn sol_found(
        &self,
        rpc_url: &str,
        addresses: &[String],
        mints: &[String],
        token2022: &[String],
    ) -> Result<(SolBalances, Others), NodeError> {
        let params = json!({ "rpcUrl": rpc_url, "addresses": addresses, "mints": mints, "token2022": token2022 });
        let reply = (self.0)("sol.balances", params).map_err(from_sidecar)?;
        let listed =
            crate::commands::sol_data::node::balances(&reply, addresses.len(), mints.len())?;
        Ok((listed, others(&reply, addresses.len(), sol_held)?))
    }

    fn sol_mint_meta(&self, rpc_url: &str, mints: &[String]) -> Result<Vec<ChainMeta>, NodeError> {
        let reply = (self.0)("sol.mintMeta", json!({ "rpcUrl": rpc_url, "mints": mints }))
            .map_err(from_sidecar)?;
        metas(&reply, "mints", mints.len())
    }

    fn ton_found(
        &self,
        api_url: &str,
        addresses: &[String],
        masters: &[String],
    ) -> Result<(TonBalances, Others), NodeError> {
        let params = json!({ "apiUrl": api_url, "addresses": addresses, "masters": masters });
        let reply = (self.0)("ton.balances", params).map_err(from_sidecar)?;
        let listed =
            crate::commands::ton_data::node::balances(&reply, addresses.len(), masters.len())?;
        Ok((listed, others(&reply, addresses.len(), ton_held)?))
    }

    fn ton_jetton_meta(
        &self,
        api_url: &str,
        masters: &[String],
    ) -> Result<Vec<ChainMeta>, NodeError> {
        let reply = (self.0)(
            "ton.jettonMeta",
            json!({ "apiUrl": api_url, "masters": masters }),
        )
        .map_err(from_sidecar)?;
        metas(&reply, "masters", masters.len())
    }

    fn sui_found(
        &self,
        api_url: &str,
        addresses: &[String],
        coins: &[String],
    ) -> Result<(SuiBalances, Others), NodeError> {
        let params = json!({ "apiUrl": api_url, "addresses": addresses, "coins": coins });
        let reply = (self.0)("sui.balances", params).map_err(from_sidecar)?;
        let listed =
            crate::commands::sui_data::node::balances(&reply, addresses.len(), coins.len())?;
        Ok((listed, others(&reply, addresses.len(), sui_held)?))
    }

    fn sui_coin_meta(&self, api_url: &str, coins: &[String]) -> Result<Vec<ChainMeta>, NodeError> {
        let reply = (self.0)("sui.coinMeta", json!({ "apiUrl": api_url, "coins": coins }))
            .map_err(from_sidecar)?;
        metas(&reply, "coins", coins.len())
    }
}
