//! The flows of the exchanges screen (E02) with a stand-in node: «Check key» stores, checks and removes on a
//! refusal in one step (Q73); a key already connected on the exchange is refused before anything is stored; «Cancel»
//! after a good check and «Disconnect» remove accounts with their vault records. The real sidecar is in
//! `tests/exchange_flow.rs`.

use std::cell::Cell;

use zeroize::Zeroizing;

use super::*;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{ActivityLog, Database, ExchangeKind, Exchanges, NewExchangeAccount};
use crate::signer::exchange::ExchangeId;

const API_KEY: &str = "fictional-api-key-0001";
const SECRET: &str = "fictional-exchange-secret-0001";
const PASSPHRASE: &str = "fictional-passphrase-01";

fn request(exchange: &str, api_key: &str) -> ConnectExchange {
    let passphrase =
        matches!(exchange, "okx" | "kucoin").then(|| Zeroizing::new(PASSPHRASE.to_owned()));
    ConnectExchange {
        exchange: exchange.to_owned(),
        label: "Main".to_owned(),
        api_key: api_key.to_owned(),
        secret: Zeroizing::new(SECRET.to_owned()),
        passphrase,
    }
}

/// A node that answers one check and counts the questions.
struct Node {
    answer: Result<KeyPermissions, ExchangeError>,
    asked: Cell<u32>,
}

fn node(answer: Result<KeyPermissions, ExchangeError>) -> Node {
    Node {
        answer,
        asked: Cell::new(0),
    }
}

const FULL: KeyPermissions = KeyPermissions {
    read: true,
    spot: Some(true),
    withdraw: Some(true),
};
const UNKNOWN: KeyPermissions = KeyPermissions {
    read: true,
    spot: None,
    withdraw: None,
};

impl ExchangeNode for Node {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        self.asked.set(self.asked.get() + 1);
        self.answer
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        Err(ExchangeError::Refused)
    }
}

fn database(fixture: &Fixture) -> Database {
    fixture
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("database")
}

fn count(fixture: &Fixture, sql: &str) -> u32 {
    database(fixture)
        .with(|conn| Ok(conn.query_row(sql, [], |row| row.get(0))?))
        .expect("counts")
}

fn secrets(fixture: &Fixture) -> u32 {
    count(fixture, "SELECT COUNT(*) FROM secrets")
}

fn accounts(fixture: &Fixture) -> u32 {
    count(fixture, "SELECT COUNT(*) FROM exchange_accounts")
}

fn audit(fixture: &Fixture) -> Vec<(String, String)> {
    ActivityLog::new(database(fixture))
        .recent(50)
        .expect("reads")
        .into_iter()
        .filter(|entry| entry.category == "exchanges")
        .map(|entry| (entry.action, entry.details))
        .collect()
}

fn connect(
    fixture: &Fixture,
    node: &Node,
    exchange: &str,
    key: &str,
) -> Result<ConnectedExchange, ExchangeError> {
    connect_checked_with(fixture, node, request(exchange, key)).0
}

fn permissions(fixture: &Fixture, id: &str) -> String {
    database(fixture)
        .with(|conn| {
            Ok(conn.query_row(
                "SELECT permissions FROM exchange_accounts WHERE id = ?1",
                [id],
                |r| r.get(0),
            )?)
        })
        .expect("reads")
}

#[test]
fn a_good_key_stays_connected_with_the_rights_the_exchange_reported() {
    let fixture = opened();
    let connected = connect(&fixture, &node(Ok(FULL)), "bingx", API_KEY).expect("connects");
    assert_eq!(connected.rights, FULL);
    assert_eq!(permissions(&fixture, &connected.id), "read,spot,withdraw");
    let gate = connect(&fixture, &node(Ok(UNKNOWN)), "gate", API_KEY).expect("connects");
    assert_eq!(gate.rights, UNKNOWN);
    assert_eq!(permissions(&fixture, &gate.id), "read,spot?,withdraw?");
}

#[test]
fn a_refused_key_leaves_no_account_and_no_vault_record() {
    let fixture = opened();
    let before = secrets(&fixture);
    for refusal in [
        ExchangeError::InvalidKey,
        ExchangeError::NoPermission,
        ExchangeError::Unreachable,
    ] {
        assert_eq!(
            connect(&fixture, &node(Err(refusal)), "okx", API_KEY),
            Err(refusal)
        );
    }
    assert_eq!(accounts(&fixture), 0);
    assert_eq!(secrets(&fixture), before);
    let removed = audit(&fixture)
        .into_iter()
        .filter(|(action, _)| action == "remove")
        .count();
    assert_eq!(removed, 3);
}

