//! The names exchanges give the networks of the core (E06, ADR 0065). The name of a network in a withdrawal comes
//! from ccxt in the sidecar, so the core does not take it on trust: the name in the signed request must be one
//! the core itself knows for the network the person chose. The list is the one the deposit address reads match
//! on (`packages/sidecar/src/exchange/deposit.ts`, E05) plus the unified code; a name outside it is refused, and
//! the exchange then never sees the request.

/// `(network key, the names of the network in lower-case letters and digits)`.
const NAMES: [(&str, &[&str]); 10] = [
    ("evm:1", &["erc20", "eth", "ethereum"]),
    (
        "evm:56",
        &["bep20", "bsc", "bnbsmartchain", "bep20bsc"],
    ),
    (
        "evm:42161",
        &[
            "arbone",
            "arbitrum",
            "arbitrumone",
            "arb",
            "arbi",
            "arbevm",
            "arbieth",
        ],
    ),
    (
        "evm:10",
        &["optimism", "op", "opeth", "optimismeth", "opt"],
    ),
    ("evm:8453", &["base", "baseevm", "baseeth"]),
    ("bitcoin", &["btc", "bitcoin"]),
    ("solana", &["sol", "solana"]),
    ("cosmos", &["atom", "cosmos", "cosmoshub"]),
    ("ton", &["ton", "toncoin"]),
    ("sui", &["sui"]),
];

/// Lower-case letters and digits of `name`.
fn normal(name: &str) -> String {
    name.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

/// Whether `chain` (the network field of a request about `coin`) names the network `network_key`. OKX writes a
/// network after its coin (`ETH-Arbitrum One`): that prefix, and only that one, is left out.
pub fn names_network(network_key: &str, coin: &str, chain: &str) -> bool {
    let name = chain
        .strip_prefix(coin)
        .and_then(|rest| rest.strip_prefix('-'))
        .unwrap_or(chain);
    let name = normal(name);
    NAMES
        .iter()
        .find(|(key, _)| *key == network_key)
        .is_some_and(|(_, names)| names.contains(&name.as_str()))
}

/// Whether the core knows any exchange name for `network_key`: only such a network can be withdrawn to.
pub fn knows_network(network_key: &str) -> bool {
    NAMES.iter().any(|(key, _)| *key == network_key)
}
