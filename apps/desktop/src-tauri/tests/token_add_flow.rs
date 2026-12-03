//! W11 criterion 1 (ADR 0103) with the real sidecar and recorded answers: a token added by its contract is described
//! by the node once, kept on the wallet and shown, and the next balance refresh reads it with no history at all —
//! the way a token comes on BSC, Arbitrum or Base, where no keyless explorer finds it.
mod common;

use common::Scratch;
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets};
use obsyd_core::commands::{
    AddedToken, FoundNode, Source, SourceKind, TokenByContract, VaultHandle, add_token_with,
    refresh_portfolio_with,
};
use obsyd_core::db::{Balances, Database, Wallets};

const T1: &str = "2026-11-19T10:00:00Z";
/// The fictional token of the recorded answers, typed in lower case.
const TYPED: &str = "0xdbf03b407c01e7cd3cbea99509d93f8dddc8c6fb";
const FOUND: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

#[test]
fn a_token_added_by_its_contract_is_read_by_the_next_refresh_and_shown() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_vector_wallets(&vault);
    let server = RecordedServer::start();
    let (sidecar, _tap) = tapped_sidecar();
    let node = node_of(&sidecar);
    let db = database(&vault);
    let wallet = Wallets::new(db.clone())
        .find("evm", WALLET)
        .expect("reads")
        .expect("stored")
        .id;
    // The core resolves the public Ethereum node; the recorded server stands in for it.
    let ask = |_: &str, tokens: &[String]| node.evm_token_meta(&server.url, tokens);
    let request = TokenByContract {
        wallet_id: wallet.clone(),
        network: "evm:1".to_owned(),
        contract: TYPED.to_owned(),
    };
    let added = add_token_with(&vault, &ask, &request, T1).0;
    assert_eq!(
        added,
        Ok(AddedToken {
            name: "FICT".to_owned()
        })
    );
    let sources = [Source {
        name: "Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: server.url.clone(),
        symbol: "ETH".to_owned(),
        history_url: None,
        last_data: None,
        kind: SourceKind::Evm,
    }];
    refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    let held = Balances::new(db.clone())
        .for_wallet(&wallet)
        .expect("reads");
    let row = held
        .iter()
        .find(|b| b.asset == FOUND)
        .expect("read with the balances");
    assert_eq!(row.amount_raw, "1000000000000000000000");
    let shown = common::tokens::shown(&db, &wallet);
    assert!(
        shown.contains(&(FOUND.to_owned(), Some("FICT".to_owned()), false)),
        "shown although nobody prices it: {shown:?}"
    );
}
