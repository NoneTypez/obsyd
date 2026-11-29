//! An own exchange on the exchanges screens (E09b, ADR 0092): the list names every installed adapter by its
//! manifest and counts its exchange like a built-in one; its card, «Change keys» and «Disconnect» take
//! `adapter:<key>` as they take a built-in exchange.

use std::path::Path;
use std::sync::Mutex;

use zeroize::Zeroizing;

use super::adapter_tests::{DONE, NOW, bench, sidecar};
use super::*;
use crate::commands::VaultHandle;
use crate::signer::exchange::ExchangeId;

const OWN: &str = "adapter:adapter-sample";

struct Builtins;

impl ExchangeNode for Builtins {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        Err(ExchangeError::Refused)
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        Err(ExchangeError::Refused)
    }
}

#[test]
fn the_list_names_every_installed_adapter_and_counts_its_exchange() {
    let (vault, _, _) = bench(false);
    let list = list_with(&vault).0.expect("lists");
    assert_eq!(
        list.adapters,
        vec![AdapterExchange {
            exchange: OWN.to_owned(),
            name: "Sample".to_owned(),
            enabled: false
        }]
    );
    let row = list.rows.iter().find(|row| row.exchange == OWN);
    assert_eq!(row.map(|row| row.accounts), Some(1));
}

#[test]
fn the_card_of_an_own_exchange_lists_its_accounts() {
    let (vault, _, account) = bench(true);
    let rows = card_with(&vault, OWN).0.expect("reads");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].id, account);
    assert_eq!(
        card_with(&vault, "adapter:Bad").0,
        Err(ExchangeError::Invalid)
    );
}

#[test]
fn an_own_exchange_disconnects_and_its_adapter_stays() {
    let (vault, _, _) = bench(true);
    assert_eq!(disconnect_with(&vault, OWN).0, Ok(()));
    let list = list_with(&vault).0.expect("lists");
    assert!(list.rows.iter().all(|row| row.exchange != OWN));
    assert_eq!(list.adapters.len(), 1);
    assert_eq!(
        disconnect_with(&vault, OWN).0,
        Err(ExchangeError::UnknownAccount)
    );
}

fn replace(
    vault: &VaultHandle,
    account: &str,
    passphrase: Option<&str>,
) -> Result<KeyPermissions, ExchangeError> {
    let calls = AdapterCalls::default();
    let seen = Mutex::new(Vec::new());
    let answer = serde_json::from_str(DONE).expect("json");
    let ask = sidecar(vault, &calls, "/api/v1/key", answer, &seen);
    let side = AdapterSide {
        ask: &ask,
        root: Path::new("/fictional/plugins"),
        calls: &calls,
        now_ms: &|| NOW,
        via: None,
    };
    let node = WithAdapters {
        node: &Builtins,
        side,
    };
    let keys = NewKeys {
        api_key: "fictional-adapter-key-0002".to_owned(),
        secret: Zeroizing::new("fictional-adapter-secret-0002".to_owned()),
        passphrase: passphrase.map(|p| Zeroizing::new(p.to_owned())),
    };
    replace_keys_with(vault, &node, account, keys).0
}

#[test]
fn the_keys_of_an_own_exchange_change_through_its_adapter() {
    let (vault, _, account) = bench(true);
    assert_eq!(
        replace(&vault, &account, Some("fictional-passphrase")),
        Err(ExchangeError::Invalid)
    );
    let rights = replace(&vault, &account, None).expect("changes");
    assert!(rights.read);
}
