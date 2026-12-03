//! A stand-in node for the flow tests: balances by position, history pages built for the asked wallet.

use crate::commands::test_cells::{Cell, RefCell};

use serde_json::json;

use super::{BalancesReply, Cursor, EvmDataNode, HistoryItems, HistoryKind, HistoryPage};
use super::{RawTransaction, RawTransfer};
use crate::commands::net::{Source, SourceKind};
use crate::commands::prices::tests::FakePrices;
use crate::commands::prices::{PriceNode, Quote};
use crate::commands::{EvmNode, NodeError};

pub const OTHER: &str = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
pub const USDC: &str = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
/// The RPC of `own_network`: it reports that network's chain id.
pub const OWN_RPC: &str = "http://own";
pub const NOW: &str = "2026-11-19T12:00:00Z";
pub const LATER: &str = "2026-11-19T13:00:00Z";

pub struct FakeNode {
    pub chain_id: u64,
    pub down: Cell,
    /// History: how many pages each feed has; `usize::MAX` never ends.
    pub pages: usize,
    /// History fails from this question on (counted from 0).
    pub fail_after: Option<usize>,
    pub asked: RefCell<Vec<String>>,
    /// The price source: ETH and USDC.
    pub prices: FakePrices,
}

impl FakeNode {
    pub fn new(chain_id: u64) -> Self {
        Self {
            chain_id,
            down: Cell::new(false),
            pages: 2,
            fail_after: None,
            asked: RefCell::new(Vec::new()),
            prices: FakePrices::new(),
        }
    }

    pub fn asked(&self, prefix: &str) -> Vec<String> {
        let asked = self.asked.borrow();
        asked
            .iter()
            .filter(|a| a.starts_with(prefix))
            .cloned()
            .collect()
    }

    pub(super) fn fail(&self) -> Result<(), NodeError> {
        if self.down.get() {
            Err(NodeError::Network)
        } else {
            Ok(())
        }
    }
}

impl EvmNode for FakeNode {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        self.asked.borrow_mut().push(format!("chainId {rpc_url}"));
        let own = rpc_url == OWN_RPC;
        self.fail()
            .map(|()| if own { 31_337 } else { self.chain_id })
    }

    fn balance(&self, _: &str, _: &str) -> Result<String, NodeError> {
        Err(NodeError::Network)
    }
}

/// Wallet `i` holds `i + 1` wei; the first token 7, the last one fails, the rest are zero.
impl EvmDataNode for FakeNode {
    fn balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        tokens: &[String],
    ) -> Result<BalancesReply, NodeError> {
        self.asked
            .borrow_mut()
            .push(format!("balances {rpc_url} {}", addresses.len()));
        self.fail()?;
        let row = |_: &String| {
            let last = tokens.len().saturating_sub(1);
            (0..tokens.len())
                .map(|j| match j {
                    0 => Some("7".to_owned()),
                    j if j == last => None,
                    _ => Some("0".to_owned()),
                })
                .collect()
        };
        Ok(BalancesReply {
            native: (0..addresses.len())
                .map(|i| Some((i + 1).to_string()))
                .collect(),
            tokens: addresses.iter().map(row).collect(),
        })
    }

    fn history(
        &self,
        api_url: &str,
        address: &str,
        kind: HistoryKind,
        cursor: Option<&Cursor>,
    ) -> Result<HistoryPage, NodeError> {
        let page = cursor.and_then(|c| c["page"].as_u64()).unwrap_or(0) as usize;
        self.asked
            .borrow_mut()
            .push(format!("history {api_url} {kind:?} {page}"));
        self.fail()?;
        if self
            .fail_after
            .is_some_and(|after| self.asked("history").len() > after)
        {
            return Err(NodeError::Network);
        }
        let hash = format!("0x{page:0>64}");
        let items = match kind {
            HistoryKind::Transactions => HistoryItems::Transactions(vec![RawTransaction {
                hash,
                from: address.to_owned(),
                to: Some(OTHER.to_owned()),
                value: "5".to_owned(),
                fee: Some("21".to_owned()),
                status: Some("ok".to_owned()),
                timestamp: Some(format!("2026-11-{:02}T12:00:00Z", 28 - page.min(27))),
            }]),
            HistoryKind::TokenTransfers => HistoryItems::TokenTransfers(vec![RawTransfer {
                hash,
                from: OTHER.to_owned(),
                to: address.to_owned(),
                value: "9".to_owned(),
                decimals: Some("6".to_owned()),
                token: USDC.to_owned(),
                timestamp: Some("2026-11-01T12:00:00Z".to_owned()),
            }]),
        };
        let next = (page + 1 < self.pages).then(|| {
            let mut next = Cursor::new();
            next.insert("page".to_owned(), json!(page + 1));
            next
        });
        Ok(HistoryPage { items, next })
    }
}

impl PriceNode for FakeNode {
    fn prices(&self, api_url: &str, coins: &[String]) -> Result<Vec<(String, Quote)>, NodeError> {
        self.prices.prices(api_url, coins)
    }
}

pub fn ethereum(rpc_url: &str) -> Source {
    Source {
        name: "Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: rpc_url.to_owned(),
        symbol: "ETH".to_owned(),
        history_url: Some("https://explorer.example".to_owned()),
        last_data: None,
        kind: SourceKind::Evm,
    }
}

pub fn own_network(rpc_url: &str) -> Source {
    Source {
        name: "Fictional Local".to_owned(),
        chain_id: 31_337,
        rpc_url: rpc_url.to_owned(),
        symbol: "FICT".to_owned(),
        history_url: None,
        last_data: None,
        kind: SourceKind::Evm,
    }
}

impl crate::commands::tokens::FoundNode for FakeNode {}
