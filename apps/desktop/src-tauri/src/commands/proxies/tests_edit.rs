//! Editing and deleting a proxy (S03, ADR 0099): an edit is checked before it is stored, as a new proxy is; the
//! password field keeps (`null`), drops (`""`) or replaces the stored one, and a replaced or dropped record goes in
//! the same step. A deletion takes the row and its record, leaves its profiles without a proxy and is refused while
//! one of them is in a running run. The log keeps ids and counts, never a host, a login or a password.

use super::tests::{
    FakeChecker, HOST, PROXY_PASSWORD, assert_no_secret_in_log, audit, check_new, draft, profile,
    save, target,
};
use super::{
    CheckedProxy, ProxyEdit, ProxyError, assign_with, check_edited_with, delete_with,
    proxy_form_with, update_checked_with,
};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::Proxies;
use crate::db::test_support::{add_running_profile_item, count_rows};
use crate::vault::SecretId;

// check:secrets-allow: a fictional value of the tests, never a real password
const NEW_PASSWORD: &str = "fictional-proxy-pass-15";

fn stored(fixture: &Fixture) -> String {
    let slot = CheckedProxy::default();
    check_new(fixture, &FakeChecker::works(182), &slot, draft()).expect("checks");
    save(fixture, &slot, None).expect("saves")
}

fn edit(id: &str, password: Option<&str>) -> ProxyEdit {
    ProxyEdit {
        proxy_id: id.to_owned(),
        scheme: "http".to_owned(),
        host: " 203.0.113.8 ".to_owned(),
        port: 8080,
        login: Some("user15".to_owned()),
        password: password.map(str::to_owned),
    }
}

fn record_of(fixture: &Fixture, id: &str) -> Option<SecretId> {
    let (proxy, _) = fixture.call(|v| Ok(Proxies::new(v.store_mut().database()).get(id)));
    proxy.expect("runs").expect("reads").secret_id
}

fn password_of(fixture: &Fixture, record: SecretId) -> Option<String> {
    let (read, _) = fixture.call(|v| Ok(v.proxy_password(record).ok()));
    read.expect("runs").map(|p| p.to_string())
}

fn secrets(fixture: &Fixture) -> i64 {
    let (count, _) = fixture.call(|v| Ok(count_rows(&v.store_mut().database(), "secrets")));
    count.expect("runs")
}

fn check_edit(
    fixture: &Fixture,
    checker: &FakeChecker,
    slot: &CheckedProxy,
    edit: ProxyEdit,
) -> Result<super::ProxyCheckResult, ProxyError> {
    check_edited_with(fixture, checker, slot, &target(), edit).0
}

fn update(fixture: &Fixture, slot: &CheckedProxy) -> Result<(), ProxyError> {
    fixture
        .call(|v| Ok(update_checked_with(v, slot)))
        .0
        .expect("runs")
}

#[test]
fn the_form_of_a_stored_proxy_has_its_login_and_only_whether_a_password_is_kept() {
    let fixture = opened();
    let id = stored(&fixture);
    let (form, _) = fixture.call(|v| Ok(proxy_form_with(v, &id)));
    let form = form.expect("runs").expect("reads");
    assert_eq!(
        (form.scheme.as_str(), form.host.as_str(), form.port),
        ("socks5", HOST, 1080)
    );
    assert_eq!(form.login.as_deref(), Some("user14"));
    assert!(form.kept);
    let (missing, _) = fixture.call(|v| Ok(proxy_form_with(v, "missing-id")));
    assert_eq!(
        missing.expect("runs").map(|_| ()),
        Err(ProxyError::UnknownProxy)
    );
}

#[test]
fn a_kept_password_is_read_from_the_vault_for_the_check_and_stays() {
    let fixture = opened();
    let id = stored(&fixture);
    let record = record_of(&fixture, &id);
    let checker = FakeChecker::works(240);
    let slot = CheckedProxy::default();
    let result = check_edit(&fixture, &checker, &slot, edit(&id, None)).expect("checks");
    assert!(result.ok);
    let asked = checker.asked();
    assert_eq!(asked[0].0.host, "203.0.113.8");
    assert_eq!(asked[0].1.as_deref(), Some(PROXY_PASSWORD));
    let before = secrets(&fixture);
    update(&fixture, &slot).expect("saves");
    assert!(!slot.holds());
    assert_eq!(record_of(&fixture, &id), record);
    assert_eq!(secrets(&fixture), before);
    let (list, _) = fixture.call(|v| Ok(Proxies::new(v.store_mut().database()).list()));
    let row = &list.expect("runs").expect("lists")[0];
    assert_eq!((row.scheme.as_str(), row.port), ("http", 8080));
    assert_eq!(row.check.and_then(|c| c.reply_ms), Some(240));
    assert_eq!(audit(&fixture).last().map(|e| e.0.as_str()), Some("edit"));
    assert!(
        audit(&fixture)
            .last()
            .expect("an entry")
            .1
            .ends_with("password=kept")
    );
    assert_no_secret_in_log(&fixture);
}

