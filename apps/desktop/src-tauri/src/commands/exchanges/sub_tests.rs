//! The accounts tab of an exchange card (E03) with a stand-in node: a sub-account is added under the main account
//! with the same «store, check, remove on a refusal» step as a main one (Q73); a taken UID or a repeated key is
//! refused before anything is stored; «Change keys» keeps the old key until the new one is accepted. The real
//! sidecar is in `tests/exchange_flow.rs`.

use zeroize::Zeroizing;

use super::manage_tests::{
    API_KEY, FULL, PASSPHRASE, SECRET, UNKNOWN, accounts, audit, connect, database, node,
    permissions, secrets,
};
use super::*;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::Exchanges;
use crate::vault::SecretId;

const SUB_KEY: &str = "fictional-sub-key-0001";
const NEW_SECRET: &str = "fictional-exchange-secret-0002";

fn keys(exchange: &str, api_key: &str, secret: &str) -> NewKeys {
    NewKeys {
        api_key: api_key.to_owned(),
        secret: Zeroizing::new(secret.to_owned()),
        passphrase: matches!(exchange, "okx" | "kucoin")
            .then(|| Zeroizing::new(PASSPHRASE.to_owned())),
    }
}

fn sub(exchange: &str, uid: &str, api_key: &str) -> NewSubaccount {
    NewSubaccount {
        exchange: exchange.to_owned(),
        label: "Farm 043 deposit".to_owned(),
        uid: uid.to_owned(),
        keys: keys(exchange, api_key, SECRET),
    }
}

fn add(
    fixture: &Fixture,
    answer: Result<KeyPermissions, ExchangeError>,
    request: NewSubaccount,
) -> Result<ConnectedExchange, ExchangeError> {
    add_subaccount_with(fixture, &node(answer), request).0
}

fn record_of(fixture: &Fixture, id: &str) -> Option<SecretId> {
    Exchanges::new(database(fixture))
        .signing_account(id)
        .expect("reads")
        .and_then(|(_, secret)| secret)
}

fn key_matches(fixture: &Fixture, secret: SecretId, api_key: &str) -> bool {
    fixture
        .call(|v| v.exchange_api_key_matches(secret, api_key))
        .0
        .expect("compares")
}

#[test]
fn a_sub_account_is_added_under_the_main_account_with_its_uid_and_rights() {
    let fixture = opened();
    let main = connect(&fixture, &node(Ok(FULL)), "okx", API_KEY).expect("connects");
    let added =
        add(&fixture, Ok(UNKNOWN), sub("okx", " 48211502 ", SUB_KEY)).expect("adds the sub");
    assert_eq!(added.rights, UNKNOWN);
    assert_eq!(permissions(&fixture, &added.id), "read,spot?,withdraw?");
    let card = card_with(&fixture, "okx").0.expect("reads the card");
    let ids: Vec<&str> = card.accounts.iter().map(|a| a.id.as_str()).collect();
    assert_eq!(ids, [main.id.as_str(), added.id.as_str()]);
    let row = &card.accounts[1];
    assert_eq!(row.kind, AccountKind::Sub);
    assert_eq!(row.label, "Farm 043 deposit");
    assert_eq!(row.uid.as_deref(), Some("48211502"));
    assert_eq!(row.rights, UNKNOWN);
    assert_eq!(card.accounts[0].kind, AccountKind::Main);
    assert_eq!(card.accounts[0].uid, None);
    assert!(audit(&fixture).contains(&("add_sub".to_owned(), "exchange=okx".to_owned())));
}

#[test]
fn a_sub_account_needs_a_main_account_a_free_uid_and_a_new_key() {
    let fixture = opened();
    assert_eq!(
        add(&fixture, Ok(FULL), sub("binance", "48211502", SUB_KEY)),
        Err(ExchangeError::UnknownAccount)
    );
    connect(&fixture, &node(Ok(FULL)), "binance", API_KEY).expect("connects");
    add(&fixture, Ok(FULL), sub("binance", "48211502", SUB_KEY)).expect("adds");
    let before = (accounts(&fixture), secrets(&fixture));
    let asked = node(Ok(FULL));
    let taken = add_subaccount_with(&fixture, &asked, sub("binance", "48211502", "other-key"));
    assert_eq!(taken.0, Err(ExchangeError::UidTaken));
    for key in [API_KEY, SUB_KEY] {
        let repeated = add_subaccount_with(&fixture, &asked, sub("binance", "48299999", key));
        assert_eq!(repeated.0, Err(ExchangeError::Duplicate));
    }
    assert_eq!(asked.asked.get(), 0, "the exchange is not asked");
    for empty in [
        sub("binance", " ", "other-key"),
        sub("huobi", "1", "other-key"),
    ] {
        assert_eq!(add(&fixture, Ok(FULL), empty), Err(ExchangeError::Invalid));
    }
    assert_eq!((accounts(&fixture), secrets(&fixture)), before);
}

