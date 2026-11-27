//! Sending (W07, ADR 0052) with a stand-in sidecar that builds the transaction and asks the real run book to sign
//! it: a run of one action without a project signs the transfer and ends `done`; a transaction that differs from
//! its claim is refused (criterion 2 through the command) and the run ends `failed`; so does a silent node.

use std::cell::RefCell;
use std::collections::VecDeque;

use super::node::{FeeEstimate, RunRef, SendError, TransferCall, TransferNode};
use super::receipt::Receipt;
use super::tests::{RECIPIENT, USDC, request, setup};
use super::{TransferError, send_with};
use crate::commands::runs::CachedPricing;
use crate::db::{ActivityLog, AllowKind, Database, RunStatus, Runs};
use crate::runs::{Claim, RunBook, RunError, SignRequest, TxKind};
use crate::signer::evm::tx::WireTx;
use crate::vault::{Clock, SystemClock};

/// The sidecar's part: build an EIP-1559 transaction for the call (or a tampered one) and have the core sign it.
pub struct SigningNode<'a> {
    pub(super) book: &'a RunBook,
    pub(super) database: Database,
    /// Adds one wei to the value the sidecar puts into the transaction.
    pub tamper: bool,
    pub silent: bool,
    /// Signs, then answers as a node that went silent (W07b): the transaction may have gone.
    pub lost: bool,
    /// What `evm.receipt` answers, in turn; none left is a silent node.
    pub receipts: RefCell<VecDeque<Receipt>>,
    pub runs: RefCell<Vec<RunRef>>,
    /// What the node was asked to send.
    pub calls: RefCell<Vec<TransferCall>>,
}

fn transfer_data(recipient: &str, amount: &str) -> String {
    let amount: u128 = amount.parse().expect("a small amount");
    format!(
        "0xa9059cbb{:0>64}{amount:064x}",
        recipient[2..].to_ascii_lowercase()
    )
}

fn wire(call: &TransferCall, tamper: bool) -> WireTx {
    let (to, value, data) = match &call.contract {
        None => (call.recipient.clone(), call.amount.clone(), "0x".to_owned()),
        Some(contract) => (
            contract.clone(),
            "0".to_owned(),
            transfer_data(&call.recipient, &call.amount),
        ),
    };
    let value = if tamper { format!("{value}1") } else { value };
    WireTx {
        chain_id: 1,
        nonce: 0,
        max_priority_fee_per_gas: "1000000000".to_owned(),
        max_fee_per_gas: "20000000000".to_owned(),
        gas: "65000".to_owned(),
        to,
        value,
        data,
    }
}

impl TransferNode for SigningNode<'_> {
    fn quote(&self, _: &TransferCall) -> Result<FeeEstimate, SendError> {
        Err(SendError::Network)
    }

    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError> {
        self.runs.borrow_mut().push(run.clone());
        self.calls.borrow_mut().push(call.clone());
        if self.silent {
            return Err(SendError::Network);
        }
        let request = SignRequest {
            run_id: run.run_id.clone(),
            wallet_id: run.wallet_id.clone(),
            network: run.network.clone(),
            kind: if call.contract.is_some() {
                TxKind::Token
            } else {
                TxKind::Native
            },
            tx: wire(call, self.tamper),
            claim: Claim {
                recipient: call.recipient.clone(),
                amount: call.amount.clone(),
                contract: call.contract.clone(),
            },
        };
        let now = SystemClock.now_ms();
        let pricing = CachedPricing::new(self.database.clone(), now);
        match self.book.sign(&self.database, &pricing, &request, now) {
            Ok(_) if self.lost => Err(SendError::Network),
            Ok(signed) => Ok(signed.hash),
            Err(RunError::NoPrice) => Err(SendError::NoPrice),
            Err(_) => Err(SendError::Refused),
        }
    }

    fn receipt(&self, _: &str, _: &str, _: &str) -> Result<Receipt, SendError> {
        self.receipts
            .borrow_mut()
            .pop_front()
            .ok_or(SendError::Network)
    }
}

pub fn node<'a>(book: &'a RunBook, database: &Database) -> SigningNode<'a> {
    SigningNode {
        book,
        database: database.clone(),
        tamper: false,
        silent: false,
        lost: false,
        receipts: RefCell::new(VecDeque::new()),
        runs: RefCell::new(Vec::new()),
        calls: RefCell::new(Vec::new()),
    }
}

