//! From the explorer's items to history rows (N02, ADR 0038): direction, status, fee, time, asset and amounts.

use super::normalize::{Wallet, transactions, transfers};
use super::tokens::tokens_of;
use super::{RawTransaction, RawTransfer};
use crate::commands::NodeError;
use crate::db::{TxDirection, TxStatus};
use crate::signer::evm::EvmAddress;

const WALLET: &str = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const OTHER: &str = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const USDC: &str = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const UNLISTED: &str = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";
const NOW: &str = "2026-11-19T12:00:00Z";

fn wallet() -> Wallet<'static> {
    Wallet {
        id: "wallet-1",
        address: EvmAddress::parse(WALLET).expect("a vector address"),
        network_key: "evm:1",
        native_symbol: "ETH",
        tokens: tokens_of("evm:1"),
        now: NOW,
    }
}

fn hash(digit: char) -> String {
    format!("0x{}", digit.to_string().repeat(64))
}

fn tx(from: &str, to: Option<&str>, status: Option<&str>) -> RawTransaction {
    RawTransaction {
        hash: hash('A'),
        from: from.to_owned(),
        to: to.map(str::to_owned),
        value: "250000000000000000".to_owned(),
        fee: Some("21000000000000".to_owned()),
        status: status.map(str::to_owned),
        timestamp: Some("2026-11-10T12:00:00.000000Z".to_owned()),
    }
}

fn transfer(from: &str, to: &str, token: &str, value: &str) -> RawTransfer {
    RawTransfer {
        hash: hash('6'),
        from: from.to_owned(),
        to: to.to_owned(),
        value: value.to_owned(),
        decimals: Some("6".to_owned()),
        token: token.to_owned(),
        timestamp: Some("2026-11-11T12:00:00Z".to_owned()),
    }
}

#[test]
fn ethereum_reads_ten_known_tokens_and_other_networks_none() {
    let list = tokens_of("evm:1");
    assert_eq!(
        list.iter().map(|t| t.symbol.as_str()).collect::<Vec<_>>(),
        [
            "USDC", "USDT", "DAI", "WETH", "WBTC", "LINK", "UNI", "AAVE", "LDO", "ENA"
        ]
    );
    for token in list {
        let parsed = EvmAddress::parse(&token.address).expect("a valid address");
        assert_eq!(parsed.to_string(), token.address, "written in EIP-55");
        assert!(token.decimals <= 36);
    }
    assert!(tokens_of("evm:31337").is_empty());
}

#[test]
fn an_outgoing_transaction_pays_the_fee_and_an_incoming_one_does_not() {
    let rows = transactions(&wallet(), &[tx(WALLET, Some(OTHER), Some("ok"))]).expect("reads");
    assert_eq!(rows[0].direction, TxDirection::Out);
    assert_eq!(
        rows[0].fee.as_ref().map(|f| (f.raw.as_str(), f.decimals)),
        Some(("21000000000000", 18))
    );
    assert_eq!(rows[0].asset, "ETH");
    assert_eq!(rows[0].decimals, 18);
    assert_eq!(rows[0].hash, hash('a'), "hashes are stored in lower case");
    assert_eq!(rows[0].ts, "2026-11-10T12:00:00Z");
    assert_eq!(
        (rows[0].wallet_id.as_str(), rows[0].chain_key.as_str()),
        ("wallet-1", "evm:1")
    );
    let lower_case_wallet = WALLET.to_ascii_lowercase();
    let rows = transactions(
        &wallet(),
        &[tx(OTHER, Some(&lower_case_wallet), Some("ok"))],
    )
    .expect("reads");
    assert_eq!(rows[0].direction, TxDirection::In);
    assert_eq!(rows[0].fee, None);
    let rows = transactions(&wallet(), &[tx(WALLET, Some(WALLET), Some("ok"))]).expect("reads");
    assert_eq!(rows[0].direction, TxDirection::SelfTransfer);
}