#[test]
fn a_key_already_connected_on_the_exchange_is_refused_before_anything_is_stored() {
    let fixture = opened();
    connect(&fixture, &node(Ok(FULL)), "binance", API_KEY).expect("connects");
    let (before, asked) = (secrets(&fixture), node(Ok(FULL)));
    assert_eq!(
        connect(&fixture, &asked, "binance", &format!(" {API_KEY} ")),
        Err(ExchangeError::Duplicate)
    );
    assert_eq!(asked.asked.get(), 0, "the exchange is not asked");
    assert_eq!((accounts(&fixture), secrets(&fixture)), (1, before));
    // Another key on the same exchange, or the same key on another exchange, is a new account.
    connect(
        &fixture,
        &node(Ok(FULL)),
        "binance",
        "fictional-api-key-0002",
    )
    .expect("connects");
    connect(&fixture, &node(Ok(FULL)), "bybit", API_KEY).expect("connects");
    assert_eq!(accounts(&fixture), 3);
}

#[test]
fn cancelling_after_a_good_check_forgets_the_account_and_its_record() {
    let fixture = opened();
    let before = secrets(&fixture);
    let connected = connect(&fixture, &node(Ok(FULL)), "mexc", API_KEY).expect("connects");
    assert_eq!(forget_with(&fixture, &connected.id).0, Ok(()));
    assert_eq!((accounts(&fixture), secrets(&fixture)), (0, before));
    assert_eq!(
        forget_with(&fixture, &connected.id).0,
        Err(ExchangeError::UnknownAccount)
    );
}

fn sub_account(fixture: &Fixture, main: &str) {
    Exchanges::new(database(fixture))
        .add_account(NewExchangeAccount {
            exchange: "binance".to_owned(),
            kind: ExchangeKind::Sub,
            parent_id: Some(main.to_owned()),
            label: "fictional-sub".to_owned(),
            external_id: Some("fictional-uid".to_owned()),
            secret_id: None,
            permissions: String::new(),
        })
        .expect("adds a sub-account");
}

#[test]
fn disconnecting_removes_every_account_of_the_exchange_and_nothing_else() {
    let fixture = opened();
    let before = secrets(&fixture);
    let main = connect(&fixture, &node(Ok(FULL)), "binance", API_KEY)
        .expect("connects")
        .id;
    sub_account(&fixture, &main);
    connect(&fixture, &node(Ok(FULL)), "okx", API_KEY).expect("connects");
    assert_eq!(disconnect_with(&fixture, "binance").0, Ok(()));
    assert_eq!((accounts(&fixture), secrets(&fixture)), (1, before + 1));
    assert!(audit(&fixture).contains(&(
        "disconnect".to_owned(),
        "exchange=binance; count=2".to_owned()
    )));
    assert_eq!(
        disconnect_with(&fixture, "binance").0,
        Err(ExchangeError::UnknownAccount)
    );
    assert_eq!(
        disconnect_with(&fixture, "huobi").0,
        Err(ExchangeError::Invalid)
    );
}

#[test]
fn the_list_names_each_connected_exchange_with_counts_and_no_key() {
    let fixture = opened();
    assert_eq!(
        list_with(&fixture).0,
        Ok(ExchangeList {
            rows: Vec::new(),
            wallet_count: 0
        })
    );
    connect(&fixture, &node(Ok(FULL)), "okx", API_KEY).expect("connects");
    let list = list_with(&fixture).0.expect("lists");
    assert_eq!(
        list.rows,
        vec![ExchangeRow {
            exchange: "okx".to_owned(),
            accounts: 1,
            with_address: 0,
            status: ExchangeStatus::Ok,
            usd: None,
            updated_at: None,
        }]
    );
}

#[test]
fn a_locked_vault_lists_and_changes_nothing() {
    let fixture = opened();
    let id = connect(&fixture, &node(Ok(FULL)), "okx", API_KEY)
        .expect("connects")
        .id;
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(list_with(&fixture).0, Err(ExchangeError::Locked));
    assert_eq!(forget_with(&fixture, &id).0, Err(ExchangeError::Locked));
    assert_eq!(
        disconnect_with(&fixture, "okx").0,
        Err(ExchangeError::Locked)
    );
    assert_eq!(
        connect(&fixture, &node(Ok(FULL)), "bybit", API_KEY),
        Err(ExchangeError::Locked)
    );
}