pub fn database(fixture: &crate::commands::test_fixture::Fixture) -> Database {
    fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

pub const NOW: &dyn Fn() -> u64 = &|| SystemClock.now_ms();

#[test]
fn a_transfer_is_signed_in_a_run_of_one_action_without_a_project_that_ends_done() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let node = node(&book, &database);
    let sent = send_with(
        &fixture,
        &book,
        &node,
        &request(&wallet, "ETH", "0.40"),
        NOW,
    )
    .0
    .expect("sends");
    assert!(sent.hash.starts_with("0x") && sent.hash.len() == 66);
    let run = node.runs.borrow()[0].clone();
    assert_eq!(
        (run.wallet_id.as_str(), run.network.as_str()),
        (wallet.as_str(), "evm:1")
    );
    let runs = Runs::new(database.clone());
    let record = runs.get(&run.run_id).expect("the run");
    assert_eq!(
        (record.status, record.max_actions, record.actions_done),
        (RunStatus::Done, 1, 1)
    );
    let allow = runs.allow_list(&run.run_id).expect("allow list");
    assert_eq!(allow.len(), 1, "only the recipient");
    assert_eq!(allow[0].kind, AllowKind::Recipient);
    assert_eq!(allow[0].address.to_ascii_lowercase(), RECIPIENT);
    assert_eq!(book.active_count(), 0, "no key is held after the transfer");
    let last = runs
        .events(&run.run_id)
        .expect("events")
        .pop()
        .expect("an event");
    assert_eq!(last.message, format!("sent; hash={}", sent.hash));
    let audit = ActivityLog::new(database)
        .recent(1)
        .expect("reads")
        .remove(0);
    assert_eq!(audit.details, "network=evm:1; asset=ETH; result=sent");
}

#[test]
fn a_token_transfer_allows_its_contract_and_signs_the_transfer_call() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let node = node(&book, &database);
    send_with(
        &fixture,
        &book,
        &node,
        &request(&wallet, "USDC", "25.5"),
        NOW,
    )
    .0
    .expect("sends");
    let run = node.runs.borrow()[0].run_id.clone();
    let allow = Runs::new(database).allow_list(&run).expect("allow list");
    let contracts: Vec<_> = allow
        .iter()
        .filter(|a| a.kind == AllowKind::Contract)
        .collect();
    assert_eq!(contracts.len(), 1);
    assert_eq!(contracts[0].address, USDC);
}

#[test]
fn a_transaction_that_differs_from_its_claim_is_refused_and_the_run_fails() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let tampering = SigningNode {
        tamper: true,
        ..node(&book, &database)
    };
    let result = send_with(
        &fixture,
        &book,
        &tampering,
        &request(&wallet, "ETH", "0.40"),
        NOW,
    )
    .0;
    assert_eq!(result, Err(TransferError::Refused));
    let run = tampering.runs.borrow()[0].run_id.clone();
    let runs = Runs::new(database.clone());
    let record = runs.get(&run).expect("the run");
    assert_eq!((record.status, record.actions_done), (RunStatus::Failed, 0));
    let messages: Vec<String> = runs
        .events(&run)
        .expect("events")
        .into_iter()
        .map(|e| e.message)
        .collect();
    assert!(
        messages.contains(&"refused; reason=claim".to_owned()),
        "{messages:?}"
    );
    assert_eq!(
        messages.last().map(String::as_str),
        Some("failed; reason=refused")
    );
    assert_eq!(book.active_count(), 0);
    let audit = ActivityLog::new(database)
        .recent(1)
        .expect("reads")
        .remove(0);
    assert_eq!(audit.details, "network=evm:1; asset=ETH; result=failed");
}

#[test]
fn a_silent_node_ends_the_run_failed_and_drops_its_keys() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let silent = SigningNode {
        silent: true,
        ..node(&book, &database)
    };
    let result = send_with(
        &fixture,
        &book,
        &silent,
        &request(&wallet, "ETH", "0.40"),
        NOW,
    )
    .0;
    assert_eq!(result, Err(TransferError::NetworkUnavailable));
    let run = silent.runs.borrow()[0].run_id.clone();
    assert_eq!(
        Runs::new(database).get(&run).expect("the run").status,
        RunStatus::Failed
    );
    assert_eq!(book.active_count(), 0);
}

#[test]
fn nothing_is_allowed_for_a_request_the_core_cannot_send() {
    let (fixture, wallet) = setup();
    let database = database(&fixture);
    let book = RunBook::default();
    let node = node(&book, &database);
    let bad = super::TransferRequest {
        to: "0x12".to_owned(),
        ..request(&wallet, "ETH", "1")
    };
    assert_eq!(
        send_with(&fixture, &book, &node, &bad, NOW).0,
        Err(TransferError::BadAddress)
    );
    assert_eq!(crate::db::test_support::count_rows(&database, "runs"), 0);
    assert!(node.runs.borrow().is_empty());
}
