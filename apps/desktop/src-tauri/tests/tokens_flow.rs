//! N09 criteria 1 and 3 on Ethereum (ADR 0098) with the real sidecar and recorded answers: a contract outside the
//! token list that came in to a wallet (the recorded history) is found by the daily discovery, described once
//! (`symbol()`, `decimals()`) and read with the balances. Nobody prices it and the wallet never bought it, so it is
//! spam: kept in `balances`, hidden from the panel and the sums until the person shows it. Solana, TON and Sui find
//! theirs in `sol_data_flow.rs`, `ton_data_flow.rs` and `sui_data_flow.rs`.

mod common;

use common::Scratch;
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets};
use obsyd_core::commands::{
    Source, SourceKind, TokenVisibility, VaultHandle, refresh_history_with, refresh_portfolio_with,
    set_token_hidden_with,
};
use obsyd_core::db::{Balances, Database, FoundTokens, Portfolio, Wallets};
use obsyd_core::sidecar::Tap;

const T1: &str = "2026-11-19T10:00:00Z";
const T2: &str = "2026-11-19T10:10:00Z";
const FOUND: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn ethereum_at(url: &str) -> Source {
    Source {
        name: "Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: url.to_owned(),
        symbol: "ETH".to_owned(),
        history_url: Some(url.to_owned()),
        last_data: None,
        kind: SourceKind::Evm,
    }
}

fn found_row(db: &Database, wallet: &str) -> Option<(String, u32, String)> {
    let rows = Balances::new(db.clone()).for_wallet(wallet).expect("reads");
    rows.into_iter()
        .find(|b| b.asset == FOUND)
        .map(|b| (b.amount_raw, b.decimals, b.fetched_at))
}

fn calls(tap: &Tap, method: &str) -> usize {
    let traffic = String::from_utf8_lossy(&tap.lock().expect("tap").clone()).into_owned();
    traffic.matches(&format!("\"method\":\"{method}\"")).count()
}

#[test]
fn a_contract_that_came_in_is_found_described_once_and_hidden_as_spam_until_shown() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_vector_wallets(&vault);
    let server = RecordedServer::start();
    let (sidecar, tap) = tapped_sidecar();
    let node = node_of(&sidecar);
    let sources = [ethereum_at(&server.url)];
    let db = database(&vault);
    let wallet = Wallets::new(db.clone())
        .find("evm", WALLET)
        .expect("reads")
        .expect("stored")
        .id;

    refresh_history_with(&vault, &node, &sources, None, T1)
        .0
        .expect("reads the history");
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let thousand = "1000000000000000000000".to_owned();
    assert_eq!(
        found_row(&db, &wallet),
        Some((thousand.clone(), 18, T1.to_owned()))
    );
    let meta = FoundTokens::new(db.clone()).meta("evm:1").expect("reads");
    assert_eq!(meta[FOUND].symbol.as_deref(), Some("FICT"));

    // Criterion 3: an unpriced airdrop is hidden from the panel and adds nothing to the sums.
    let shown = common::tokens::shown(&db, &wallet);
    assert!(shown.iter().all(|(asset, ..)| asset != FOUND), "{shown:?}");
    let before = Portfolio::new(db.clone())
        .totals()
        .expect("reads")
        .by_network;

    // The next refresh is not a discovery: the kept token is read again, never described again.
    refresh_portfolio_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes again");
    assert_eq!(found_row(&db, &wallet), Some((thousand, 18, T2.to_owned())));
    assert_eq!(calls(&tap, "evm.tokenMeta"), 1, "described once");
    assert_eq!(
        calls(&tap, "evm.tokenBalances"),
        2,
        "read with every refresh"
    );

    // The person shows it: in the panel under its symbol, still without a value.
    let request = TokenVisibility {
        network: "evm:1".to_owned(),
        token: FOUND.to_owned(),
        hidden: Some(false),
    };
    vault
        .call(|v| Ok(set_token_hidden_with(v, &request)))
        .0
        .expect("runs")
        .expect("shows");
    let shown = common::tokens::shown(&db, &wallet);
    assert!(
        shown.contains(&(FOUND.to_owned(), Some("FICT".to_owned()), false)),
        "{shown:?}"
    );
    let after = Portfolio::new(db).totals().expect("reads").by_network;
    assert_eq!(after, before, "a token without a price is not counted");
}
