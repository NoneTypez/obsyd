//! Criterion 3 of N09 (ADR 0098): a found token with no price that the wallet never bought or sent is spam and the
//! panel does not show it; a token without a price adds nothing to the sums; the person's choice overrides the rule,
//! and a token the person hid is not valued either.

use super::found_tokens_tests::{entry, wallet};
use super::test_support::memory_database;
use super::{
    BalanceUpdate, Balances, Database, FoundTokens, Portfolio, PriceUpdate, Prices, TokenMeta,
    Transactions, TxDirection, WalletDetail,
};

const T0: &str = "2026-12-03T10:00:00Z";
const DROP: &str = "0x00000000000000000000000000000000000D60F7";
const GOOD: &str = "0x0000000000000000000000000000000000000600";

fn held(wallet_id: &str, asset: &str, raw: &str) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals: 6,
        keep_zero: false,
    }
}

fn known(database: &Database, token: &str) {
    FoundTokens::new(database.clone())
        .put_meta(
            &[TokenMeta {
                chain_key: "evm:1".to_owned(),
                token: token.to_owned(),
                symbol: Some("TKN".to_owned()),
                decimals: 6,
                program: None,
            }],
            T0,
        )
        .expect("knows the token");
}

fn shown(database: &Database, wallet_id: &str) -> Vec<String> {
    WalletDetail::new(database.clone())
        .assets(wallet_id)
        .expect("reads")
        .into_iter()
        .map(|a| a.asset)
        .collect()
}

/// A wallet with the airdrop `DROP`, the listed USDC and the found `GOOD`, all without a price.
fn airdropped() -> (Database, String) {
    let database = memory_database();
    let id = wallet(&database, 7);
    known(&database, DROP);
    known(&database, GOOD);
    Balances::new(database.clone())
        .write(
            &[
                held(&id, DROP, "1000"),
                held(&id, "USDC", "5"),
                held(&id, GOOD, "9"),
            ],
            T0,
        )
        .expect("writes balances");
    Transactions::new(database.clone())
        .write(&[entry(&id, "0xd1", DROP, TxDirection::In)])
        .expect("writes the airdrop");
    (database, id)
}

#[test]
fn unpriced_found_tokens_nobody_bought_are_hidden_and_a_listed_one_is_not() {
    let (database, id) = airdropped();
    assert_eq!(shown(&database, &id), vec!["USDC".to_owned()]);
}

#[test]
fn a_token_bought_in_a_swap_or_sent_away_is_not_spam() {
    let (database, id) = airdropped();
    let history = Transactions::new(database.clone());
    history
        .write(&[
            entry(&id, "0xs1", "ETH", TxDirection::Out),
            entry(&id, "0xs1", GOOD, TxDirection::In),
        ])
        .expect("writes a swap");
    history
        .write(&[entry(&id, "0xs2", DROP, TxDirection::Out)])
        .expect("sends the airdrop away");
    assert_eq!(shown(&database, &id).len(), 3);
}

#[test]
fn the_persons_choice_overrides_the_rule() {
    let (database, id) = airdropped();
    let tokens = FoundTokens::new(database.clone());
    tokens
        .set_hidden("evm:1", DROP, Some(false))
        .expect("shows");
    tokens.set_hidden("evm:1", GOOD, Some(true)).expect("hides");
    assert_eq!(
        shown(&database, &id),
        vec![DROP.to_owned(), "USDC".to_owned()]
    );
}

#[test]
fn a_token_without_a_price_or_hidden_adds_nothing_to_the_sums() {
    let (database, id) = airdropped();
    Prices::new(database.clone())
        .write(
            &[PriceUpdate {
                asset: GOOD.to_owned(),
                usd_raw: "2".to_owned(),
                usd_decimals: 0,
                change_24h_bp: None,
            }],
            T0,
        )
        .expect("prices GOOD");
    let portfolio = Portfolio::new(database.clone());
    let priced = vec![
        ("evm:1".to_owned(), GOOD.to_owned()),
        ("evm:1".to_owned(), DROP.to_owned()),
    ];
    assert_eq!(portfolio.revalue(&priced).expect("values"), 1);
    let total = portfolio.totals().expect("adds up").total.expect("a total");
    assert_eq!((total.raw.as_str(), total.decimals), ("18", 6));
    assert!(shown(&database, &id).contains(&GOOD.to_owned()));
    FoundTokens::new(database.clone())
        .set_hidden("evm:1", GOOD, Some(true))
        .expect("hides");
    assert_eq!(portfolio.revalue(&priced).expect("values"), 0);
    assert_eq!(portfolio.totals().expect("adds up").total, None);
}
