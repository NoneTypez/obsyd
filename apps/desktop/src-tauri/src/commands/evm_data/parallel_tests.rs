//! D02 (ADR 0048): the sources of one refresh are asked at the same time, so a silent network does not hold the
//! others. The stand-in makes the two sources meet: each `eth_chainId` waits for the other one; asked one after
//! the other, the first gives up after the wait and is reported as failed.

use std::sync::{Condvar, Mutex, PoisonError};
use std::time::Duration;

use super::balances::refresh_balances_with;
use super::fake_node::{FakeNode, NOW, ethereum, own_network};
use super::{BalancesReply, Cursor, EvmDataNode, HistoryKind, HistoryPage};
use crate::commands::btc_data::BitcoinNode;
use crate::commands::btc_data::node::{BtcPage, BtcSums};
use crate::commands::sol_data::node::SolPage;
use crate::commands::sol_data::{SolBalances, SolanaNode};
use crate::commands::test_fixture::opened;
use crate::commands::{ChainKey, EvmNode, GenerateWallets, NodeError, generate_with};

const WAIT: Duration = Duration::from_secs(2);

struct Meeting {
    inner: FakeNode,
    arrived: Mutex<u32>,
    all_here: Condvar,
}

impl Meeting {
    /// Waits until both sources were asked; `false` when the other one never came.
    fn meet(&self) -> bool {
        let mut arrived = self.arrived.lock().unwrap_or_else(PoisonError::into_inner);
        *arrived += 1;
        self.all_here.notify_all();
        let (arrived, wait) = self
            .all_here
            .wait_timeout_while(arrived, WAIT, |count| *count < 2)
            .unwrap_or_else(PoisonError::into_inner);
        drop(arrived);
        !wait.timed_out()
    }
}

impl EvmNode for Meeting {
    fn chain_id(&self, rpc_url: &str) -> Result<u64, NodeError> {
        if !self.meet() {
            return Err(NodeError::Network);
        }
        self.inner.chain_id(rpc_url)
    }

    fn balance(&self, rpc_url: &str, address: &str) -> Result<String, NodeError> {
        self.inner.balance(rpc_url, address)
    }
}

impl EvmDataNode for Meeting {
    fn balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        tokens: &[String],
    ) -> Result<BalancesReply, NodeError> {
        self.inner.balances(rpc_url, addresses, tokens)
    }

    fn history(
        &self,
        api_url: &str,
        address: &str,
        kind: HistoryKind,
        cursor: Option<&Cursor>,
    ) -> Result<HistoryPage, NodeError> {
        self.inner.history(api_url, address, kind, cursor)
    }
}

impl BitcoinNode for Meeting {
    fn tip(&self, api_url: &str) -> Result<u64, NodeError> {
        self.inner.tip(api_url)
    }

    fn btc_balances(&self, api_url: &str, addresses: &[String]) -> Result<Vec<BtcSums>, NodeError> {
        self.inner.btc_balances(api_url, addresses)
    }

    fn btc_history(
        &self,
        api_url: &str,
        address: &str,
        after: Option<&str>,
    ) -> Result<BtcPage, NodeError> {
        self.inner.btc_history(api_url, address, after)
    }
}

impl SolanaNode for Meeting {
    fn genesis(&self, rpc_url: &str) -> Result<String, NodeError> {
        self.inner.genesis(rpc_url)
    }

    fn sol_balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        mints: &[String],
    ) -> Result<SolBalances, NodeError> {
        self.inner.sol_balances(rpc_url, addresses, mints)
    }

    fn sol_token_accounts(
        &self,
        rpc_url: &str,
        owner: &str,
        mints: &[String],
    ) -> Result<Vec<String>, NodeError> {
        self.inner.sol_token_accounts(rpc_url, owner, mints)
    }

    fn sol_history(
        &self,
        rpc_url: &str,
        address: &str,
        owner: &str,
        before: Option<&str>,
    ) -> Result<SolPage, NodeError> {
        self.inner.sol_history(rpc_url, address, owner, before)
    }
}

#[test]
fn the_sources_of_one_refresh_are_asked_at_the_same_time() {
    let fixture = opened();
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    fixture
        .call(|v| Ok(generate_with(v, &request)))
        .0
        .expect("call")
        .expect("generates");
    let node = Meeting {
        inner: FakeNode::new(1),
        arrived: Mutex::new(0),
        all_here: Condvar::new(),
    };
    let sources = [ethereum("http://eth"), own_network("http://own")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new(), "both met");
    // Ethereum: the coin and the one held token; the own network has no token list: the coin.
    assert_eq!(report.written, 3);
}

crate::commands::ton_data::silent_ton_node!(Meeting);
crate::commands::cosmos_data::silent_cosmos_node!(Meeting);
crate::commands::sui_data::silent_sui_node!(Meeting);

impl crate::commands::tokens::FoundNode for Meeting {}
