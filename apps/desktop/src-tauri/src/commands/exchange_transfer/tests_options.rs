//! What the transfer dialog offers (E06): the wallets a transfer acts on, the accounts and the right of the
//! paying key, the tokens with their networks. Read from the stored data; nothing is asked of an exchange.

use super::testing::Bench;
use super::*;

fn options(bench: &Bench, scope: &TransferScope) -> TransferOptions {
    options_with(&bench.fixture, scope).0.expect("options")
}

fn keys(options: &TransferOptions) -> Vec<&str> {
    options.tokens.iter().map(|t| t.key.as_str()).collect()
}

#[test]
fn a_deposit_from_the_card_acts_on_every_wallet_with_its_own_address_there() {
    let bench = Bench::new();
    let options = options(&bench, &bench.scope(TransferDirection::Deposit, None));
    assert_eq!(
        options.wallets, 3,
        "two EVM wallets and the Solana one; the third EVM wallet has none"
    );
    assert_eq!(options.wallet_label, None);
    let exchanges: Vec<(&str, &str)> = options
        .exchanges
        .iter()
        .map(|e| (e.id.as_str(), e.name.as_str()))
        .collect();
    assert_eq!(exchanges, vec![("binance", "Binance")]);
    assert_eq!(options.withdraw_right, None);
    assert!(options.supported);
    // What the wallets hold in networks the core can send in: ETH in two networks, USDC in one.
    let mut found = keys(&options);
    found.sort_unstable();
    assert_eq!(found, vec!["ETH@evm:1", "ETH@evm:42161", "USDC@evm:1"]);
    let eth = options
        .tokens
        .iter()
        .find(|t| t.key == "ETH@evm:42161")
        .expect("eth");
    assert_eq!(
        (eth.asset.as_str(), eth.network.as_str()),
        ("ETH", "Arbitrum")
    );
    assert!(eth.shows_network, "ETH is offered in two networks");
    assert_eq!(eth.decimals, 8);
    let usdc = options
        .tokens
        .iter()
        .find(|t| t.asset == "USDC")
        .expect("usdc");
    assert!(!usdc.shows_network);
    assert_eq!((usdc.decimals, &usdc.available), (6, &None));
}

#[test]
fn a_deposit_from_one_wallet_names_it_and_what_it_holds() {
    let bench = Bench::new();
    let first = bench.wallets[0].as_str();
    let scope = bench.scope(TransferDirection::Deposit, Some(&[first]));
    let options = options(&bench, &scope);
    assert_eq!(options.wallets, 1);
    assert_eq!(options.wallet_label.as_deref(), Some("Farm 001 · EVM"));
    let usdc = options
        .tokens
        .iter()
        .find(|t| t.asset == "USDC")
        .expect("usdc");
    let available = usdc.available.clone().expect("the wallet's balance");
    assert_eq!(
        (available.raw.as_str(), available.decimals),
        ("300000000", 6)
    );
}

#[test]
fn a_withdrawal_pays_from_the_main_account_and_knows_the_right_of_its_key() {
    let bench = Bench::new();
    let options = options(&bench, &bench.scope(TransferDirection::Withdraw, None));
    assert_eq!(options.wallets, 3);
    let labels: Vec<(&str, bool)> = options
        .accounts
        .iter()
        .map(|a| (a.label.as_str(), a.main))
        .collect();
    assert_eq!(
        labels,
        vec![("Main account", true), ("Farm 014 deposit", false)]
    );
    assert_eq!(options.account_id.as_deref(), Some(bench.main.as_str()));
    assert_eq!(options.withdraw_right, Some(true));
    // What the account has free, in every network a recipient can take it in. DOGE is in no network of the core.
    let found = keys(&options);
    assert!(found.contains(&"USDC@evm:1") && found.contains(&"USDC@evm:42161"));
    assert!(
        found.contains(&"USDC@solana"),
        "the Solana wallet can take USDC"
    );
    assert!(found.contains(&"ETH@evm:1") && found.contains(&"ETH@evm:8453"));
    assert!(!found.iter().any(|key| key.starts_with("DOGE")));
    assert!(!found.contains(&"ETH@solana"));
    assert_eq!(
        found[0], "ETH@evm:1",
        "unpriced assets by name, each in the order of the networks"
    );
    let usdc = options
        .tokens
        .iter()
        .find(|t| t.key == "USDC@evm:1")
        .expect("usdc");
    let available = usdc.available.clone().expect("free on the account");
    assert_eq!((available.raw.as_str(), available.decimals), ("7056", 1));
    assert!(usdc.shows_network);
}

#[test]
fn an_account_whose_key_cannot_withdraw_says_so_before_anything_is_sent() {
    let bench = Bench::new();
    let mut scope = bench.scope(TransferDirection::Withdraw, None);
    scope.account_id = Some(bench.sub.clone());
    let options = options(&bench, &scope);
    assert_eq!(options.account_id.as_deref(), Some(bench.sub.as_str()));
    assert_eq!(options.withdraw_right, Some(false));
}

#[test]
fn only_evm_recipients_get_no_solana_token() {
    let bench = Bench::new();
    let first = bench.wallets[0].as_str();
    let scope = bench.scope(TransferDirection::Withdraw, Some(&[first]));
    let options = options(&bench, &scope);
    assert!(!keys(&options).contains(&"USDC@solana"));
}

#[test]
fn what_the_core_does_not_know_is_refused() {
    let bench = Bench::new();
    let with = |change: &dyn Fn(&mut TransferScope)| {
        let mut scope = bench.scope(TransferDirection::Withdraw, None);
        change(&mut scope);
        options_with(&bench.fixture, &scope).0
    };
    let error =
        |result: Result<TransferOptions, ExchangeTransferError>| result.expect_err("refused");
    assert_eq!(
        error(with(&|s| s.exchange = "kraken".to_owned())),
        ExchangeTransferError::UnknownExchange
    );
    assert_eq!(
        error(with(&|s| s.exchange = "okx".to_owned())),
        ExchangeTransferError::UnknownAccount,
        "an exchange without accounts"
    );
    assert_eq!(
        error(with(&|s| s.account_id = Some("no-such-account".to_owned()))),
        ExchangeTransferError::UnknownAccount
    );
    assert_eq!(
        error(with(
            &|s| s.wallet_ids = Some(vec!["no-such-wallet".to_owned()])
        )),
        ExchangeTransferError::UnknownWallet
    );
}

#[test]
fn an_exchange_without_withdrawals_is_not_offered_for_one_and_says_so_when_asked() {
    let bench = Bench::new();
    let htx = crate::db::Exchanges::new(bench.database.clone())
        .add_account(crate::db::NewExchangeAccount {
            exchange: "htx".to_owned(),
            kind: crate::db::ExchangeKind::Main,
            parent_id: None,
            label: "Main account".to_owned(),
            external_id: None,
            secret_id: Some(crate::db::test_support::add_secret(&bench.database)),
            permissions: "read,spot?,withdraw?".to_owned(),
        })
        .expect("adds");
    let ids = |direction| {
        let options = options(&bench, &bench.scope(direction, None));
        options
            .exchanges
            .into_iter()
            .map(|e| e.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(ids(TransferDirection::Deposit), vec!["binance", "htx"]);
    assert_eq!(ids(TransferDirection::Withdraw), vec!["binance"]);
    let mut scope = bench.scope(TransferDirection::Withdraw, None);
    scope.exchange = "htx".to_owned();
    let on_htx = options(&bench, &scope);
    assert!(!on_htx.supported);
    assert_eq!(on_htx.account_id.as_deref(), Some(htx.as_str()));
}
