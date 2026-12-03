//! «Add token by contract» (W11, ADR 0103): the core reads what the contract is once, keeps the token on the wallet
//! and shows it; every refusal comes before anything is stored, and the log names the network only.

use std::cell::Cell;

use super::token_add::{AddedToken, TokenByContract, add_token_with};
use super::{ChainKey, GenerateWallets, WalletError};
use crate::commands::NodeError;
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::tokens::ChainMeta;
use crate::db::{ActivityLog, FoundToken, FoundTokens, MAX_FOUND_PER_WALLET};
use crate::signer::evm::EvmAddress;

fn kept() -> String {
    EvmAddress::parse(TYPED).expect("an address").to_string()
}

const NOW: &str = "2026-12-03T10:00:00Z";
/// A fictional contract, typed in lower case; the core keeps it in EIP-55.
const TYPED: &str = "0x00000000000000000000000000000000000a11ce";
const LISTED_USDT: &str = "0x55d398326f99059fF775485246999027B3197955";

fn wallet(fixture: &Fixture, chain: ChainKey) -> String {
    let request = GenerateWallets { chain, count: 1 };
    let (made, _) = fixture.call(|v| Ok(super::generate_with(v, &request)));
    made.expect("runs").expect("generates").remove(0).id
}

fn request(wallet_id: &str, network: &str, contract: &str) -> TokenByContract {
    TokenByContract {
        wallet_id: wallet_id.to_owned(),
        network: network.to_owned(),
        contract: contract.to_owned(),
    }
}

type Answer = Result<Vec<ChainMeta>, NodeError>;

fn alice() -> Answer {
    Ok(vec![ChainMeta {
        symbol: Some(" ALICE ".to_owned()),
        decimals: Some(6),
    }])
}

fn add(
    fixture: &Fixture,
    request: &TokenByContract,
    answer: fn() -> Answer,
) -> (Result<AddedToken, WalletError>, u32) {
    let asked = Cell::new(0);
    let meta = |_: &str, tokens: &[String]| {
        asked.set(asked.get() + 1);
        assert_eq!(tokens, [kept()]);
        answer()
    };
    let (result, _) = add_token_with(fixture, &meta, request, NOW);
    (result, asked.get())
}

fn store(fixture: &Fixture) -> FoundTokens {
    let (database, _) = fixture.call(|v| Ok(v.store_mut().database()));
    FoundTokens::new(database.expect("database"))
}

#[test]
fn a_token_added_by_its_contract_is_described_kept_and_shown() {
    let fixture = opened();
    let id = wallet(&fixture, ChainKey::Evm);
    let (added, asked) = add(&fixture, &request(&id, "evm:56", TYPED), alice);
    assert_eq!(
        added,
        Ok(AddedToken {
            name: "ALICE".to_owned()
        })
    );
    assert_eq!(asked, 1);
    let found = store(&fixture);
    assert_eq!(
        found.tracked("evm:56").expect("reads"),
        [FoundToken {
            wallet_id: id.clone(),
            chain_key: "evm:56".to_owned(),
            token: kept(),
        }]
    );
    assert_eq!(found.meta("evm:56").expect("reads")[&kept()].decimals, 6);
    assert_eq!(found.hidden("evm:56", &kept()).expect("reads"), Some(false));
    // Added again: nothing to ask, the same answer.
    let (again, asked) = add(&fixture, &request(&id, "evm:56", TYPED), alice);
    assert_eq!(
        (again, asked),
        (
            Ok(AddedToken {
                name: "ALICE".to_owned()
            }),
            0
        )
    );
    let (log, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(10)));
    let log = log.expect("runs").expect("reads");
    let adds: Vec<_> = log.iter().filter(|e| e.action == "token_add").collect();
    assert_eq!(adds.len(), 2);
    assert!(adds.iter().all(|e| e.details == "network=evm:56"));
}

fn no_decimals() -> Answer {
    Ok(vec![ChainMeta {
        symbol: Some("NOPE".to_owned()),
        decimals: None,
    }])
}

fn silent() -> Answer {
    Err(NodeError::Network)
}

/// A request, what the node would answer, and the refusal expected.
type Case = (TokenByContract, fn() -> Answer, WalletError);

fn refusals(evm: &str, solana: &str) -> [Case; 7] {
    [
        (
            request(evm, "evm:56", "0x12"),
            alice,
            WalletError::NotAContract,
        ),
        (
            request(evm, "evm:999", TYPED),
            alice,
            WalletError::UnknownNetwork,
        ),
        (
            request(evm, "solana", TYPED),
            alice,
            WalletError::UnknownNetwork,
        ),
        (
            request(evm, "evm:56", LISTED_USDT),
            alice,
            WalletError::TokenListed,
        ),
        (
            request(solana, "evm:56", TYPED),
            alice,
            WalletError::UnknownWallet,
        ),
        (
            request(evm, "evm:56", TYPED),
            no_decimals,
            WalletError::NotAToken,
        ),
        (
            request(evm, "evm:56", TYPED),
            silent,
            WalletError::NetworkUnavailable,
        ),
    ]
}

#[test]
fn every_refusal_comes_before_anything_is_stored() {
    let fixture = opened();
    let evm = wallet(&fixture, ChainKey::Evm);
    let solana = wallet(&fixture, ChainKey::Solana);
    for (request, answer, refusal) in refusals(&evm, &solana) {
        let refused = add(&fixture, &request, answer).0;
        assert_eq!(refused, Err(refusal), "{}", request.contract);
    }
    assert!(store(&fixture).tracked("evm:56").expect("reads").is_empty());
    assert!(store(&fixture).meta("evm:56").expect("reads").is_empty());
}

#[test]
fn a_wallet_at_the_limit_of_found_tokens_takes_no_more() {
    let fixture = opened();
    let id = wallet(&fixture, ChainKey::Evm);
    let full: Vec<FoundToken> = (0..MAX_FOUND_PER_WALLET)
        .map(|n| FoundToken {
            wallet_id: id.clone(),
            chain_key: "evm:56".to_owned(),
            token: format!("0x{n:040X}"),
        })
        .collect();
    store(&fixture).track(&full, NOW).expect("tracks");
    let (added, asked) = add(&fixture, &request(&id, "evm:56", TYPED), alice);
    assert_eq!((added, asked), (Err(WalletError::TokenLimit), 0));
}
