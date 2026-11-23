//! The signing schemes of the eight exchanges against vectors taken from unmodified ccxt 4.5.92 (`vectors.json`, made by
//! `packages/sidecar/test/make-vectors.ts`). All keys are fictional.

use std::collections::{BTreeMap, HashMap};

use serde::Deserialize;

use super::*;
use crate::vault::{
    KdfParams, KdfPolicy, ManualClock, MemoryStore, PasswordInput, SecretBytes, Vault,
};

#[derive(Deserialize)]
pub(super) struct Vectors {
    pub(super) credentials: Credentials,
    pub(super) cases: Vec<Case>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Credentials {
    api_key: String,
    secret: String,
    passphrase: String,
}

#[derive(Deserialize)]
pub(super) struct Case {
    pub(super) name: String,
    exchange: String,
    pub(super) input: WireRequest,
    pub(super) expected: WireRequest,
}

pub(super) type TestVault = Vault<MemoryStore, ManualClock>;

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

pub(super) fn vectors() -> Vectors {
    serde_json::from_str(include_str!("vectors.json")).expect("vectors.json parses")
}

pub(super) struct Accounts(HashMap<String, AccountKeys>);

impl CredentialSource for Accounts {
    fn keys(&self, account: &str) -> Option<AccountKeys> {
        self.0.get(account).cloned()
    }
}

/// A vault with one account per exchange of the spike, named after the exchange.
pub(super) fn setup(credentials: &Credentials) -> (TestVault, Accounts) {
    let mut vault = Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    vault
        .create(&PasswordInput::new("fictional-pass-1234".to_owned()))
        .expect("creates");
    let mut accounts = HashMap::new();
    for exchange in ExchangeId::ALL {
        let passphrase = matches!(exchange, ExchangeId::Okx | ExchangeId::Kucoin)
            .then(|| SecretBytes::new(credentials.passphrase.as_bytes().to_vec()));
        let secret = vault
            .put_exchange_credentials(
                &credentials.api_key,
                SecretBytes::new(credentials.secret.as_bytes().to_vec()),
                passphrase,
            )
            .expect("stores");
        let keys = AccountKeys { exchange, secret };
        accounts.insert(exchange.as_str().to_owned(), keys);
    }
    (vault, Accounts(accounts))
}

/// The time of every vector (`nonce` of make-vectors.ts) and a policy that allows the vectors' host.
pub(super) const NOW: u64 = 1_700_000_000_000;

pub(super) fn open_policy() -> SigningPolicy {
    SigningPolicy::new(
        ExchangeId::ALL
            .into_iter()
            .map(|id| (id, "https://api.example.test".to_owned()))
            .collect(),
    )
}

/// `sign_request` under the open policy at the time of the vectors.
pub(super) fn sign_now(
    accounts: &Accounts,
    vault: &mut TestVault,
    account: &str,
    exchange: ExchangeId,
    request: WireRequest,
) -> Result<SignedRequest, SignError> {
    sign_request(
        accounts,
        vault,
        &open_policy(),
        NOW,
        account,
        exchange,
        request,
    )
}

fn as_map(headers: &BTreeMap<String, String>) -> BTreeMap<String, String> {
    headers.clone()
}

#[test]
fn the_core_signs_every_vector_exactly_like_ccxt() {
    let vectors = vectors();
    let (mut vault, accounts) = setup(&vectors.credentials);
    assert_eq!(vectors.cases.len(), 66);
    for case in vectors.cases {
        let exchange = ExchangeId::parse(&case.exchange).expect("known exchange");
        let account = accounts.keys(&case.exchange).expect("account");
        let keys = SigningKeys {
            api_key: vectors.credentials.api_key.clone(),
            secret: account.secret,
        };
        let signed = schemes::sign(exchange, &keys, &mut vault, case.input)
            .unwrap_or_else(|error| panic!("{}: {error}", case.name));
        assert_eq!(signed.url, case.expected.url, "{}", case.name);
        assert_eq!(signed.body, case.expected.body, "{}", case.name);
        assert_eq!(
            as_map(&signed.headers),
            as_map(&case.expected.headers),
            "{}",
            case.name
        );
    }
}

pub(super) fn case(name: &str) -> (Vectors, WireRequest) {
    let mut vectors = vectors();
    let at = vectors
        .cases
        .iter()
        .position(|c| c.name == name)
        .expect("case");
    let input = vectors.cases.remove(at).input;
    (vectors, input)
}

#[test]
fn unknown_accounts_and_foreign_exchanges_are_refused() {
    let (vectors, input) = case("bybit-get");
    let (mut vault, accounts) = setup(&vectors.credentials);
    let unknown = sign_now(
        &accounts,
        &mut vault,
        "nobody",
        ExchangeId::Bybit,
        input.clone(),
    );
    assert_eq!(unknown.map(|_| ()), Err(SignError::UnknownAccount));
    let foreign = sign_now(&accounts, &mut vault, "okx", ExchangeId::Bybit, input);
    assert_eq!(foreign.map(|_| ()), Err(SignError::ExchangeMismatch));
}

#[test]
fn a_locked_vault_refuses_to_sign() {
    let (vectors, input) = case("okx-get");
    let (mut vault, accounts) = setup(&vectors.credentials);
    vault.lock();
    let result = sign_now(&accounts, &mut vault, "okx", ExchangeId::Okx, input);
    assert_eq!(result.map(|_| ()), Err(SignError::Locked));
}

#[test]
fn a_request_without_the_signature_placeholder_is_malformed() {
    let (vectors, mut input) = case("binance-get");
    let (mut vault, accounts) = setup(&vectors.credentials);
    input.url = input.url.replace("&signature=OBSYD_SIGNATURE", "");
    let result = sign_now(&accounts, &mut vault, "binance", ExchangeId::Binance, input);
    assert_eq!(result.map(|_| ()), Err(SignError::MalformedRequest));
}

#[test]
fn a_placeholder_outside_the_fields_of_the_scheme_is_malformed() {
    // A placeholder elsewhere would make the core write a credential where the scheme does not put it.
    for (name, field) in [("binance-get", "X-Extra"), ("bybit-get", "X-Extra")] {
        let (vectors, mut input) = case(name);
        let (mut vault, accounts) = setup(&vectors.credentials);
        input
            .headers
            .insert(field.to_owned(), "OBSYD_PASSPHRASE".to_owned());
        let exchange = ExchangeId::parse(name.split('-').next().expect("name")).expect("id");
        let result = sign_now(&accounts, &mut vault, exchange.as_str(), exchange, input);
        assert_eq!(
            result.map(|_| ()),
            Err(SignError::MalformedRequest),
            "{name}"
        );
    }
}

#[test]
fn a_missing_timestamp_header_is_malformed() {
    let (vectors, mut input) = case("okx-get");
    let (mut vault, accounts) = setup(&vectors.credentials);
    input.headers.remove("OK-ACCESS-TIMESTAMP");
    let result = sign_now(&accounts, &mut vault, "okx", ExchangeId::Okx, input);
    assert_eq!(result.map(|_| ()), Err(SignError::MalformedRequest));
}

#[test]
fn exchange_ids_parse_from_the_names_of_ccxt_only() {
    assert_eq!(ExchangeId::parse("binance"), Some(ExchangeId::Binance));
    assert_eq!(ExchangeId::parse("bybit"), Some(ExchangeId::Bybit));
    assert_eq!(ExchangeId::parse("okx"), Some(ExchangeId::Okx));
    assert_eq!(ExchangeId::parse("Binance"), None);
    assert_eq!(ExchangeId::parse("huobi"), None);
    for id in ExchangeId::ALL {
        assert_eq!(ExchangeId::parse(id.as_str()), Some(id));
    }
    let names: Vec<&str> = ExchangeId::ALL.iter().map(|id| id.as_str()).collect();
    assert_eq!(
        names,
        [
            "binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx", "htx"
        ]
    );
}

#[test]
fn errors_name_no_value() {
    for error in [
        SignError::Locked,
        SignError::UnknownAccount,
        SignError::ExchangeMismatch,
        SignError::MalformedRequest,
        SignError::SigningFailed,
    ] {
        let text = format!("{error} {error:?}");
        assert!(!text.contains("fictional"), "{text}");
    }
}

fn refused(name: &str, change: impl FnOnce(&mut WireRequest)) -> Result<(), SignError> {
    let (vectors, mut input) = case(name);
    let (mut vault, accounts) = setup(&vectors.credentials);
    change(&mut input);
    let exchange = ExchangeId::parse(name.split('-').next().expect("name")).expect("id");
    sign_now(&accounts, &mut vault, exchange.as_str(), exchange, input).map(|_| ())
}

#[test]
fn the_new_schemes_refuse_requests_outside_their_form() {
    let malformed = Err(SignError::MalformedRequest);
    // KuCoin key version 1 would put the passphrase in clear.
    let v1 = refused("kucoin-get", |r| {
        r.headers.insert("KC-API-KEY-VERSION".into(), "1".into());
    });
    assert_eq!(v1, malformed);
    let no_key = refused("htx-get", |r| {
        r.url = r.url.replace("AccessKeyId=OBSYD_API_KEY&", "");
    });
    assert_eq!(no_key, malformed);
    let twice = refused("htx-get", |r| {
        r.url = r.url.replace("?", "?AccessKeyId=OBSYD_API_KEY&");
    });
    assert_eq!(twice, malformed);
    let body = refused("bingx-get", |r| r.body = Some("{}".into()));
    assert_eq!(body, malformed);
    let broken = refused("gate-get", |r| r.url.push_str("%zz"));
    assert_eq!(broken, malformed);
    let unsigned = refused("mexc-get", |r| {
        r.url = r.url.replace("&signature=OBSYD_SIGNATURE", "");
    });
    assert_eq!(unsigned, malformed);
}

#[test]
fn kucoin_without_a_passphrase_cannot_be_signed() {
    let (vectors, input) = case("kucoin-get");
    let (mut vault, mut accounts) = setup(&vectors.credentials);
    let secret = vault
        .put_exchange_credentials(
            "fictional-k",
            SecretBytes::new(b"fictional-s".to_vec()),
            None,
        )
        .expect("stores");
    let keys = AccountKeys {
        exchange: ExchangeId::Kucoin,
        secret,
    };
    accounts.0.insert("bare".into(), keys);
    let result = sign_now(&accounts, &mut vault, "bare", ExchangeId::Kucoin, input);
    assert_eq!(result.map(|_| ()), Err(SignError::SigningFailed));
}
