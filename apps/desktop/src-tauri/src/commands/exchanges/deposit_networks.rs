//! The networks an exchange takes deposits in for OBSYD (E05, ADR 0063): the default networks of the core (N08,
//! N03–N07), never an own EVM network (no exchange lists it). Each names the coin and the unified network code
//! of ccxt the sidecar asks the deposit address with; ccxt turns the code into each exchange's own name.

use crate::commands::net::resolve_sources;
use crate::signer::deposit::family_of;

pub struct DepositNetwork {
    pub key: &'static str,
    pub coin: &'static str,
    pub code: &'static str,
}

pub const DEPOSIT_NETWORKS: [DepositNetwork; 10] = [
    DepositNetwork {
        key: "evm:1",
        coin: "ETH",
        code: "ERC20",
    },
    DepositNetwork {
        key: "evm:56",
        coin: "BNB",
        code: "BEP20",
    },
    DepositNetwork {
        key: "evm:42161",
        coin: "ETH",
        code: "ARBONE",
    },
    DepositNetwork {
        key: "evm:10",
        coin: "ETH",
        code: "OPTIMISM",
    },
    DepositNetwork {
        key: "evm:8453",
        coin: "ETH",
        code: "BASE",
    },
    DepositNetwork {
        key: "bitcoin",
        coin: "BTC",
        code: "BTC",
    },
    DepositNetwork {
        key: "solana",
        coin: "SOL",
        code: "SOL",
    },
    DepositNetwork {
        key: "cosmos",
        coin: "ATOM",
        code: "ATOM",
    },
    DepositNetwork {
        key: "ton",
        coin: "TON",
        code: "TON",
    },
    DepositNetwork {
        key: "sui",
        coin: "SUI",
        code: "SUI",
    },
];

pub fn deposit_network(key: &str) -> Option<&'static DepositNetwork> {
    DEPOSIT_NETWORKS.iter().find(|network| network.key == key)
}

/// `(key, name, family)` of every deposit network, in the order of the table.
pub fn named_networks() -> Vec<(String, String, String)> {
    let sources = resolve_sources(None);
    DEPOSIT_NETWORKS
        .iter()
        .map(|network| {
            let name = sources
                .iter()
                .find(|source| source.network_key() == network.key)
                .map_or_else(|| network.key.to_owned(), |source| source.name.clone());
            let family = family_of(network.key).unwrap_or_default().to_owned();
            (network.key.to_owned(), name, family)
        })
        .collect()
}
