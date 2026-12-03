//! Found tokens (N09, ADR 0098): what a token is is cached once and for good, a wallet keeps at most
//! `MAX_FOUND_PER_WALLET` found tokens in a network, history gives the EVM candidates, the person's choice to show or
//! hide a token is kept.

use super::test_support::{add_secret, memory_database};
use super::{
    Database, FoundToken, FoundTokens, MAX_FOUND_PER_WALLET, NewTransaction, NewWallet, TokenMeta,
    Transactions, TxDirection, TxStatus, WalletOrigin, Wallets,
};

const T0: &str = "2026-12-03T10:00:00Z";
const T1: &str = "2026-12-03T11:00:00Z";
const CONTRACT: &str = "0x00000000000000000000000000000000000A11CE";

pub(super) fn wallet(database: &Database, n: u8) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: format!("0x{n:040x}"),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("adds a wallet")
}

fn meta(token: &str, symbol: Option<&str>, decimals: u32) -> TokenMeta {
    TokenMeta {
        chain_key: "evm:1".to_owned(),
        token: token.to_owned(),
        symbol: symbol.map(str::to_owned),
        decimals,
        program: None,
    }
}

fn found(wallet_id: &str, token: &str) -> FoundToken {
    FoundToken {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        token: token.to_owned(),
    }
}

pub(super) fn entry(
    wallet_id: &str,
    hash: &str,
    asset: &str,
    direction: TxDirection,
) -> NewTransaction {
    NewTransaction {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        hash: hash.to_owned(),
        direction,
        asset: asset.to_owned(),
        amount_raw: "5".to_owned(),
        decimals: 6,
        fee: None,
        status: TxStatus::Confirmed,
        ts: T0.to_owned(),
    }
}

#[test]
fn metadata_is_kept_once_and_only_a_missing_symbol_is_filled() {
    let tokens = FoundTokens::new(memory_database());
    assert_eq!(
        tokens
            .put_meta(&[meta(CONTRACT, None, 6)], T0)
            .expect("puts"),
        1
    );
    tokens
        .put_meta(&[meta(CONTRACT, Some("ALICE"), 9)], T1)
        .expect("puts again");
    tokens
        .put_meta(&[meta(CONTRACT, Some("OTHER"), 2)], T1)
        .expect("puts a third time");
    let known = tokens.meta("evm:1").expect("reads");
    assert_eq!(known[CONTRACT], meta(CONTRACT, Some("ALICE"), 6));
    assert!(
        !tokens
            .fill_symbol("evm:1", CONTRACT, "PRICE")
            .expect("fills")
    );
    tokens
        .put_meta(&[meta("0xB0B", None, 2)], T1)
        .expect("puts");
    assert!(tokens.fill_symbol("evm:1", "0xB0B", "BOB").expect("fills"));
    assert_eq!(
        tokens.meta("evm:1").expect("reads")["0xB0B"]
            .symbol
            .as_deref(),
        Some("BOB")
    );
    assert!(tokens.meta("evm:10").expect("reads").is_empty());
}

#[test]
fn a_wallet_keeps_at_most_the_limit_of_found_tokens_in_a_network() {
    let database = memory_database();
    let id = wallet(&database, 1);
    let tokens = FoundTokens::new(database);
    let many: Vec<FoundToken> = (0..MAX_FOUND_PER_WALLET + 3)
        .map(|n| found(&id, &format!("0x{n:040X}")))
        .collect();
    let report = tokens.track(&many, T0).expect("tracks");
    assert_eq!((report.added, report.capped), (MAX_FOUND_PER_WALLET, 3));
    let again = tokens.track(&many[..2], T1).expect("tracks the same again");
    assert_eq!((again.added, again.capped), (0, 0));
    assert_eq!(
        tokens.tracked("evm:1").expect("reads").len(),
        MAX_FOUND_PER_WALLET
    );
}

#[test]
fn incoming_contracts_of_history_are_candidates_once() {
    let database = memory_database();
    let id = wallet(&database, 1);
    Transactions::new(database.clone())
        .write(&[
            entry(&id, "0xa1", CONTRACT, TxDirection::In),
            entry(&id, "0xa2", CONTRACT, TxDirection::In),
            entry(&id, "0xa3", "USDC", TxDirection::In),
            entry(&id, "0xa4", "ETH", TxDirection::Out),
        ])
        .expect("writes history");
    let tokens = FoundTokens::new(database);
    let names = |tokens: &FoundTokens| -> Vec<(FoundToken, u32)> {
        let candidates = tokens.candidates("evm:1").expect("reads");
        candidates
            .into_iter()
            .map(|c| (c.found, c.decimals))
            .collect()
    };
    assert_eq!(
        names(&tokens),
        vec![(found(&id, CONTRACT), 6), (found(&id, "USDC"), 6)]
    );
    tokens.track(&[found(&id, CONTRACT)], T0).expect("tracks");
    assert_eq!(names(&tokens), vec![(found(&id, "USDC"), 6)]);
}

#[test]
fn the_choice_to_show_or_hide_is_kept_and_can_go_back_to_the_rule() {
    let tokens = FoundTokens::new(memory_database());
    assert!(
        !tokens
            .set_hidden("evm:1", CONTRACT, Some(true))
            .expect("unknown")
    );
    tokens
        .put_meta(&[meta(CONTRACT, Some("ALICE"), 6)], T0)
        .expect("puts");
    assert!(
        tokens
            .set_hidden("evm:1", CONTRACT, Some(true))
            .expect("hides")
    );
    assert_eq!(tokens.hidden("evm:1", CONTRACT).expect("reads"), Some(true));
    tokens
        .set_hidden("evm:1", CONTRACT, None)
        .expect("back to the rule");
    assert_eq!(tokens.hidden("evm:1", CONTRACT).expect("reads"), None);
}

#[test]
fn deleting_a_wallet_drops_what_was_found_on_it() {
    let database = memory_database();
    let id = wallet(&database, 1);
    let tokens = FoundTokens::new(database.clone());
    tokens.track(&[found(&id, CONTRACT)], T0).expect("tracks");
    database
        .with(|conn| Ok(conn.execute("DELETE FROM wallets WHERE id = ?1", [&id])?))
        .expect("deletes the wallet");
    assert!(tokens.tracked("evm:1").expect("reads").is_empty());
}
