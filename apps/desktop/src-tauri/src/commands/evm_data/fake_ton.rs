//! The TON side of the stand-in node (N05, ADR 0056): a mainnet API (one whose URL names the test network reports
//! its id) where wallet `i` of a question holds `(i + 1)` TON and 7 of each listed jetton, and every feed has one
//! trace a page: 1 TON in.

use super::fake_node::FakeNode;
use crate::commands::NodeError;
use crate::commands::net::{Source, SourceKind};
use crate::commands::ton_data::node::TonPage;
use crate::commands::ton_data::{MAINNET_GLOBAL_ID, TonBalances, TonNode, TonTx};

pub fn ton_at(api_url: &str) -> Source {
    Source {
        name: "TON".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "TON".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Ton,
    }
}

/// The trace hash of page `n` of a wallet's feed (page 0 is the newest): 64 hex digits.
pub fn trace_of(address: &str, page: usize) -> String {
    let seed: u32 = address.bytes().map(u32::from).sum();
    format!("{seed:08x}{page:056x}")
}

impl TonNode for FakeNode {
    fn network(&self, api_url: &str) -> Result<i64, NodeError> {
        self.asked.borrow_mut().push(format!("network {api_url}"));
        self.fail()?;
        Ok(if api_url.contains("testnet") {
            -3
        } else {
            MAINNET_GLOBAL_ID
        })
    }

    fn ton_balances(
        &self,
        api_url: &str,
        addresses: &[String],
        masters: &[String],
    ) -> Result<TonBalances, NodeError> {
        let asked = format!(
            "ton_balances {api_url} {} {}",
            addresses.len(),
            masters.len()
        );
        self.asked.borrow_mut().push(asked);
        self.fail()?;
        Ok(TonBalances {
            native: (1..=addresses.len() as u128)
                .map(|i| i * 1_000_000_000)
                .collect(),
            tokens: addresses
                .iter()
                .map(|_| masters.iter().map(|_| 7_000_000).collect())
                .collect(),
        })
    }

    fn ton_history(
        &self,
        api_url: &str,
        address: &str,
        cursor: Option<&str>,
    ) -> Result<TonPage, NodeError> {
        let page = cursor.map_or(0, |c| c.parse::<usize>().map_or(usize::MAX, |n| n + 1));
        self.asked
            .borrow_mut()
            .push(format!("ton_history {api_url} {address} {page}"));
        self.fail()?;
        let tx = TonTx {
            hash: trace_of(address, page),
            time: 1_795_000_000 - page as u64 * 60,
            failed: false,
            fee: None,
            ton: 1_000_000_000,
            tokens: Vec::new(),
        };
        let next = (page + 1 < self.pages).then(|| page.to_string());
        Ok(TonPage {
            items: vec![tx],
            next,
        })
    }
}
