//! The exchange flows with a stand-in node (E01, ADR 0059): connecting stores the key, the secret and the
//! passphrase in one vault record and the account in the database; a check and a balance ask the node by the
//! account's id and turn its failures into the three refusals of criterion 2. The real sidecar and a stub exchange
//! are in `tests/exchange_flow.rs`.

use std::cell::RefCell;

use zeroize::Zeroizing;

use super::*;
use crate::commands::test_fixture::{Fixture, PASSWORD, opened};
use crate::db::{ActivityLog, Exchanges};
use crate::signer::exchange::{AccountKeys, CredentialSource, ExchangeId};
use crate::vault::{ExportPart, PasswordInput};

const API_KEY: &str = "fictional-api-key-0001";
const SECRET: &str = "fictional-exchange-secret-0001";
const PASSPHRASE: &str = "fictional-passphrase-01";

fn request(exchange: &str, passphrase: Option<&str>) -> ConnectExchange {
    ConnectExchange {
        exchange: exchange.to_owned(),
        label: " Main ".to_owned(),
        api_key: API_KEY.to_owned(),
        secret: Zeroizing::new(SECRET.to_owned()),
        passphrase: passphrase.map(|p| Zeroizing::new(p.to_owned())),
    }
}

fn connected(fixture: &Fixture, exchange: &str, passphrase: Option<&str>) -> String {
    connect_with(fixture, request(exchange, passphrase))
        .0
        .expect("connects")
}

