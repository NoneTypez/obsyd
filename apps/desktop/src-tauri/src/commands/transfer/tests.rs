//! The transfer flows with a stand-in node (W07, ADR 0052): the quote values the worst-case fee exactly; a request
//! the core cannot send is refused before the node is asked. The sending is in `tests_send.rs`, the real sidecar and
//! a local chain in `tests/transfer_flow.rs`.

use std::cell::RefCell;

use super::node::{FeeEstimate, RunRef, SendError, TransferCall, TransferNode};
use super::{TransferError, TransferRequest, base_units, quote_with};
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets};
use crate::db::{PriceUpdate, Prices, iso_utc};
use crate::vault::{Clock, SystemClock};

pub const RECIPIENT: &str = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";
pub const USDC: &str = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const GWEI: &str = "000000000";

/// A node that estimates 21 000 gas (65 000 for a token) at 20 gwei and records what it was asked.
pub struct QuotingNode {
    pub answer: Result<(), SendError>,
    pub asked: RefCell<Vec<TransferCall>>,
}

impl QuotingNode {
    pub fn new() -> Self {
        Self {
            answer: Ok(()),
            asked: RefCell::new(Vec::new()),
        }
    }
}

impl TransferNode for QuotingNode {
    fn quote(&self, call: &TransferCall) -> Result<FeeEstimate, SendError> {
        self.asked.borrow_mut().push(call.clone());
        self.answer?;
        let gas = if call.contract.is_some() {
            "65000"
        } else {
            "21000"
        };
        Ok(FeeEstimate {
            gas: gas.to_owned(),
            max_fee_per_gas: format!("20{GWEI}"),
        })
    }

    fn send(&self, _: &TransferCall, _: &RunRef) -> Result<String, SendError> {
        Err(SendError::Network)
    }
}

/// An unlocked vault with one EVM wallet and ETH at $3 000.12 cached now.
pub fn setup() -> (Fixture, String) {
    let fixture = opened();
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let wallet = fixture
        .call(|v| Ok(crate::commands::wallets::generate_with(v, &request)))
        .0
        .expect("runs")
        .expect("generates")
        .remove(0);
    let database = fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database");
    let price = PriceUpdate {
        asset: "ETH".to_owned(),
        usd_raw: "300012".to_owned(),
        usd_decimals: 2,
        change_24h_bp: None,
    };
    Prices::new(database)
        .write(&[price], &iso_utc(SystemClock.now_ms()))
        .expect("writes a price");
    (fixture, wallet.id)
}

pub fn request(wallet: &str, asset: &str, amount: &str) -> TransferRequest {
    TransferRequest {
        wallet_id: wallet.to_owned(),
        network: "evm:1".to_owned(),
        asset: asset.to_owned(),
        to: RECIPIENT.to_owned(),
        amount: amount.to_owned(),
    }
}

#[test]
fn the_quote_is_the_worst_case_fee_valued_exactly_and_the_native_total() {
    let (fixture, wallet) = setup();
    let node = QuotingNode::new();
    let quote = quote_with(
        &fixture,
        &node,
        &request(&wallet, "ETH", "0.40"),
        SystemClock.now_ms(),
    )
    .0
    .expect("quotes");
    // 21 000 gas × 20 gwei = 0.00042 ETH; × $3 000.12 = $1.2600504.
    assert_eq!(
        (quote.fee.raw.as_str(), quote.fee.decimals),
        ("420000000000000", 18)
    );
    assert_eq!(
        (quote.fee_usd.raw.as_str(), quote.fee_usd.decimals),
        ("12600504", 7)
    );
    assert_eq!(quote.symbol, "ETH");
    let total = quote.total.expect("a native total");
    assert_eq!((total.raw.as_str(), total.decimals), ("40042", 5));
    let asked = node.asked.borrow();
    assert_eq!(asked[0].amount, "400000000000000000");
    assert_eq!(
        asked[0].recipient,
        "0x3f9d8E41B7a20c65f93D1A84e05b6C27d9f1C2e8"
    );
    assert_eq!(asked[0].contract, None);
    assert!(asked[0].rpc_url.starts_with("https://"));
}

