//! The Sui side of the stand-in node (N07, ADR 0058): a mainnet GraphQL service (one whose URL names the test network
//! reports another chain) where wallet `i` of a question holds `(i + 1)` SUI and no listed coin, and every feed has
//! two transactions a page: 1 SUI in, and 0.5 SUI out with gas paid.

use super::fake_node::FakeNode;
use crate::commands::NodeError;
use crate::commands::net::{Source, SourceKind};
use crate::commands::sui_data::node::SuiPage;
use crate::commands::sui_data::{MAINNET_CHAIN, SuiBalances, SuiNode, SuiTx};

pub fn sui_at(api_url: &str) -> Source {
    Source {
        name: "Sui".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "SUI".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Sui,
    }
}

/// The digest of transaction `n` (0 or 1) of page `page` (from 1) of a wallet's feed: base58 text of 44 characters.
pub fn digest_of(address: &str, page: usize, n: usize) -> String {
    let seed: usize = address.bytes().map(usize::from).sum();
    let text = format!("{seed}x{page}x{n}");
    let digits: String = text
        .chars()
        .map(|c| if c == 'x' { 'Z' } else { c })
        .map(|c| if c == '0' { 'o' } else { c })
        .collect();
    format!("{digits:A>44}")
}

fn page_of(cursor: Option<&str>) -> usize {
    cursor
        .and_then(|c| c.strip_prefix("page"))
        .and_then(|n| n.parse().ok())
        .unwrap_or(1)
}

impl SuiNode for FakeNode {
    fn sui_network(&self, api_url: &str) -> Result<String, NodeError> {
        self.asked
            .borrow_mut()
            .push(format!("sui_network {api_url}"));
        self.fail()?;
        let chain = if api_url.contains("testnet") {
            "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD"
        } else {
            MAINNET_CHAIN
        };
        Ok(chain.to_owned())
    }

    fn sui_balances(
        &self,
        api_url: &str,
        addresses: &[String],
        coins: &[String],
    ) -> Result<SuiBalances, NodeError> {
        let asked = format!("sui_balances {api_url} {} {}", addresses.len(), coins.len());
        self.asked.borrow_mut().push(asked);
        self.fail()?;
        Ok(SuiBalances {
            sui: (1..=addresses.len() as u128)
                .map(|i| i * 1_000_000_000)
                .collect(),
            coins: addresses.iter().map(|_| vec![0; coins.len()]).collect(),
        })
    }

    fn sui_history(
        &self,
        api_url: &str,
        address: &str,
        _: &[String],
        cursor: Option<&str>,
    ) -> Result<SuiPage, NodeError> {
        let page = page_of(cursor);
        self.asked
            .borrow_mut()
            .push(format!("sui_history {api_url} {address} {page}"));
        self.fail()?;
        let tx = |n: usize, sui: i128, gas: Option<i128>| SuiTx {
            digest: digest_of(address, page, n),
            time: 1_795_000_000 - (page * 60 + n) as u64,
            failed: false,
            gas,
            sui,
            coins: Vec::new(),
        };
        Ok(SuiPage {
            items: vec![
                tx(0, 1_000_000_000, None),
                tx(1, -501_000_000, Some(1_000_000)),
            ],
            next: (page < self.pages).then(|| format!("page{}", page + 1)),
        })
    }
}
