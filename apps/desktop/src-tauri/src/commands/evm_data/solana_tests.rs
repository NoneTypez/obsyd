//! Solana through the refresh of every network (N04, ADR 0055): a Solana wallet is read from its node into `balances`
//! and `transactions` under the network key `solana`, beside the other wallets; a node of another cluster or a
//! silent one is named in the report and keeps the last data.

use super::balances::refresh_balances_with;
use super::fake_node::{FakeNode, LATER, NOW, ethereum};
use super::fake_sol::{TOKEN_ACCOUNT, signature_of, solana_at};
use super::history::refresh_history_with;
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::{ChainKey, GenerateWallets, generate_with};
use crate::db::{Balances, Database, Transactions, TxDirection, TxStatus};
use crate::vault::VaultState;

fn wallets(fixture: &Fixture, chain: ChainKey, count: u32) -> Vec<(String, String)> {
    let request = GenerateWallets { chain, count };
    let created = fixture.call(|v| Ok(generate_with(v, &request))).0;
    let created = created.expect("call").expect("generates");
    created.into_iter().map(|w| (w.id, w.address)).collect()
}

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(matches!(v.status()?, VaultState::Unlocked).then(|| v.store_mut().database())))
        .0
        .expect("call")
        .expect("open")
}

fn balances(fixture: &Fixture, wallet: &str) -> Vec<(String, String, String, u32, String)> {
    let rows = Balances::new(database(fixture))
        .for_wallet(wallet)
        .expect("reads");
    rows.into_iter()
        .map(|b| (b.chain_key, b.asset, b.amount_raw, b.decimals, b.fetched_at))
        .collect()
}

#[test]
fn a_solana_wallet_gets_its_sol_and_listed_tokens_beside_the_evm_wallets() {
    let fixture = opened();
    let evm = wallets(&fixture, ChainKey::Evm, 1);
    let sol = wallets(&fixture, ChainKey::Solana, 2);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), solana_at("http://sol")];
    let report = refresh_balances_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, Vec::<String>::new());
    let row = |asset: &str, amount: &str, decimals: u32| {
        (
            "solana".to_owned(),
            asset.to_owned(),
            amount.to_owned(),
            decimals,
            NOW.to_owned(),
        )
    };
    let mut second = balances(&fixture, &sol[1].0);
    second.sort();
    assert_eq!(
        second,
        [row("SOL", "2000000000", 9), row("USDC", "5000000", 6)]
    );
    assert!(balances(&fixture, &evm[0].0).iter().all(|b| b.0 == "evm:1"));
    assert_eq!(node.asked("sol_balances"), ["sol_balances http://sol 2 2"]);
    assert_eq!(node.asked("genesis"), ["genesis http://sol"]);
    assert!(node.asked("chainId http://sol").is_empty());
}

#[test]
fn a_node_of_another_cluster_or_a_silent_one_is_named_and_writes_nothing() {
    let fixture = opened();
    let sol = wallets(&fixture, ChainKey::Solana, 1);
    let node = FakeNode::new(1);
    let mainnet = [solana_at("http://sol")];
    refresh_balances_with(&fixture, &node, &mainnet, None, NOW)
        .0
        .expect("refreshes");
    let devnet = [solana_at("http://devnet")];
    let report = refresh_balances_with(&fixture, &node, &devnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Solana"]);
    assert!(node.asked("sol_balances http://devnet").is_empty());
    node.down.set(true);
    let report = refresh_balances_with(&fixture, &node, &mainnet, None, LATER).0;
    assert_eq!(report.expect("refreshes").failed, ["Solana"]);
    assert!(balances(&fixture, &sol[0].0).iter().all(|b| b.4 == NOW));
}

/// A stored row as the test compares it.
type Shape<'a> = (&'a str, &'a str, &'a str, u32, TxDirection, TxStatus);

fn shape<'a>(rows: &'a [crate::db::Transaction], hash: &str) -> Shape<'a> {
    let row = rows.iter().find(|r| r.hash == hash).expect("stored");
    (
        row.chain_key.as_str(),
        row.asset.as_str(),
        row.amount_raw.as_str(),
        row.decimals,
        row.direction,
        row.status,
    )
}

#[test]
fn solana_history_reads_the_wallet_and_its_token_account_and_stops_at_a_settled_entry() {
    let fixture = opened();
    let sol = wallets(&fixture, ChainKey::Solana, 1);
    let node = FakeNode::new(1);
    let sources = [ethereum("http://eth"), solana_at("http://sol")];
    let report = refresh_history_with(&fixture, &node, &sources, None, NOW).0;
    assert_eq!(report.expect("refreshes").written, 4);
    let rows = Transactions::new(database(&fixture))
        .for_wallet(&sol[0].0, 10, 0)
        .expect("reads");
    assert_eq!(
        shape(&rows, &signature_of(&sol[0].1, 0)),
        (
            "solana",
            "SOL",
            "1000000000",
            9,
            TxDirection::In,
            TxStatus::Confirmed
        )
    );
    assert_eq!(
        shape(&rows, &signature_of(TOKEN_ACCOUNT, 0)),
        (
            "solana",
            "USDC",
            "2000000",
            6,
            TxDirection::In,
            TxStatus::Confirmed
        )
    );
    assert!(
        node.asked("history").is_empty(),
        "no EVM wallet, no EVM feed"
    );
    refresh_history_with(&fixture, &node, &sources, None, LATER)
        .0
        .expect("refreshes");
    assert_eq!(
        node.asked("sol_history").len(),
        6,
        "the second refresh reads one page a feed"
    );
}

#[test]
fn a_silent_node_is_named_in_the_history_report() {
    let fixture = opened();
    wallets(&fixture, ChainKey::Solana, 1);
    let node = FakeNode::new(1);
    node.down.set(true);
    let report = refresh_history_with(&fixture, &node, &[solana_at("http://sol")], None, NOW).0;
    assert_eq!(report.expect("refreshes").failed, ["Solana"]);
}
