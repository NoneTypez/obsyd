//! Proxies of profiles (P05, ADR 0072): a new proxy is checked before it is stored, its password goes into the vault
//! and reaches the checker only, a stored proxy is checked with the password read from the vault, and a profile
//! points at one proxy or none. The log keeps ids, results and reasons, never a host, a login or a password.

use std::sync::Mutex;

use super::{
    CheckOutcome, CheckTarget, CheckedProxy, CheckerError, ProxyChecker, ProxyDraft, ProxyError,
    ProxySpec, assign_with, check_new_with, check_stored_with, list_with, save_checked_with,
};
use crate::commands::profiles::{
    NewProfileRequest, ProxyState, create_profile_with, profile_page_with,
};
use crate::commands::test_fixture::{Fixture, handle, opened};
use crate::db::{ActivityLog, Proxies};

// check:secrets-allow: fictional values of the tests, never a real password
pub(super) const PROXY_PASSWORD: &str = "fictional-proxy-pass-14";
pub(super) const HOST: &str = "198.51.100.24";

/// Answers every check with `outcome` and remembers what it was asked (the password as given).
pub(super) struct FakeChecker {
    outcome: Result<CheckOutcome, CheckerError>,
    asked: Mutex<Vec<(ProxySpec, Option<String>)>>,
}

impl FakeChecker {
    fn new(outcome: Result<CheckOutcome, CheckerError>) -> Self {
        Self {
            outcome,
            asked: Mutex::new(Vec::new()),
        }
    }

    pub(super) fn works(ms: u32) -> Self {
        Self::new(Ok(CheckOutcome::Ok { reply_ms: ms }))
    }

    pub(super) fn fails(reason: &str) -> Self {
        Self::new(Ok(CheckOutcome::Fail {
            reason: reason.to_owned(),
        }))
    }

    pub(super) fn asked(&self) -> Vec<(ProxySpec, Option<String>)> {
        self.asked.lock().expect("not poisoned").clone()
    }
}

impl ProxyChecker for FakeChecker {
    fn check(
        &self,
        spec: &ProxySpec,
        password: Option<&str>,
        _target: &CheckTarget,
    ) -> Result<CheckOutcome, CheckerError> {
        self.asked
            .lock()
            .expect("not poisoned")
            .push((spec.clone(), password.map(str::to_owned)));
        self.outcome.clone()
    }
}

pub(super) fn target() -> CheckTarget {
    CheckTarget {
        url: "http://127.0.0.1:9/".to_owned(),
        timeout_ms: 1000,
    }
}

pub(super) fn draft() -> ProxyDraft {
    ProxyDraft {
        scheme: "socks5".to_owned(),
        host: HOST.to_owned(),
        port: 1080,
        login: Some("user14".to_owned()),
        password: Some(PROXY_PASSWORD.to_owned()),
    }
}

pub(super) fn profile(fixture: &Fixture) -> String {
    let request = NewProfileRequest {
        name: "Farm 014".to_owned(),
        group_id: None,
        proxy_id: None,
        notes: String::new(),
    };
    let (made, _) = fixture.call(|v| Ok(create_profile_with(v, &request)));
    made.expect("runs").expect("creates")
}

pub(super) fn check_new(
    fixture: &Fixture,
    checker: &FakeChecker,
    slot: &CheckedProxy,
    draft: ProxyDraft,
) -> Result<super::ProxyCheckResult, ProxyError> {
    check_new_with(fixture, checker, slot, &target(), draft).0
}

pub(super) fn save(
    fixture: &Fixture,
    slot: &CheckedProxy,
    profile: Option<&str>,
) -> Result<String, ProxyError> {
    fixture
        .call(|v| Ok(save_checked_with(v, slot, profile)))
        .0
        .expect("runs")
}

pub(super) fn audit(fixture: &Fixture) -> Vec<(String, String)> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(30)));
    let mut entries: Vec<_> = entries
        .expect("runs")
        .expect("reads the log")
        .into_iter()
        .filter(|e| e.category == "proxies")
        .map(|e| (e.action, e.details))
        .collect();
    entries.reverse();
    entries
}

