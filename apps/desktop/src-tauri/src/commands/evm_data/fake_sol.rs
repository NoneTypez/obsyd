//! The Solana side of the stand-in node (N04, ADR 0055): a mainnet node (one whose URL names devnet reports another
//! genesis) where wallet `i` of a question holds `(i + 1)` SOL and 5 USDC, each wallet has one USDC token account, and
//! every feed has one transaction a page: 1 SOL in on the wallet's own feed, 2 USDC in on its token account's.

use super::fake_node::FakeNode;
use crate::commands::NodeError;
use crate::commands::net::{Source, SourceKind};
use crate::commands::sol_data::node::SolPage;
use crate::commands::sol_data::{MAINNET_GENESIS, SolBalances, SolTokenChange, SolTx, SolanaNode};

pub const TOKEN_ACCOUNT: &str = "USxhdMQhkMoYC52vEK6giwuQeu2F5SWuXeqS3EeyidB";
pub const USDC_MINT: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

pub fn solana_at(rpc_url: &str) -> Source {
    Source {
        name: "Solana".to_owned(),
        chain_id: 0,
        rpc_url: rpc_url.to_owned(),
        symbol: "SOL".to_owned(),
        history_url: Some(rpc_url.to_owned()),
        last_data: None,
        kind: SourceKind::Solana,
    }
}

/// The signature of page `n` of a feed (page 0 is the newest).
pub fn signature_of(feed: &str, page: usize) -> String {
    format!("{}-{page}", &feed[..6])
}

impl SolanaNode for FakeNode {
    fn genesis(&self, rpc_url: &str) -> Result<String, NodeError> {
        self.asked.borrow_mut().push(format!("genesis {rpc_url}"));
        self.fail()?;
        Ok(if rpc_url.contains("devnet") {
            "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG".to_owned()
        } else {
            MAINNET_GENESIS.to_owned()
        })
    }

    fn sol_balances(
        &self,
        rpc_url: &str,
        addresses: &[String],
        mints: &[String],
    ) -> Result<SolBalances, NodeError> {
        let asked = format!("sol_balances {rpc_url} {} {}", addresses.len(), mints.len());
        self.asked.borrow_mut().push(asked);
        self.fail()?;
        let held = |mint: &String| if mint == USDC_MINT { 5_000_000 } else { 0 };
        Ok(SolBalances {
            native: (1..=addresses.len() as u64)
                .map(|i| i * 1_000_000_000)
                .collect(),
            tokens: addresses
                .iter()
                .map(|_| mints.iter().map(held).collect())
                .collect(),
        })
    }

    fn sol_token_accounts(
        &self,
        rpc_url: &str,
        _: &str,
        _: &[String],
    ) -> Result<Vec<String>, NodeError> {
        self.asked
            .borrow_mut()
            .push(format!("sol_token_accounts {rpc_url}"));
        self.fail()?;
        Ok(vec![TOKEN_ACCOUNT.to_owned()])
    }

    fn sol_history(
        &self,
        rpc_url: &str,
        address: &str,
        _: &str,
        before: Option<&str>,
    ) -> Result<SolPage, NodeError> {
        let page = before.map_or(0, |sig| {
            sig.rsplit('-')
                .next()
                .and_then(|n| n.parse::<usize>().ok())
                .map_or(usize::MAX, |n| n + 1)
        });
        self.asked
            .borrow_mut()
            .push(format!("sol_history {rpc_url} {address} {page}"));
        self.fail()?;
        let token_feed = address == TOKEN_ACCOUNT;
        let tx = SolTx {
            signature: signature_of(address, page),
            time: 1_795_000_000 - page as u64 * 60,
            failed: false,
            fee: None,
            sol: if token_feed { 0 } else { 1_000_000_000 },
            tokens: if token_feed {
                vec![SolTokenChange {
                    mint: USDC_MINT.to_owned(),
                    decimals: 6,
                    change: 2_000_000,
                }]
            } else {
                Vec::new()
            },
        };
        let next = (page + 1 < self.pages).then(|| signature_of(address, page));
        Ok(SolPage {
            items: vec![tx],
            next,
        })
    }
}
