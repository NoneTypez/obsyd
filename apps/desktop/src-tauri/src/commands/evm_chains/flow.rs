//! The flows behind the network commands (N01, ADR 0036). The node is asked outside the vault lock — an RPC may
//! take seconds and the vault must keep ticking — so a flow takes the database handle under the lock, lets go,
//! and writes through the handle afterwards (a vault that locked meanwhile closes it: `Locked`).

use super::{
    BalanceRequest, ChainError, EvmNetwork, EvmNode, NativeBalance, NewEvmNetwork, NodeError,
};
use crate::commands::VaultHandle;
use crate::db::{Database, DbError, EvmChain, EvmChains, NewEvmChain, Violation, Wallets};
use crate::signer::evm::CHAIN_KEY;
use crate::vault::{VaultEvent, VaultState};

type Outcome<T> = (Result<T, ChainError>, Vec<VaultEvent>);

/// The largest chain id: the largest whole number a JavaScript number holds exactly.
const MAX_CHAIN_ID: u64 = (1 << 53) - 1;
const MAX_LABEL_CHARS: usize = 64;
const MAX_SYMBOL_CHARS: usize = 12;
const MAX_URL_BYTES: usize = 2048;
/// Every EVM chain counts its native coin in 18 decimals (wei).
const NATIVE_DECIMALS: u32 = 18;

fn from_db(error: DbError) -> ChainError {
    match error {
        DbError::Closed => ChainError::Locked,
        DbError::Violation(Violation::ChainIdTaken) => ChainError::ChainIdTaken,
        _ => ChainError::Storage,
    }
}

fn from_node(error: NodeError) -> ChainError {
    match error {
        NodeError::Network => ChainError::NetworkUnavailable,
        NodeError::NoSidecar => ChainError::SidecarUnavailable,
    }
}

/// The database of an unlocked vault, and the events taking it caused (an idle vault locks itself here).
fn database(vault: &VaultHandle) -> Outcome<Database> {
    let (result, events) = vault.call(|v| {
        Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database()))
    });
    let result = match result {
        Ok(Some(database)) => Ok(database),
        Ok(None) => Err(ChainError::Locked),
        Err(_) => Err(ChainError::Storage),
    };
    (result, events)
}

fn network(chain: EvmChain) -> EvmNetwork {
    EvmNetwork {
        id: chain.id,
        label: chain.label,
        chain_id: chain.chain_id,
        rpc_url: chain.rpc_url,
        symbol: chain.symbol,
    }
}

fn is_rpc_url(url: &str) -> bool {
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"));
    url.len() <= MAX_URL_BYTES
        && rest.is_some_and(|rest| !rest.is_empty() && !rest.starts_with('/'))
        && !url.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Trims and checks the fields; nothing is asked or stored before this passes.
fn checked(request: NewEvmNetwork) -> Result<NewEvmChain, ChainError> {
    let label = request.label.trim().to_owned();
    let symbol = request.symbol.trim().to_owned();
    let rpc_url = request.rpc_url.trim().to_owned();
    if label.is_empty() || label.chars().count() > MAX_LABEL_CHARS {
        return Err(ChainError::InvalidLabel);
    }
    if !(1..=MAX_CHAIN_ID).contains(&request.chain_id) {
        return Err(ChainError::InvalidChainId);
    }
    if !is_rpc_url(&rpc_url) {
        return Err(ChainError::InvalidRpcUrl);
    }
    if symbol.is_empty() || symbol.chars().count() > MAX_SYMBOL_CHARS {
        return Err(ChainError::InvalidSymbol);
    }
    Ok(NewEvmChain {
        label,
        chain_id: request.chain_id,
        rpc_url,
        symbol,
    })
}

fn add(
    database: &Database,
    node: &dyn EvmNode,
    chain: NewEvmChain,
) -> Result<EvmNetwork, ChainError> {
    let chains = EvmChains::new(database.clone());
    if chains
        .by_chain_id(chain.chain_id)
        .map_err(from_db)?
        .is_some()
    {
        return Err(ChainError::ChainIdTaken);
    }
    let reported = node.chain_id(&chain.rpc_url).map_err(from_node)?;
    if reported != chain.chain_id {
        return Err(ChainError::ChainIdMismatch { reported });
    }
    let id = chains.insert(chain.clone()).map_err(from_db)?;
    Ok(network(EvmChain {
        id,
        label: chain.label,
        chain_id: chain.chain_id,
        rpc_url: chain.rpc_url,
        symbol: chain.symbol,
    }))
}

/// Adds an own network after its RPC reports the same chain id.
pub fn add_chain_with(
    vault: &VaultHandle,
    node: &dyn EvmNode,
    request: NewEvmNetwork,
) -> Outcome<EvmNetwork> {
    let chain = match checked(request) {
        Ok(chain) => chain,
        Err(refusal) => return (Err(refusal), Vec::new()),
    };
    let (database, events) = database(vault);
    (database.and_then(|db| add(&db, node, chain)), events)
}

pub fn list_chains_with(vault: &VaultHandle) -> Outcome<Vec<EvmNetwork>> {
    let (database, events) = database(vault);
    let listed = database.and_then(|db| {
        let chains = EvmChains::new(db).list().map_err(from_db)?;
        Ok(chains.into_iter().map(network).collect())
    });
    (listed, events)
}

fn balance(
    database: &Database,
    node: &dyn EvmNode,
    request: BalanceRequest,
) -> Result<NativeBalance, ChainError> {
    let chain = EvmChains::new(database.clone())
        .by_chain_id(request.chain_id)
        .map_err(from_db)?
        .ok_or(ChainError::UnknownChain)?;
    let wallet = match Wallets::new(database.clone()).get(&request.wallet_id) {
        Ok(wallet) if wallet.chain_key == CHAIN_KEY => wallet,
        Ok(_) | Err(DbError::NotFound) => return Err(ChainError::UnknownWallet),
        Err(error) => return Err(from_db(error)),
    };
    let amount_raw = node
        .balance(&chain.rpc_url, &wallet.address)
        .map_err(from_node)?;
    if amount_raw.is_empty() || !amount_raw.bytes().all(|b| b.is_ascii_digit()) {
        return Err(ChainError::NetworkUnavailable);
    }
    Ok(NativeBalance {
        amount_raw,
        decimals: NATIVE_DECIMALS,
        symbol: chain.symbol,
    })
}

/// The native balance of a stored EVM wallet at the RPC of an own network.
pub fn native_balance_with(
    vault: &VaultHandle,
    node: &dyn EvmNode,
    request: BalanceRequest,
) -> Outcome<NativeBalance> {
    let (database, events) = database(vault);
    (database.and_then(|db| balance(&db, node, request)), events)
}
