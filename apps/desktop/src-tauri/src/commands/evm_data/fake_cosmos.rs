//! The Cosmos side of the stand-in node (N06, ADR 0057): a Hub node (one whose URL names the test network reports
//! `theta-testnet-001`) where wallet `i` of a question holds `(i + 1)` ATOM, and every feed has one transaction a
//! page: 1 ATOM in on the received feed, 0.5 ATOM out with a fee on the spent one.

use super::fake_node::FakeNode;
use crate::commands::NodeError;
use crate::commands::cosmos_data::node::CosmosPage;
use crate::commands::cosmos_data::{CosmosNode, CosmosTx, Feed, MAINNET_CHAIN_ID};
use crate::commands::net::{Source, SourceKind};

pub fn cosmos_at(api_url: &str) -> Source {
    Source {
        name: "Cosmos Hub".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "ATOM".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Cosmos,
    }
}

/// The hash of page `n` (from 1) of a wallet's feed: 64 hex digits.
pub fn tx_of(address: &str, feed: Feed, page: u32) -> String {
    let seed: u32 = address.bytes().map(u32::from).sum();
    let feed = u32::from(feed == Feed::Received);
    format!("{seed:08x}{feed:08x}{page:048x}")
}

impl CosmosNode for FakeNode {
    fn cosmos_network(&self, api_url: &str) -> Result<String, NodeError> {
        self.asked
            .borrow_mut()
            .push(format!("cosmos_network {api_url}"));
        self.fail()?;
        let id = if api_url.contains("testnet") {
            "theta-testnet-001"
        } else {
            MAINNET_CHAIN_ID
        };
        Ok(id.to_owned())
    }

    fn cosmos_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<u128>, NodeError> {
        let asked = format!("cosmos_balances {api_url} {}", addresses.len());
        self.asked.borrow_mut().push(asked);
        self.fail()?;
        Ok((1..=addresses.len() as u128)
            .map(|i| i * 1_000_000)
            .collect())
    }

    fn cosmos_history(
        &self,
        api_url: &str,
        address: &str,
        feed: Feed,
        page: u32,
    ) -> Result<CosmosPage, NodeError> {
        let asked = format!("cosmos_history {api_url} {address} {feed:?} {page}");
        self.asked.borrow_mut().push(asked);
        self.fail()?;
        let (atom, fee) = match feed {
            Feed::Received => (1_000_000, None),
            Feed::Spent => (-500_000, Some(5000)),
        };
        let tx = CosmosTx {
            hash: tx_of(address, feed, page),
            time: 1_795_000_000 - u64::from(page) * 60,
            failed: false,
            fee,
            atom,
        };
        let next = ((page as usize) < self.pages).then_some(page + 1);
        Ok(CosmosPage {
            items: vec![tx],
            next,
        })
    }
}