#[test]
fn a_new_password_replaces_the_record_and_an_empty_one_drops_it() {
    let fixture = opened();
    let id = stored(&fixture);
    let old = record_of(&fixture, &id).expect("a record");
    let slot = CheckedProxy::default();
    let checker = FakeChecker::works(190);
    check_edit(&fixture, &checker, &slot, edit(&id, Some(NEW_PASSWORD))).expect("checks");
    assert_eq!(checker.asked()[0].1.as_deref(), Some(NEW_PASSWORD));
    update(&fixture, &slot).expect("saves");
    let new = record_of(&fixture, &id).expect("a new record");
    assert_ne!(new, old);
    assert_eq!(password_of(&fixture, new).as_deref(), Some(NEW_PASSWORD));
    assert_eq!(password_of(&fixture, old), None, "the old record is gone");

    let before = secrets(&fixture);
    check_edit(&fixture, &checker, &slot, edit(&id, Some(""))).expect("checks");
    update(&fixture, &slot).expect("saves");
    assert_eq!(record_of(&fixture, &id), None);
    assert_eq!(secrets(&fixture), before - 1);
    assert_no_secret_in_log(&fixture);
}

#[test]
fn a_failed_or_mixed_up_check_saves_nothing() {
    let fixture = opened();
    let id = stored(&fixture);
    let slot = CheckedProxy::default();
    let failed = check_edit(
        &fixture,
        &FakeChecker::fails("timeout"),
        &slot,
        edit(&id, None),
    );
    assert!(!failed.expect("answers").ok);
    assert_eq!(update(&fixture, &slot), Err(ProxyError::NothingChecked));

    let unknown = check_edit(
        &fixture,
        &FakeChecker::works(1),
        &slot,
        edit("missing-id", None),
    );
    assert_eq!(unknown.map(|r| r.ok), Err(ProxyError::UnknownProxy));

    check_new(&fixture, &FakeChecker::works(1), &slot, draft()).expect("checks");
    assert_eq!(update(&fixture, &slot), Err(ProxyError::NothingChecked));
    check_edit(&fixture, &FakeChecker::works(1), &slot, edit(&id, None)).expect("checks");
    assert_eq!(save(&fixture, &slot, None), Err(ProxyError::NothingChecked));
    let (proxy, _) = fixture.call(|v| Ok(Proxies::new(v.store_mut().database()).get(&id)));
    assert_eq!(proxy.expect("runs").expect("reads").host, HOST);
}

#[test]
fn a_deleted_proxy_takes_its_record_and_leaves_its_profiles_without_one() {
    let fixture = opened();
    let id = stored(&fixture);
    let record = record_of(&fixture, &id).expect("a record");
    let owner = profile(&fixture);
    let (assigned, _) = fixture.call(|v| Ok(assign_with(v, &owner, Some(&id))));
    assigned.expect("runs").expect("assigns");
    let (deleted, _) = fixture.call(|v| Ok(delete_with(v, &id)));
    deleted.expect("runs").expect("deletes");
    let (list, _) = fixture.call(|v| Ok(Proxies::new(v.store_mut().database()).list()));
    assert!(list.expect("runs").expect("lists").is_empty());
    assert_eq!(password_of(&fixture, record), None);
    let last = audit(&fixture).last().cloned().expect("an entry");
    assert_eq!(last.0, "delete");
    assert_eq!(last.1, format!("proxy={id}; profiles=1; password=yes"));
    assert_no_secret_in_log(&fixture);
    let (again, _) = fixture.call(|v| Ok(delete_with(v, &id)));
    assert_eq!(again.expect("runs"), Err(ProxyError::UnknownProxy));
}

#[test]
fn a_proxy_of_a_profile_in_a_running_run_is_not_deleted() {
    let fixture = opened();
    let id = stored(&fixture);
    let owner = profile(&fixture);
    let (assigned, _) = fixture.call(|v| Ok(assign_with(v, &owner, Some(&id))));
    assigned.expect("runs").expect("assigns");
    fixture
        .call(|v| {
            add_running_profile_item(&v.store_mut().database(), &owner);
            Ok(())
        })
        .0
        .expect("runs");
    let (busy, _) = fixture.call(|v| Ok(delete_with(v, &id)));
    assert_eq!(busy.expect("runs"), Err(ProxyError::InActiveRun));
    assert!(record_of(&fixture, &id).is_some());
}