pub(super) fn assert_no_secret_in_log(fixture: &Fixture) {
    for (_, details) in audit(fixture) {
        assert!(!details.contains(PROXY_PASSWORD), "{details}");
        assert!(!details.contains(HOST), "{details}");
        assert!(!details.contains("user14"), "{details}");
    }
}

#[test]
fn a_new_proxy_is_checked_with_its_password_and_kept_for_saving() {
    let fixture = opened();
    let checker = FakeChecker::works(182);
    let slot = CheckedProxy::default();
    let result = check_new(&fixture, &checker, &slot, draft()).expect("checks");
    assert!(result.ok);
    assert_eq!(result.reply_ms, Some(182));
    let asked = checker.asked();
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0].0.host, HOST);
    assert_eq!(asked[0].1.as_deref(), Some(PROXY_PASSWORD));
    assert!(slot.holds());
    assert_eq!(
        audit(&fixture),
        [(
            "check".to_owned(),
            "proxy=new; result=ok; ms=182".to_owned()
        )]
    );
}

#[test]
fn a_saved_proxy_keeps_its_password_in_the_vault_its_check_and_its_profile() {
    let fixture = opened();
    let owner = profile(&fixture);
    let slot = CheckedProxy::default();
    check_new(&fixture, &FakeChecker::works(182), &slot, draft()).expect("checks");
    let id = save(&fixture, &slot, Some(&owner)).expect("saves");
    assert!(!slot.holds());
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &owner)));
    let proxy = page
        .expect("runs")
        .expect("reads")
        .proxy
        .expect("has a proxy");
    assert_eq!(proxy.id, id);
    assert_eq!((proxy.state, proxy.reply_ms), (ProxyState::Ok, Some(182)));
    let (password, _) = fixture.call(|v| {
        let stored = Proxies::new(v.store_mut().database())
            .get(&id)
            .expect("reads");
        v.proxy_password(stored.secret_id.expect("has a record"))
    });
    assert_eq!(password.expect("reads").as_str(), PROXY_PASSWORD);
    let added = audit(&fixture).pop().expect("logged");
    assert_eq!(added.0, "add");
    assert_eq!(
        added.1,
        format!("proxy={id}; profile={owner}; scheme=socks5; password=yes")
    );
    assert_no_secret_in_log(&fixture);
}

#[test]
fn nothing_is_saved_without_a_working_check() {
    let fixture = opened();
    let slot = CheckedProxy::default();
    assert_eq!(save(&fixture, &slot, None), Err(ProxyError::NothingChecked));
    let result = check_new(&fixture, &FakeChecker::fails("auth"), &slot, draft()).expect("checks");
    assert!(!result.ok);
    assert_eq!(result.reply_ms, None);
    assert!(!slot.holds());
    assert_eq!(save(&fixture, &slot, None), Err(ProxyError::NothingChecked));
    assert_eq!(
        audit(&fixture),
        [(
            "check".to_owned(),
            "proxy=new; result=fail; reason=auth".to_owned()
        )]
    );
}

/// Drafts the core refuses, each with the refusal.
fn bad_drafts() -> Vec<(ProxyDraft, ProxyError)> {
    let with = |change: fn(&mut ProxyDraft)| {
        let mut bad = draft();
        change(&mut bad);
        bad
    };
    vec![
        (
            with(|d| d.scheme = "ftp".to_owned()),
            ProxyError::InvalidScheme,
        ),
        (with(|d| d.host = "  ".to_owned()), ProxyError::InvalidHost),
        (with(|d| d.host = "a b".to_owned()), ProxyError::InvalidHost),
        (
            with(|d| d.host = "user@host".to_owned()),
            ProxyError::InvalidHost,
        ),
        (with(|d| d.port = 0), ProxyError::InvalidPort),
        (with(|d| d.port = 65536), ProxyError::InvalidPort),
        (with(|d| d.login = None), ProxyError::InvalidLogin),
        (
            with(|d| d.login = Some("x".repeat(256))),
            ProxyError::InvalidLogin,
        ),
        (
            with(|d| d.password = Some("x".repeat(256))),
            ProxyError::InvalidPassword,
        ),
    ]
}

#[test]
fn a_bad_draft_is_refused_before_anything_is_asked() {
    let fixture = opened();
    let checker = FakeChecker::works(1);
    let slot = CheckedProxy::default();
    for (bad, error) in bad_drafts() {
        assert_eq!(
            check_new(&fixture, &checker, &slot, bad).map(|_| ()),
            Err(error)
        );
    }
    assert!(checker.asked().is_empty());
}

