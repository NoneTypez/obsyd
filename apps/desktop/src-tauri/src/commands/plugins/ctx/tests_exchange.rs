//! The core side of a plugin's exchange calls (PL07): the balances are read through the exchange's **main** account
//! (its id never reaches the plugin), and the deposit address is only the target wallet's own stored one (E05) —
//! never another wallet's, never one waiting, never one with a memo, never asked from the exchange.

use serde_json::{Value, json};

use super::CallError;
use super::stand::Stand;
use crate::db::test_support::add_secret_of;
use crate::db::{
    AddressSource, Binding, DepositAddresses, ExchangeKind, Exchanges, NewAddress,
    NewExchangeAccount, NewWallet, WalletOrigin, Wallets,
};

const OWN: &str = "0x2222222222222222222222222222222222222222";
const OTHER: &str = "0x3333333333333333333333333333333333333333";

fn account(stand: &Stand, kind: ExchangeKind, parent: Option<&str>) -> String {
    Exchanges::new(stand.database())
        .add_account(NewExchangeAccount {
            exchange: "binance".to_owned(),
            kind,
            parent_id: parent.map(str::to_owned),
            label: "Binance".to_owned(),
            external_id: parent.map(|_| "1002".to_owned()),
            secret_id: None,
            permissions: "read".to_owned(),
        })
        .expect("an account")
}

fn wallet(stand: &Stand, chain: &str, address: &str) -> String {
    let database = stand.database();
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: stand.profile.clone(),
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id: add_secret_of(&database, 1),
            origin: WalletOrigin::Imported,
            label: format!("Farm · {chain}"),
        })
        .expect("a wallet")
}

fn bind(stand: &Stand, (wallet, account): (&str, &str), address: Option<(&str, Option<&str>)>) {
    let binding = Binding {
        wallet_id: wallet.to_owned(),
        account_id: account.to_owned(),
        network: "evm:1".to_owned(),
    };
    let addresses = DepositAddresses::new(stand.database());
    match address {
        None => addresses.bind(&binding).map(|_| ()),
        Some((address, memo)) => addresses
            .set(
                &binding,
                &NewAddress {
                    address: address.to_owned(),
                    memo: memo.map(str::to_owned),
                    source: AddressSource::Api,
                },
            )
            .map(|_| ()),
    }
    .expect("binds");
}

fn address(stand: &Stand, network: &str) -> Result<Value, CallError> {
    let answer = stand.call(
        "plugin_deposit_address",
        json!({ "exchange": "binance", "network": network }),
    )?;
    Ok(answer["address"].clone())
}

#[test]
fn the_balances_are_read_through_the_main_account() {
    let stand = Stand::new();
    let call = || stand.call("plugin_exchange_account", json!({ "exchange": "binance" }));
    assert_eq!(call(), Err(CallError::NotFound));
    let main = account(&stand, ExchangeKind::Main, None);
    account(&stand, ExchangeKind::Sub, Some(&main));
    assert_eq!(call().expect("an account")["account"], main);
    let unknown = stand.call("plugin_exchange_account", json!({ "exchange": "ftx" }));
    assert_eq!(unknown, Err(CallError::Invalid));
}

#[test]
fn the_target_wallet_s_own_address_is_given_the_main_account_s_first() {
    let stand = Stand::new();
    let main = account(&stand, ExchangeKind::Main, None);
    let sub = account(&stand, ExchangeKind::Sub, Some(&main));
    bind(&stand, (&stand.wallet, &sub), Some((OTHER, None)));
    bind(&stand, (&stand.wallet, &main), Some((OWN, None)));
    assert_eq!(address(&stand, "evm:1"), Ok(json!(OWN)));
}

#[test]
fn another_wallet_s_address_is_never_the_target_s() {
    let stand = Stand::new();
    let main = account(&stand, ExchangeKind::Main, None);
    let neighbour = Stand::pool_wallet(&stand);
    bind(&stand, (&neighbour, &main), Some((OWN, None)));
    // The target waits on the same account: the account's one address belongs to the neighbour.
    bind(&stand, (&stand.wallet, &main), None);
    assert_eq!(address(&stand, "evm:1"), Ok(Value::Null));
}

#[test]
fn an_address_with_a_memo_or_a_network_without_a_wallet_gives_nothing() {
    let stand = Stand::new();
    let main = account(&stand, ExchangeKind::Main, None);
    bind(&stand, (&stand.wallet, &main), Some((OWN, Some("4417"))));
    assert_eq!(address(&stand, "evm:1"), Ok(Value::Null));
    assert_eq!(address(&stand, "bitcoin"), Ok(Value::Null));
    assert_eq!(address(&stand, "evm:56"), Ok(Value::Null));
    assert_eq!(address(&stand, "evm:01"), Err(CallError::Invalid));
    assert_eq!(address(&stand, "dogecoin"), Err(CallError::Invalid));
}

#[test]
fn a_network_names_the_wallet_of_its_family() {
    let stand = Stand::new();
    let main = account(&stand, ExchangeKind::Main, None);
    let btc = wallet(
        &stand,
        "bitcoin",
        "bc1qfictional0wallet0address0000000000000",
    );
    let binding = Binding {
        wallet_id: btc,
        account_id: main,
        network: "bitcoin".to_owned(),
    };
    let own = NewAddress {
        address: "bc1qfictional0deposit0address000000000000".to_owned(),
        memo: None,
        source: AddressSource::Manual,
    };
    DepositAddresses::new(stand.database())
        .set(&binding, &own)
        .expect("binds");
    assert_eq!(address(&stand, "bitcoin"), Ok(json!(own.address)));
    assert_eq!(address(&stand, "evm:1"), Ok(Value::Null));
}

#[test]
fn a_stub_exchange_s_origin_goes_with_the_account_only_when_the_core_has_one() {
    let mut stand = Stand::new();
    let main = account(&stand, ExchangeKind::Main, None);
    let call =
        |stand: &Stand| stand.call("plugin_exchange_account", json!({ "exchange": "binance" }));
    assert_eq!(call(&stand), Ok(json!({ "account": main })));
    stand.exchange_url = Some("http://127.0.0.1:4100".to_owned());
    assert_eq!(
        call(&stand),
        Ok(json!({ "account": main, "baseUrl": "http://127.0.0.1:4100" }))
    );
}