#[test]
fn a_token_quote_calls_the_listed_contract_and_has_no_total() {
    let (fixture, wallet) = setup();
    let node = QuotingNode::new();
    let quote = quote_with(
        &fixture,
        &node,
        &request(&wallet, "USDC", "25.5"),
        SystemClock.now_ms(),
    )
    .0
    .expect("quotes");
    assert_eq!(quote.total, None);
    assert_eq!(quote.fee.raw, "1300000000000000");
    let asked = node.asked.borrow();
    assert_eq!(asked[0].amount, "25500000");
    assert_eq!(asked[0].contract.as_deref(), Some(USDC));
}

#[test]
fn a_request_the_core_cannot_send_is_refused_before_the_node_is_asked() {
    let (fixture, wallet) = setup();
    let node = QuotingNode::new();
    let cases = [
        (
            TransferRequest {
                to: "0x12ab…zz".to_owned(),
                ..request(&wallet, "ETH", "0.4")
            },
            TransferError::BadAddress,
        ),
        (request(&wallet, "ETH", "0"), TransferError::BadAmount),
        (request(&wallet, "ETH", "1.2.3"), TransferError::BadAmount),
        (
            request(&wallet, "USDC", "0.0000001"),
            TransferError::BadAmount,
        ),
        (request(&wallet, "XYZ", "1"), TransferError::Unsupported),
        (
            TransferRequest {
                network: "evm:999".to_owned(),
                ..request(&wallet, "ETH", "1")
            },
            TransferError::Unsupported,
        ),
        (
            TransferRequest {
                network: "bitcoin".to_owned(),
                ..request(&wallet, "BTC", "1")
            },
            TransferError::Unsupported,
        ),
        (
            request("00000000-0000-4000-8000-000000000099", "ETH", "1"),
            TransferError::UnknownWallet,
        ),
    ];
    for (asked, expected) in cases {
        let got = quote_with(&fixture, &node, &asked, SystemClock.now_ms()).0;
        assert_eq!(got, Err(expected), "{asked:?}");
    }
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn a_solana_transfer_is_not_a_task_of_the_core_yet() {
    let (fixture, wallet) = setup();
    let node = QuotingNode::new();
    for asset in ["SOL", "USDC"] {
        let asked = TransferRequest {
            network: "solana".to_owned(),
            ..request(&wallet, asset, "1")
        };
        let got = quote_with(&fixture, &node, &asked, SystemClock.now_ms()).0;
        assert_eq!(got, Err(TransferError::Unsupported), "{asset}");
    }
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn no_price_a_silent_node_and_a_locked_vault_refuse_the_quote() {
    let (fixture, wallet) = setup();
    let bnb = TransferRequest {
        network: "evm:56".to_owned(),
        ..request(&wallet, "BNB", "1")
    };
    let now = SystemClock.now_ms();
    assert_eq!(
        quote_with(&fixture, &QuotingNode::new(), &bnb, now).0,
        Err(TransferError::NoPrice)
    );
    let silent = QuotingNode {
        answer: Err(SendError::Network),
        ..QuotingNode::new()
    };
    let eth = request(&wallet, "ETH", "1");
    assert_eq!(
        quote_with(&fixture, &silent, &eth, now).0,
        Err(TransferError::NetworkUnavailable)
    );
    fixture
        .call(|v| {
            v.lock();
            Ok(())
        })
        .0
        .expect("locks");
    assert_eq!(
        quote_with(&fixture, &QuotingNode::new(), &eth, now).0,
        Err(TransferError::Locked)
    );
}

#[test]
fn an_amount_is_plain_digits_within_the_decimals_of_its_asset() {
    assert_eq!(
        base_units("0.40", 18).as_deref(),
        Some("400000000000000000")
    );
    assert_eq!(base_units("25.5", 6).as_deref(), Some("25500000"));
    assert_eq!(base_units("007", 0).as_deref(), Some("7"));
    assert_eq!(base_units(".5", 1).as_deref(), Some("5"));
    for bad in [
        "",
        ".",
        "1.",
        "0",
        "0.000",
        "-1",
        "1e3",
        "1,5",
        "0.1234567",
        " 1",
    ] {
        assert_eq!(base_units(bad, 6), None, "{bad}");
    }
}