#[test]
fn a_login_without_a_password_and_no_login_at_all_are_both_fine() {
    let fixture = opened();
    let checker = FakeChecker::works(5);
    let slot = CheckedProxy::default();
    let open = ProxyDraft {
        login: None,
        password: None,
        ..draft()
    };
    check_new(&fixture, &checker, &slot, open).expect("checks");
    let id = save(&fixture, &slot, None).expect("saves");
    let (stored, _) = fixture.call(|v| Ok(Proxies::new(v.store_mut().database()).get(&id)));
    let stored = stored.expect("runs").expect("reads");
    assert_eq!((stored.login, stored.secret_id), (None, None));
}

#[test]
fn a_stored_proxy_is_checked_with_the_password_from_the_vault() {
    let fixture = opened();
    let slot = CheckedProxy::default();
    check_new(&fixture, &FakeChecker::works(182), &slot, draft()).expect("checks");
    let id = save(&fixture, &slot, None).expect("saves");
    let checker = FakeChecker::fails("timeout");
    let result = check_stored_with(&fixture, &checker, &target(), &id)
        .0
        .expect("checks");
    assert!(!result.ok);
    assert_eq!(checker.asked()[0].1.as_deref(), Some(PROXY_PASSWORD));
    let (rows, _) = fixture.call(|v| Ok(list_with(v)));
    let rows = rows.expect("runs").expect("lists");
    assert_eq!((rows[0].state, rows[0].reply_ms), (ProxyState::Fail, None));
    assert_eq!(
        audit(&fixture).pop().expect("logged").1,
        format!("proxy={id}; result=fail; reason=timeout")
    );
}

#[test]
fn a_check_without_a_sidecar_records_nothing() {
    let fixture = opened();
    let slot = CheckedProxy::default();
    check_new(&fixture, &FakeChecker::works(182), &slot, draft()).expect("checks");
    let id = save(&fixture, &slot, None).expect("saves");
    let checker = FakeChecker::new(Err(CheckerError::NoSidecar));
    let result = check_stored_with(&fixture, &checker, &target(), &id).0;
    assert_eq!(result.map(|_| ()), Err(ProxyError::SidecarUnavailable));
    let (rows, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(rows.expect("runs").expect("lists")[0].state, ProxyState::Ok);
    let unknown = check_stored_with(&fixture, &checker, &target(), "missing-id").0;
    assert_eq!(unknown.map(|_| ()), Err(ProxyError::UnknownProxy));
}

#[test]
fn a_profile_points_at_a_known_proxy_or_at_none() {
    let fixture = opened();
    let owner = profile(&fixture);
    let slot = CheckedProxy::default();
    check_new(&fixture, &FakeChecker::works(182), &slot, draft()).expect("checks");
    let id = save(&fixture, &slot, None).expect("saves");
    let assign = |profile: &str, proxy: Option<&str>| {
        fixture
            .call(|v| Ok(assign_with(v, profile, proxy)))
            .0
            .expect("runs")
    };
    assert_eq!(
        assign(&owner, Some("missing-id")),
        Err(ProxyError::UnknownProxy)
    );
    assert_eq!(
        assign("missing-id", Some(&id)),
        Err(ProxyError::UnknownProfile)
    );
    assign(&owner, Some(&id)).expect("assigns");
    let (rows, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(rows.expect("runs").expect("lists")[0].profiles, 1);
    assign(&owner, None).expect("clears");
    let log = audit(&fixture);
    assert_eq!(log[log.len() - 2].1, format!("profile={owner}; proxy={id}"));
    assert_eq!(log[log.len() - 1].1, format!("profile={owner}; proxy=none"));
}

#[test]
fn a_locked_vault_lists_and_checks_nothing() {
    let fixture = handle();
    let checker = FakeChecker::works(1);
    let slot = CheckedProxy::default();
    assert_eq!(
        check_new(&fixture, &checker, &slot, draft()).map(|_| ()),
        Err(ProxyError::Locked)
    );
    let (rows, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(rows.expect("runs").map(|_| ()), Err(ProxyError::Locked));
    assert!(checker.asked().is_empty());
}
