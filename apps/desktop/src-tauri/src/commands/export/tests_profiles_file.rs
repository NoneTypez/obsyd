//! The profiles file of the profiles screen (P06, criterion 1): the chosen profiles only, any columns; the proxy
//! password, the account passwords and the private keys of the wallets are gated columns that come only with the
//! master password and the word, and never without them.

use super::test_seed::{KEY, choice, export, place, seeded};
use super::types::{ExportError, ExportRequest, SetChoice};
use crate::commands::test_fixture::Fixture;
use crate::commands::{
    NewAccountRequest, NewProfileRequest, add_account_with, create_profile_with,
};
use crate::db::{ExportSet, NewProxy, Proxies, Wallets};
use crate::vault::{SecretBytes, SecretKind, VaultError};

const PASSWORD: &str = crate::commands::test_fixture::PASSWORD;
// check:secrets-allow: fictional secrets of the test
const PROXY_SECRET: &str = "fictional-proxy-pass-07";
// check:secrets-allow: fictional secrets of the test
const ACCOUNT_SECRET: &str = "fictional-account-pass-07";
const SECRETS: [&str; 3] = ["proxy_password", "account_secrets", "private_keys"];

/// `Farm 014` owns the seeded wallet, a proxy with a password and an account with a password; `Farm 051` has
/// nothing. Returns the id of `Farm 014`.
fn two_profiles(fixture: &Fixture) -> String {
    let (made, _) = fixture.call(|v| {
        let secret = v.put(
            SecretKind::ProxyPassword,
            SecretBytes::new(PROXY_SECRET.as_bytes().to_vec()),
        )?;
        let database = v.store_mut().database();
        let proxy = Proxies::new(database.clone())
            .add(NewProxy {
                scheme: "socks5".to_owned(),
                host: "198.51.100.24".to_owned(),
                port: 1080,
                login: Some("farm014".to_owned()),
                secret_id: Some(secret),
            })
            .map_err(|_| VaultError::Storage)?;
        let profile = |name: &str, proxy_id: Option<String>| NewProfileRequest {
            name: name.to_owned(),
            group_id: None,
            proxy_id,
            notes: String::new(),
        };
        let farm = create_profile_with(v, &profile("Farm 014", Some(proxy)))
            .map_err(|_| VaultError::Storage)?;
        create_profile_with(v, &profile("Farm 051", None)).map_err(|_| VaultError::Storage)?;
        let wallets = Wallets::new(v.store_mut().database());
        let wallet = wallets.list().map_err(|_| VaultError::Storage)?.remove(0);
        wallets
            .assign(&wallet.id, Some(&farm))
            .map_err(|_| VaultError::Storage)?;
        let account = NewAccountRequest {
            profile_id: farm.clone(),
            kind: "twitter".to_owned(),
            login: "@farm014".to_owned(),
            secret: Some(ACCOUNT_SECRET.to_owned()),
        };
        add_account_with(v, account).map_err(|_| VaultError::Storage)?;
        Ok(farm)
    });
    made.expect("seeds two profiles")
}

fn chosen(rows: &str, columns: &[&str]) -> ExportRequest {
    let SetChoice { set, columns, .. } = choice(ExportSet::Profiles, Some(columns));
    ExportRequest {
        sets: vec![SetChoice {
            set,
            rows: Some(vec![rows.to_owned()]),
            columns,
            period: None,
        }],
    }
}

fn run(
    fixture: &Fixture,
    request: &ExportRequest,
    confirmed: bool,
) -> (Result<(), ExportError>, Option<String>) {
    // A new name for every run, so a refused run never reads the file of an earlier one (only `db` deletes
    // files, `tests/architecture_a02.rs`).
    static RUNS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let n = RUNS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let file = fixture.dir().join(format!("profiles-{n}.csv"));
    let (password, word) = if confirmed {
        (Some(PASSWORD), Some("EXPORT"))
    } else {
        (None, None)
    };
    let (result, _) = export(fixture, &place(&file, false), request, password, word);
    (result.map(|_| ()), std::fs::read_to_string(&file).ok())
}

#[test]
fn the_chosen_profiles_are_written_with_their_open_columns_and_no_secret() {
    let fixture = seeded();
    let farm = two_profiles(&fixture);
    let request = chosen(
        &farm,
        &["name", "wallets", "proxy", "proxy_login", "accounts"],
    );
    let (result, text) = run(&fixture, &request, false);
    result.expect("exports without a password");
    let text = text.expect("the file is written");
    assert!(text.contains("Farm 014"), "{text}");
    assert!(
        !text.contains("Farm 051"),
        "only the chosen profile: {text}"
    );
    assert!(
        text.contains("198.51.100.24") && text.contains("@farm014"),
        "{text}"
    );
    for secret in [KEY, PROXY_SECRET, ACCOUNT_SECRET] {
        assert!(!text.contains(secret), "no secret in an open file: {text}");
    }
}

#[test]
fn every_secret_column_needs_the_password_and_the_word() {
    let fixture = seeded();
    let farm = two_profiles(&fixture);
    for column in SECRETS {
        let (result, text) = run(&fixture, &chosen(&farm, &["name", column]), false);
        assert_eq!(result, Err(ExportError::ConfirmationRequired), "{column}");
        assert!(text.is_none(), "nothing is written for {column}");
    }
}

#[test]
fn confirmed_secret_columns_carry_the_proxy_password_the_account_password_and_the_key() {
    let fixture = seeded();
    let farm = two_profiles(&fixture);
    let mut columns = vec!["name"];
    columns.extend(SECRETS);
    let (result, text) = run(&fixture, &chosen(&farm, &columns), true);
    result.expect("exports with the password and the word");
    let text = text.expect("the file is written");
    for secret in [KEY, PROXY_SECRET, ACCOUNT_SECRET] {
        assert!(text.contains(secret), "{text}");
    }
}
