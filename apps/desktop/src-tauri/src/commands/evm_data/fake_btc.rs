//! The Bitcoin side of the stand-in node (N03, ADR 0054): an Esplora whose address `i` of a question holds
//! `100 000 × (i + 1)` satoshi and whose history has one incoming transaction a page.

use super::fake_node::FakeNode;
use crate::commands::NodeError;
use crate::commands::btc_data::node::{BtcPage, BtcSums};
use crate::commands::btc_data::{BitcoinNode, BtcTx};
use crate::commands::net::{Source, SourceKind};

pub fn bitcoin_at(api_url: &str) -> Source {
    Source {
        name: "Bitcoin".to_owned(),
        chain_id: 0,
        rpc_url: api_url.to_owned(),
        symbol: "BTC".to_owned(),
        history_url: Some(api_url.to_owned()),
        last_data: None,
        kind: SourceKind::Bitcoin,
    }
}

/// The txid of page `n` (page 0 is the newest).
pub fn txid_of(page: usize) -> String {
    format!("{page:064x}")
}

impl BitcoinNode for FakeNode {
    fn tip(&self, api_url: &str) -> Result<u64, NodeError> {
        self.asked.borrow_mut().push(format!("tip {api_url}"));
        self.fail()?;
        Ok(976_940)
    }

    fn btc_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<BtcSums>, NodeError> {
        let asked = format!("btc_balances {api_url} {}", addresses.len());
        self.asked.borrow_mut().push(asked);
        self.fail()?;
        Ok((0..addresses.len() as u64)
            .map(|i| BtcSums {
                funded: 100_000 * (i + 1),
                spent: 0,
                mempool_funded: 0,
                mempool_spent: 0,
            })
            .collect())
    }

    fn btc_history(
        &self,
        api_url: &str,
        _: &str,
        after: Option<&str>,
    ) -> Result<BtcPage, NodeError> {
        let page = after.map_or(0, |txid| {
            usize::from_str_radix(txid, 16).map_or(usize::MAX, |n| n + 1)
        });
        self.asked
            .borrow_mut()
            .push(format!("btc_history {api_url} {page}"));
        self.fail()?;
        let tx = BtcTx {
            txid: txid_of(page),
            confirmed: true,
            time: Some(1_795_000_000 - page as u64 * 600),
            fee: 200,
            received: 5000,
            spent: 0,
        };
        let next = (page + 1 < self.pages).then(|| txid_of(page));
        Ok(BtcPage {
            items: vec![tx],
            next,
        })
    }
}
