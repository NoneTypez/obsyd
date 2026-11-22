//! E03 end to end (ADR 0061): sub-accounts and new keys with the real sidecar and the stub exchange of E01, a vault on
//! files. A sub-account is checked like a main one and stays only when the exchange accepts its key; «Change keys»
//! with a wrong secret leaves the old key signing; a good one replaces it. The secrets never reach the sidecar.
//! All keys are fictional.

mod common;

use common::exchange::{derivatives, expected};
use common::exchange_bench::{Bench, bench, key, node, request};
use obsyd_core::commands::{
    ExchangeError, NewKeys, NewSubaccount, add_subaccount_with, check_key_with,
    connect_checked_with, exchange_card_with, replace_keys_with,
};
use obsyd_core::signer::exchange::ExchangeId;
use zeroize::Zeroizing;

const PASSPHRASE: &str = "fictional-passphrase-01";

fn keys(id: ExchangeId, api_key: &str, secret: &str) -> NewKeys {
    NewKeys {
        api_key: api_key.to_owned(),
        secret: Zeroizing::new(secret.to_owned()),
        passphrase: matches!(id, ExchangeId::Okx | ExchangeId::Kucoin)
            .then(|| Zeroizing::new(PASSPHRASE.to_owned())),
    }
}

fn sub(id: ExchangeId, uid: &str, tag: &str, secret: Option<&str>) -> NewSubaccount {
    let (api_key, right) = key(id, tag);
    NewSubaccount {
        exchange: id.as_str().to_owned(),
        label: "Farm 043 deposit".to_owned(),
        uid: uid.to_owned(),
        keys: keys(id, &api_key, secret.unwrap_or(&right)),
    }
}

fn main_account(bench: &Bench, id: ExchangeId) -> String {
    let (api_key, secret) = key(id, "ok");
    let node = node(bench, &bench.stub.origin);
    connect_checked_with(&bench.vault, &node, request(id, &api_key, &secret))
        .0
        .expect("connects")
        .id
}

#[test]
fn a_sub_account_stays_only_when_the_exchange_accepts_its_key() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    for id in ExchangeId::ALL {
        let main = main_account(&bench, id);
        let wrong = sub(id, "48211501", "sub", Some("fictional-other-secret-0002"));
        let refused = add_subaccount_with(&bench.vault, &node, wrong).0;
        assert_eq!(
            refused.map(|c| c.rights),
            Err(ExchangeError::InvalidKey),
            "{}",
            id.as_str()
        );
        let added = add_subaccount_with(&bench.vault, &node, sub(id, "48211502", "sub", None)).0;
        let added = added.expect("adds the sub-account");
        assert_eq!(added.rights, expected(id).0, "{}", id.as_str());
        let card = exchange_card_with(&bench.vault, id.as_str())
            .0
            .expect("reads the card");
        let ids: Vec<&str> = card.accounts.iter().map(|a| a.id.as_str()).collect();
        assert_eq!(ids, [main.as_str(), added.id.as_str()], "{}", id.as_str());
        assert_eq!(card.accounts[1].uid.as_deref(), Some("48211502"));
    }
    let traffic = String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned();
    for id in ExchangeId::ALL {
        for form in derivatives(&key(id, "sub").1) {
            assert!(
                !traffic.contains(&form),
                "{}: the traffic holds {form}",
                id.as_str()
            );
        }
    }
}

#[test]
fn a_wrong_new_secret_leaves_the_old_key_signing_and_a_good_one_replaces_it() {
    let bench = bench();
    let node = node(&bench, &bench.stub.origin);
    for id in ExchangeId::ALL {
        let account = main_account(&bench, id);
        let (sub_key, sub_secret) = key(id, "sub");
        let wrong = keys(id, &sub_key, "fictional-other-secret-0002");
        let refused = replace_keys_with(&bench.vault, &node, &account, wrong).0;
        assert_eq!(refused, Err(ExchangeError::InvalidKey), "{}", id.as_str());
        let still = check_key_with(&bench.vault, &node, &account).0;
        assert_eq!(
            still,
            Ok(expected(id).0),
            "{}: the old key signs",
            id.as_str()
        );
        let good = keys(id, &sub_key, &sub_secret);
        let replaced = replace_keys_with(&bench.vault, &node, &account, good).0;
        assert_eq!(replaced, Ok(expected(id).0), "{}", id.as_str());
        let (old_key, old_secret) = key(id, "ok");
        let back = replace_keys_with(
            &bench.vault,
            &node,
            &account,
            keys(id, &old_key, &old_secret),
        );
        assert_eq!(
            back.0,
            Ok(expected(id).0),
            "{}: the new key signed",
            id.as_str()
        );
    }
}
