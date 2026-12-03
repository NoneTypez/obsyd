//! What a refresh does with the tokens a network answered outside the list (N09, ADR 0098): a new token is asked
//! about once (at most `META_PER_ROUND` a round), kept within the wallet's limit, written with its own decimals; a
//! kept token the answer no longer names falls to zero; a symbol the chain gives is cleaned or dropped.

use super::settle::{ChainMeta, Held, Known, MetaRule, settle};
use super::{META_PER_ROUND, clean_symbol, display_name};
use crate::db::{FoundToken, MAX_FOUND_PER_WALLET, TokenMeta, Wallet, WalletOrigin};

const CHAIN: &str = "solana";

fn wallet(n: u8) -> Wallet {
    Wallet {
        id: format!("w{n}"),
        profile_id: None,
        chain_key: "solana".to_owned(),
        address: format!("address{n}"),
        secret_id: crate::vault::SecretId(1),
        origin: WalletOrigin::Generated,
        label: String::new(),
    }
}

fn held(token: &str, amount: &str, decimals: Option<u32>) -> Held {
    Held {
        token: token.to_owned(),
        amount: Some(amount.to_owned()),
        decimals,
        token2022: false,
    }
}

fn meta(token: &str, symbol: Option<&str>, decimals: u32) -> TokenMeta {
    TokenMeta {
        chain_key: CHAIN.to_owned(),
        token: token.to_owned(),
        symbol: symbol.map(str::to_owned),
        decimals,
        program: None,
    }
}

fn kept(wallet: &str, token: &str) -> FoundToken {
    FoundToken {
        wallet_id: wallet.to_owned(),
        chain_key: CHAIN.to_owned(),
        token: token.to_owned(),
    }
}

const RULE: MetaRule = MetaRule {
    per_call: 100,
    default_decimals: None,
};

fn rows(settled: &super::settle::Settled) -> Vec<(String, String, String, u32)> {
    settled
        .rows
        .iter()
        .map(|r| {
            (
                r.wallet_id.clone(),
                r.asset.clone(),
                r.amount_raw.clone(),
                r.decimals,
            )
        })
        .collect()
}

#[test]
fn a_new_token_is_asked_about_once_kept_and_written_with_its_decimals() {
    let known = Known::new(CHAIN, vec![], vec![]);
    let mut asked = Vec::new();
    let mut lookup = |tokens: &[String]| {
        asked.push(tokens.to_vec());
        Some(vec![ChainMeta {
            symbol: Some("FICT".to_owned()),
            decimals: Some(9),
        }])
    };
    let settled = settle(
        &known,
        &[wallet(1)],
        &[vec![held("MINT", "42", None)]],
        &mut lookup,
        RULE,
    );
    assert_eq!(asked, vec![vec!["MINT".to_owned()]]);
    assert_eq!(
        rows(&settled),
        [("w1".to_owned(), "MINT".to_owned(), "42".to_owned(), 9)]
    );
    assert_eq!(settled.metas, [meta("MINT", Some("FICT"), 9)]);
    assert_eq!(settled.found, [kept("w1", "MINT")]);
}

#[test]
fn the_answers_decimals_stand_when_the_lookup_fails_and_a_token_without_any_is_left_out() {
    let known = Known::new(CHAIN, vec![], vec![]);
    let mut lookup = |_: &[String]| None;
    let answer = vec![held("A", "5", Some(6)), held("B", "7", None)];
    let settled = settle(&known, &[wallet(1)], &[answer], &mut lookup, RULE);
    assert_eq!(
        rows(&settled),
        [("w1".to_owned(), "A".to_owned(), "5".to_owned(), 6)]
    );
    assert_eq!(settled.metas, [meta("A", None, 6)]);
    assert_eq!(settled.found, [kept("w1", "A")]);
}

