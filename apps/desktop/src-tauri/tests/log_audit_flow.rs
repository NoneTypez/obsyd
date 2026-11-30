//! L01 criterion 1 (ADR 0094) on the real encrypted database in a scratch folder: every sensitive action — a wallet
//! key shown (and refused), an account secret shown, an export (done and refused), an exchange connected (accepted
//! and refused) — is written by the real command and read back on the «Audit» tab with its kind, object and result.
//! The answer of the tab holds no secret, key or password. A password change comes with S04 (Q13). Every value is
//! fictional.

mod common;

use std::cell::Cell;

use common::Scratch;
use common::evm::{PASSWORD, opened_vault};
use obsyd_core::commands::{
    AppVault, AuditAction, AuditObject, AuditRequest, AuditResult, AuditWhy, ChainKey,
    ConnectExchange, ExchangeError, ExchangeNode, ExportRequest, GenerateWallets, KeyPermissions,
    NewAccountRequest, NewProfileRequest, PickedExport, SetChoice, SpotBalance, VaultHandle,
    add_account_with, audit_with, connect_checked_with, create_profile_with, export_with,
    generate_with, pick_export_with, reveal_account_with, reveal_wallet_key_with,
};
use obsyd_core::db::ExportSet;
use obsyd_core::signer::exchange::ExchangeId;
use zeroize::Zeroizing;

// check:secrets-allow: fictional values of the test
const ACCOUNT_SECRET: &str = "fictional-account-pass-5521";
// check:secrets-allow: fictional values of the test
const API_SECRET: &str = "fictional-api-secret-7710";

fn call<T>(vault: &VaultHandle, flow: impl FnOnce(&mut AppVault) -> T) -> T {
    vault.call(|v| Ok(flow(v))).0.expect("the vault call runs")
}

/// An exchange that accepts the first key and refuses the next.
struct Node {
    checked: Cell<u32>,
}

impl ExchangeNode for Node {
    fn check_key(&self, _: ExchangeId, _: &str) -> Result<KeyPermissions, ExchangeError> {
        self.checked.set(self.checked.get() + 1);
        if self.checked.get() == 1 {
            Ok(KeyPermissions {
                read: true,
                spot: Some(true),
                withdraw: Some(false),
            })
        } else {
            Err(ExchangeError::InvalidKey)
        }
    }

    fn balances(&self, _: ExchangeId, _: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        Ok(Vec::new())
    }
}

fn connect(vault: &VaultHandle, node: &Node, exchange: &str) -> bool {
    let request = ConnectExchange {
        exchange: exchange.to_owned(),
        label: "Main".to_owned(),
        api_key: format!("fictional-api-key-{exchange}"),
        secret: Zeroizing::new(API_SECRET.to_owned()),
        passphrase: (exchange == "okx").then(|| Zeroizing::new("fictional-pass".to_owned())),
    };
    connect_checked_with(vault, node, request).0.is_ok()
}

fn wallets(columns: Option<Vec<String>>) -> ExportRequest {
    ExportRequest {
        sets: vec![SetChoice {
            set: ExportSet::Wallets,
            rows: None,
            columns,
            period: None,
        }],
    }
}

/// Every sensitive action once, through the functions behind the window's commands; the shown key's text.
fn act(scratch: &Scratch, vault: &VaultHandle) -> String {
    let made = call(vault, |v| {
        generate_with(
            v,
            &GenerateWallets {
                chain: ChainKey::Evm,
                count: 1,
            },
        )
    })
    .expect("makes a wallet");
    let wallet = made[0].id.clone();
    let profile = call(vault, |v| {
        create_profile_with(
            v,
            &NewProfileRequest {
                name: "Farm 022".to_owned(),
                group_id: None,
                proxy_id: None,
                notes: String::new(),
            },
        )
    })
    .expect("creates a profile");
    let account = call(vault, |v| {
        add_account_with(
            v,
            NewAccountRequest {
                profile_id: profile,
                kind: "discord".to_owned(),
                login: "farm022".to_owned(),
                secret: Some(ACCOUNT_SECRET.to_owned()),
            },
        )
    })
    .expect("adds an account");
    assert!(
        call(vault, |v| reveal_wallet_key_with(
            v,
            &wallet,
            "wrong".to_owned()
        ))
        .is_err()
    );
    let key = call(vault, |v| {
        reveal_wallet_key_with(v, &wallet, PASSWORD.to_owned())
    })
    .expect("shows the key");
    call(vault, |v| {
        reveal_account_with(v, &account, PASSWORD.to_owned())
    })
    .expect("shows the secret");
    let picked = PickedExport::default();
    pick_export_with(&picked, Some(scratch.file("out.csv")), false, "2026-11-30").expect("a place");
    let gated = wallets(Some(vec!["address".to_owned(), "private_key".to_owned()]));
    let refused = call(vault, |v| {
        export_with(
            v,
            &picked,
            &gated,
            Some("wrong".to_owned()),
            Some("EXPORT".to_owned()),
        )
    });
    assert!(refused.is_err());
    let plain = wallets(Some(vec!["address".to_owned()]));
    call(vault, |v| export_with(v, &picked, &plain, None, None)).expect("exports");
    let node = Node {
        checked: Cell::new(0),
    };
    assert!(connect(vault, &node, "bybit"));
    assert!(!connect(vault, &node, "okx"));
    key.value
}

#[test]
fn every_sensitive_action_is_written_and_shown_on_the_audit_tab() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let key = act(&scratch, &vault);

    let database = call(&vault, |v| v.store_mut().database());
    let page = audit_with(&database, &AuditRequest::default()).expect("reads the audit");

    let seen: Vec<(AuditAction, AuditResult, Option<AuditWhy>)> = page
        .rows
        .iter()
        .map(|row| (row.action, row.result, row.why))
        .collect();
    assert_eq!(
        seen,
        [
            (
                AuditAction::Connect,
                AuditResult::Failed,
                Some(AuditWhy::KeyRefused)
            ),
            (AuditAction::Connect, AuditResult::Ok, None),
            (AuditAction::Export, AuditResult::Ok, None),
            (
                AuditAction::Export,
                AuditResult::Denied,
                Some(AuditWhy::Unconfirmed)
            ),
            (AuditAction::Reveal, AuditResult::Ok, None),
            (AuditAction::Reveal, AuditResult::Ok, None),
            (
                AuditAction::Reveal,
                AuditResult::Denied,
                Some(AuditWhy::Unconfirmed)
            ),
        ]
    );
    assert_eq!(page.total, 7);
    let objects: Vec<&AuditObject> = page.rows.iter().map(|row| &row.object).collect();
    assert!(
        matches!(objects[0], AuditObject::Exchange { exchange, account: None } if exchange == "OKX")
    );
    assert!(
        matches!(objects[1], AuditObject::Exchange { exchange, account: Some(label) } if exchange == "Bybit" && label == "Main")
    );
    assert!(matches!(objects[2], AuditObject::Export { set } if set == "wallets"));
    assert!(
        matches!(objects[4], AuditObject::Account { account: Some(a) } if a.profile == "Farm 022" && a.service == "discord")
    );
    assert!(
        matches!(objects[5], AuditObject::WalletKey { wallet: Some(w) } if w.chain == "evm" && w.profile.is_none())
    );

    let answer = serde_json::to_string(&page).expect("serializes");
    for secret in [key.as_str(), ACCOUNT_SECRET, API_SECRET, PASSWORD] {
        assert!(!answer.contains(secret), "the audit answer holds a secret");
    }
}