#[test]
fn a_refused_sub_account_key_leaves_no_account_and_no_record() {
    let fixture = opened();
    connect(&fixture, &node(Ok(FULL)), "bybit", API_KEY).expect("connects");
    let before = (accounts(&fixture), secrets(&fixture));
    for refusal in [ExchangeError::InvalidKey, ExchangeError::Unreachable] {
        assert_eq!(
            add(&fixture, Err(refusal), sub("bybit", "48211502", SUB_KEY)),
            Err(refusal)
        );
    }
    assert_eq!((accounts(&fixture), secrets(&fixture)), before);
}

#[test]
fn new_keys_replace_the_old_record_once_the_exchange_accepts_them() {
    let fixture = opened();
    let main = connect(&fixture, &node(Ok(FULL)), "kucoin", API_KEY).expect("connects");
    let old = record_of(&fixture, &main.id).expect("has a record");
    let before = secrets(&fixture);
    let rights = replace_keys_with(
        &fixture,
        &node(Ok(UNKNOWN)),
        &main.id,
        keys("kucoin", "fictional-api-key-0002", NEW_SECRET),
    );
    assert_eq!(rights.0, Ok(UNKNOWN));
    let new = record_of(&fixture, &main.id).expect("has a record");
    assert_ne!(new, old);
    assert!(key_matches(&fixture, new, "fictional-api-key-0002"));
    assert_eq!(secrets(&fixture), before, "the old record is gone");
    assert_eq!(permissions(&fixture, &main.id), "read,spot?,withdraw?");
    assert!(audit(&fixture).contains(&("replace_keys".to_owned(), "exchange=kucoin".to_owned())));
}

#[test]
fn refused_new_keys_leave_the_old_key_in_place() {
    let fixture = opened();
    let main = connect(&fixture, &node(Ok(FULL)), "binance", API_KEY).expect("connects");
    let old = record_of(&fixture, &main.id).expect("has a record");
    let before = secrets(&fixture);
    let refused = replace_keys_with(
        &fixture,
        &node(Err(ExchangeError::InvalidKey)),
        &main.id,
        keys("binance", "fictional-api-key-0002", NEW_SECRET),
    );
    assert_eq!(refused.0, Err(ExchangeError::InvalidKey));
    assert_eq!(record_of(&fixture, &main.id), Some(old));
    assert!(key_matches(&fixture, old, API_KEY));
    assert_eq!(secrets(&fixture), before);
    assert_eq!(permissions(&fixture, &main.id), "read,spot,withdraw");
}

#[test]
fn new_keys_may_repeat_their_own_account_key_but_not_another_one() {
    let fixture = opened();
    let main = connect(&fixture, &node(Ok(FULL)), "binance", API_KEY).expect("connects");
    let sub = add(&fixture, Ok(FULL), sub("binance", "48211502", SUB_KEY)).expect("adds");
    let asked = node(Ok(FULL));
    let taken = replace_keys_with(&fixture, &asked, &sub.id, keys("binance", API_KEY, SECRET));
    assert_eq!(taken.0, Err(ExchangeError::Duplicate));
    assert_eq!(asked.asked.get(), 0);
    let same = replace_keys_with(
        &fixture,
        &asked,
        &main.id,
        keys("binance", API_KEY, NEW_SECRET),
    );
    assert_eq!(same.0, Ok(FULL));
    let unknown = replace_keys_with(
        &fixture,
        &asked,
        "no-such-account",
        keys("binance", "k", "s"),
    );
    assert_eq!(unknown.0, Err(ExchangeError::UnknownAccount));
}

#[test]
fn a_sub_account_is_removed_alone_and_a_main_account_with_sub_accounts_stays() {
    let fixture = opened();
    let main = connect(&fixture, &node(Ok(FULL)), "binance", API_KEY).expect("connects");
    let sub = add(&fixture, Ok(FULL), sub("binance", "48211502", SUB_KEY)).expect("adds");
    assert_eq!(
        forget_with(&fixture, &main.id).0,
        Err(ExchangeError::Refused)
    );
    assert_eq!(accounts(&fixture), 2);
    let before = secrets(&fixture);
    assert_eq!(forget_with(&fixture, &sub.id).0, Ok(()));
    assert_eq!((accounts(&fixture), secrets(&fixture)), (1, before - 1));
}

#[test]
fn the_card_of_an_exchange_without_accounts_or_of_a_locked_vault_is_refused() {
    let fixture = opened();
    assert_eq!(
        card_with(&fixture, "binance").0.err(),
        Some(ExchangeError::UnknownAccount)
    );
    assert_eq!(
        card_with(&fixture, "huobi").0.err(),
        Some(ExchangeError::Invalid)
    );
    connect(&fixture, &node(Ok(FULL)), "binance", API_KEY).expect("connects");
    let card = card_with(&fixture, "binance").0.expect("reads");
    assert_eq!(
        (card.exchange.as_str(), card.status),
        ("binance", ExchangeStatus::Ok)
    );
    assert_eq!(
        (card.with_address, card.wallet_count, card.usd),
        (0, 0, None)
    );
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(
        card_with(&fixture, "binance").0.err(),
        Some(ExchangeError::Locked)
    );
    assert_eq!(
        add(&fixture, Ok(FULL), sub("binance", "1", SUB_KEY)),
        Err(ExchangeError::Locked)
    );
}