#[test]
fn a_wallet_at_its_limit_keeps_its_tokens_and_takes_no_new_one() {
    let full: Vec<FoundToken> = (0..MAX_FOUND_PER_WALLET)
        .map(|n| kept("w1", &format!("T{n}")))
        .collect();
    let metas = (0..MAX_FOUND_PER_WALLET)
        .map(|n| meta(&format!("T{n}"), None, 2))
        .collect();
    let known = Known::new(CHAIN, metas, full);
    let mut lookup =
        |_: &[String]| -> Option<Vec<ChainMeta>> { panic!("nothing new is asked about") };
    let answer = vec![held("T0", "3", Some(2)), held("NEW", "9", Some(2))];
    let settled = settle(&known, &[wallet(1)], &[answer], &mut lookup, RULE);
    assert!(settled.found.is_empty());
    assert!(rows(&settled).contains(&("w1".to_owned(), "T0".to_owned(), "3".to_owned(), 2)));
    assert!(!rows(&settled).iter().any(|r| r.1 == "NEW"));
}

#[test]
fn a_kept_token_the_answer_no_longer_names_falls_to_zero() {
    let known = Known::new(
        CHAIN,
        vec![meta("GONE", Some("G"), 4)],
        vec![kept("w1", "GONE")],
    );
    let mut lookup = |_: &[String]| None;
    let settled = settle(&known, &[wallet(1)], &[vec![]], &mut lookup, RULE);
    assert_eq!(
        rows(&settled),
        [("w1".to_owned(), "GONE".to_owned(), "0".to_owned(), 4)]
    );
    assert!(!settled.rows[0].keep_zero);
}

#[test]
fn at_most_a_rounds_worth_of_new_tokens_is_asked_about() {
    let known = Known::new(CHAIN, vec![], vec![]);
    let wallets: Vec<Wallet> = (0..2).map(wallet).collect();
    let answers: Vec<Vec<Held>> = (0..2)
        .map(|w| {
            (0..40)
                .map(|n| held(&format!("T{w}-{n:02}"), "1", None))
                .collect()
        })
        .collect();
    let mut asked = 0;
    let mut lookup = |tokens: &[String]| {
        asked += tokens.len();
        Some(
            tokens
                .iter()
                .map(|_| ChainMeta {
                    symbol: None,
                    decimals: Some(0),
                })
                .collect(),
        )
    };
    let rule = MetaRule {
        per_call: 20,
        default_decimals: None,
    };
    let settled = settle(&known, &wallets, &answers, &mut lookup, rule);
    assert_eq!(asked, META_PER_ROUND);
    assert_eq!(settled.found.len(), META_PER_ROUND);
}

#[test]
fn a_kept_token_whose_amount_was_not_read_keeps_its_row() {
    let known = Known::new(CHAIN, vec![meta("T", None, 4)], vec![kept("w1", "T")]);
    let mut lookup = |_: &[String]| None;
    let unread = Held {
        amount: None,
        ..held("T", "0", None)
    };
    let settled = settle(&known, &[wallet(1)], &[vec![unread]], &mut lookup, RULE);
    assert!(settled.rows.is_empty());
}

#[test]
fn a_symbol_is_kept_only_when_it_is_short_printable_text() {
    assert_eq!(clean_symbol(Some(" USDC ")), Some("USDC".to_owned()));
    assert_eq!(clean_symbol(Some("A\u{0}B")), None);
    assert_eq!(clean_symbol(Some("")), None);
    assert_eq!(clean_symbol(Some(&"X".repeat(33))), None);
    assert_eq!(clean_symbol(None), None);
}

#[test]
fn a_found_token_is_named_by_its_symbol_else_by_a_short_form() {
    assert_eq!(display_name("MINT", Some("FICT")), "FICT");
    assert_eq!(display_name("0xf1c7::fict::FICT", None), "FICT");
    assert_eq!(
        display_name("0x00000000000000000000000000000000000A11CE", None),
        "0x0000…11CE"
    );
    assert_eq!(display_name("SHORT", None), "SHORT");
}