#[test]
fn the_status_is_confirmed_failed_or_pending_and_a_pending_one_takes_the_fetch_time() {
    let statuses = [
        (Some("ok"), TxStatus::Confirmed),
        (Some("error"), TxStatus::Failed),
        (None, TxStatus::Pending),
    ];
    for (status, expected) in statuses {
        let rows = transactions(&wallet(), &[tx(WALLET, Some(OTHER), status)]).expect("reads");
        assert_eq!(rows[0].status, expected);
    }
    let mut pending = tx(WALLET, None, None);
    pending.timestamp = None;
    pending.fee = None;
    let rows = transactions(&wallet(), &[pending]).expect("reads");
    assert_eq!(rows[0].ts, NOW);
    assert_eq!(rows[0].fee, None);
}

#[test]
fn an_item_the_wallet_is_not_part_of_is_skipped() {
    let rows = transactions(&wallet(), &[tx(OTHER, Some(OTHER), Some("ok"))]).expect("reads");
    assert!(rows.is_empty());
}

#[test]
fn a_malformed_item_refuses_the_whole_page() {
    let mut bad_hash = tx(WALLET, Some(OTHER), Some("ok"));
    bad_hash.hash = "0x12".to_owned();
    let mut bad_value = tx(WALLET, Some(OTHER), Some("ok"));
    bad_value.value = "1.5".to_owned();
    let mut bad_fee = tx(WALLET, Some(OTHER), Some("ok"));
    bad_fee.fee = Some("-1".to_owned());
    let mut bad_time = tx(WALLET, Some(OTHER), Some("ok"));
    bad_time.timestamp = Some("yesterday".to_owned());
    let bad_party = tx("nobody", Some(OTHER), Some("ok"));
    for item in [bad_hash, bad_value, bad_fee, bad_time, bad_party] {
        let page = [tx(WALLET, Some(OTHER), Some("ok")), item];
        assert_eq!(
            transactions(&wallet(), &page).err(),
            Some(NodeError::Network)
        );
    }
}

#[test]
fn a_listed_token_is_its_symbol_and_two_transfers_of_one_hash_add_up() {
    let rows = transfers(
        &wallet(),
        &[
            transfer(OTHER, WALLET, USDC, "2500000"),
            transfer(OTHER, WALLET, USDC, "500000"),
        ],
    )
    .expect("reads");
    assert_eq!(rows.len(), 1);
    assert_eq!(
        (rows[0].asset.as_str(), rows[0].amount_raw.as_str()),
        ("USDC", "3000000")
    );
    assert_eq!(rows[0].decimals, 6);
    assert_eq!(rows[0].direction, TxDirection::In);
    assert_eq!(rows[0].status, TxStatus::Confirmed);
    assert_eq!(rows[0].fee, None);
}

#[test]
fn an_unlisted_token_is_its_contract_and_without_decimals_it_is_skipped() {
    let mut spam = transfer(OTHER, WALLET, &UNLISTED.to_ascii_lowercase(), "1000");
    spam.decimals = Some("18".to_owned());
    let rows = transfers(&wallet(), &[spam.clone()]).expect("reads");
    assert_eq!(
        rows[0].asset, UNLISTED,
        "the contract in EIP-55, never its name"
    );
    assert_eq!(rows[0].decimals, 18);
    for decimals in [None, Some("x".to_owned()), Some("300".to_owned())] {
        let mut odd = spam.clone();
        odd.decimals = decimals;
        assert!(transfers(&wallet(), &[odd]).expect("reads").is_empty());
    }
}

#[test]
fn large_amounts_add_up_exactly() {
    let big = "999999999999999999999999999999";
    let rows = transfers(
        &wallet(),
        &[
            transfer(WALLET, OTHER, USDC, big),
            transfer(WALLET, OTHER, USDC, "1"),
        ],
    )
    .expect("reads");
    assert_eq!(rows[0].amount_raw, "1000000000000000000000000000000");
    assert_eq!(rows[0].direction, TxDirection::Out);
}