fn database(fixture: &Fixture) -> crate::db::Database {
    fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

fn log(fixture: &Fixture) -> Vec<(String, String, String)> {
    ActivityLog::new(database(fixture))
        .recent(50)
        .expect("reads")
        .into_iter()
        .map(|entry| (entry.category, entry.action, entry.details))
        .collect()
}

/// A node that answers what it is given and records the accounts it was asked about.
struct Node {
    answer: Result<(), ExchangeError>,
    asked: RefCell<Vec<(ExchangeId, String)>>,
}

impl Node {
    fn answering(answer: Result<(), ExchangeError>) -> Self {
        Self {
            answer,
            asked: RefCell::new(Vec::new()),
        }
    }
}

impl ExchangeNode for Node {
    fn check_key(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<KeyPermissions, ExchangeError> {
        self.asked.borrow_mut().push((exchange, account.to_owned()));
        self.answer?;
        Ok(KeyPermissions {
            read: true,
            spot: Some(true),
            withdraw: None,
        })
    }

    fn balances(
        &self,
        exchange: ExchangeId,
        account: &str,
    ) -> Result<Vec<SpotBalance>, ExchangeError> {
        self.asked.borrow_mut().push((exchange, account.to_owned()));
        self.answer?;
        Ok(vec![SpotBalance {
            asset: "BTC".to_owned(),
            free: "0.12345678".to_owned(),
            locked: "0.001".to_owned(),
        }])
    }
}

#[test]
fn connecting_keeps_every_credential_in_one_vault_record() {
    let fixture = opened();
    let id = connected(&fixture, "okx", Some(PASSPHRASE));
    let keys = DbAccounts::new(database(&fixture))
        .keys(&id)
        .expect("found");
    assert_eq!(keys.exchange, ExchangeId::Okx);
    // Read back the way an export does: behind the master password, one part of the record at a time.
    let parts = fixture
        .call(|v| {
            let pass = v.confirm_export(&PasswordInput::new(PASSWORD.to_owned()))?;
            [
                ExportPart::ExchangeApiKey,
                ExportPart::ExchangeSecret,
                ExportPart::ExchangePassphrase,
            ]
            .map(|part| v.export_secret(&pass, keys.secret, part))
            .into_iter()
            .collect::<Result<Vec<_>, _>>()
        })
        .0
        .expect("reads");
    let parts: Vec<&[u8]> = parts
        .iter()
        .map(|part| part.as_ref().expect("stored").expose())
        .collect();
    assert_eq!(
        parts,
        [API_KEY.as_bytes(), SECRET.as_bytes(), PASSPHRASE.as_bytes()]
    );
    let account = Exchanges::new(database(&fixture))
        .signing_account(&id)
        .expect("reads")
        .expect("found");
    assert_eq!(account, ("okx".to_owned(), Some(keys.secret)));
}

#[test]
fn connecting_logs_the_exchange_and_nothing_of_the_key() {
    let fixture = opened();
    connected(&fixture, "kucoin", Some(PASSPHRASE));
    let entries = log(&fixture);
    assert!(entries.contains(&(
        "exchanges".to_owned(),
        "connect".to_owned(),
        "exchange=kucoin".to_owned()
    )));
    for (_, _, details) in entries {
        for value in [API_KEY, SECRET, PASSPHRASE] {
            assert!(!details.contains(value), "{details}");
        }
    }
}

#[test]
fn a_connection_that_is_not_complete_is_refused_before_anything_is_stored() {
    let fixture = opened();
    let refusals = [
        request("huobi", None),
        request("okx", None),
        request("kucoin", Some("")),
        request("binance", Some(PASSPHRASE)),
        ConnectExchange {
            label: "  ".to_owned(),
            ..request("binance", None)
        },
        ConnectExchange {
            api_key: String::new(),
            ..request("binance", None)
        },
        ConnectExchange {
            secret: Zeroizing::new(String::new()),
            ..request("binance", None)
        },
    ];
    for refused in refusals {
        assert_eq!(
            connect_with(&fixture, refused).0,
            Err(ExchangeError::Invalid)
        );
    }
    assert!(
        log(&fixture)
            .iter()
            .all(|(category, ..)| category != "exchanges")
    );
}

#[test]
fn a_locked_vault_connects_nothing() {
    let fixture = opened();
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(
        connect_with(&fixture, request("binance", None)).0,
        Err(ExchangeError::Locked)
    );
}

#[test]
fn the_signer_finds_a_stored_account_and_nothing_else() {
    let fixture = opened();
    let id = connected(&fixture, "gate", None);
    let accounts = DbAccounts::new(database(&fixture));
    assert!(matches!(
        accounts.keys(&id),
        Some(AccountKeys {
            exchange: ExchangeId::Gate,
            ..
        })
    ));
    assert_eq!(accounts.keys("00000000-0000-0000-0000-000000000000"), None);
}

#[test]
fn a_check_asks_the_node_for_the_stored_account_and_logs_the_result() {
    let fixture = opened();
    let id = connected(&fixture, "binance", None);
    let node = Node::answering(Ok(()));
    let permissions = check_key_with(&fixture, &node, &id).0.expect("checks");
    assert_eq!(permissions.spot, Some(true));
    assert_eq!(*node.asked.borrow(), [(ExchangeId::Binance, id.clone())]);
    assert!(log(&fixture).contains(&(
        "exchanges".to_owned(),
        "check".to_owned(),
        format!("exchange=binance; account={id}; result=ok")
    )));
}

#[test]
fn a_failed_check_names_its_kind_and_logs_it() {
    let fixture = opened();
    let id = connected(&fixture, "bybit", None);
    for (failure, word) in [
        (ExchangeError::InvalidKey, "invalid_key"),
        (ExchangeError::NoPermission, "no_permission"),
        (ExchangeError::Unreachable, "unreachable"),
    ] {
        let node = Node::answering(Err(failure));
        assert_eq!(check_key_with(&fixture, &node, &id).0, Err(failure));
        let details = format!("exchange=bybit; account={id}; result={word}");
        assert!(
            log(&fixture).iter().any(|entry| entry.2 == details),
            "{word}"
        );
    }
}

#[test]
fn an_unknown_account_is_refused_without_asking_the_node() {
    let fixture = opened();
    let node = Node::answering(Ok(()));
    let unknown = "00000000-0000-0000-0000-000000000000";
    assert_eq!(
        check_key_with(&fixture, &node, unknown).0,
        Err(ExchangeError::UnknownAccount)
    );
    assert_eq!(
        spot_balances_with(&fixture, &node, unknown).0,
        Err(ExchangeError::UnknownAccount)
    );
    assert!(node.asked.borrow().is_empty());
}

#[test]
fn the_balance_comes_from_the_node_for_the_stored_account() {
    let fixture = opened();
    let id = connected(&fixture, "htx", None);
    let node = Node::answering(Ok(()));
    let balances = spot_balances_with(&fixture, &node, &id).0.expect("reads");
    assert_eq!(balances[0].free, "0.12345678");
    assert_eq!(*node.asked.borrow(), [(ExchangeId::Htx, id)]);
}
