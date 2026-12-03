//! The proxies of the vault (P05, ADR 0072): one shared list, each with the id of its password record and the result
//! of its last check; a profile points at one or none.

use super::test_support::{add_secret_of, memory_database};
use super::{
    DbError, NewProfile, NewProxy, ProfileDetail, ProfileOverview, Profiles, Proxies, ProxyCheck,
    Violation,
};

fn proxy(port: u16) -> NewProxy {
    NewProxy {
        scheme: "socks5".to_owned(),
        host: "198.51.100.24".to_owned(),
        port,
        login: Some("user14".to_owned()),
        secret_id: None,
    }
}

fn profile(database: &super::Database) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates a profile")
}

#[test]
fn a_proxy_is_added_with_its_record_and_read_back_unchecked() {
    let database = memory_database();
    let secret = add_secret_of(&database, 5);
    let proxies = Proxies::new(database);
    let id = proxies
        .add(NewProxy {
            secret_id: Some(secret),
            ..proxy(1080)
        })
        .expect("adds");
    let stored = proxies.get(&id).expect("reads");
    assert_eq!((stored.scheme.as_str(), stored.port), ("socks5", 1080));
    assert_eq!(stored.login.as_deref(), Some("user14"));
    assert_eq!(stored.secret_id, Some(secret));
    let listed = proxies.list().expect("lists");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, id);
    assert_eq!(listed[0].check, None);
    assert_eq!(listed[0].profiles, 0);
}

#[test]
fn the_last_check_is_kept_with_its_reply_time() {
    let database = memory_database();
    let proxies = Proxies::new(database);
    let id = proxies.add(proxy(1080)).expect("adds");
    proxies
        .record_check(&id, Some(182), "2026-11-26T09:00:00.000Z")
        .expect("records");
    assert_eq!(
        proxies.list().expect("lists")[0].check,
        Some(ProxyCheck {
            ok: true,
            reply_ms: Some(182)
        })
    );
    proxies
        .record_check(&id, None, "2026-11-26T09:01:00.000Z")
        .expect("records");
    assert_eq!(
        proxies.list().expect("lists")[0].check,
        Some(ProxyCheck {
            ok: false,
            reply_ms: None
        })
    );
    assert_eq!(
        proxies.record_check("missing-id", None, "2026-11-26T09:01:00.000Z"),
        Err(DbError::NotFound)
    );
}

#[test]
fn a_profile_points_at_a_proxy_and_the_page_and_list_show_its_check() {
    let database = memory_database();
    let owner = profile(&database);
    let proxies = Proxies::new(database.clone());
    let id = proxies.add(proxy(1080)).expect("adds");
    proxies.assign(&owner, Some(&id)).expect("assigns");
    proxies
        .record_check(&id, Some(240), "2026-11-26T09:00:00.000Z")
        .expect("records");
    assert_eq!(proxies.list().expect("lists")[0].profiles, 1);
    let page = ProfileDetail::new(database.clone())
        .read(&owner)
        .expect("reads");
    let shown = page.proxy.expect("has a proxy");
    assert_eq!(shown.id, id);
    assert_eq!(
        shown.check,
        Some(ProxyCheck {
            ok: true,
            reply_ms: Some(240)
        })
    );
    let summaries = ProfileOverview::new(database.clone())
        .list()
        .expect("lists");
    assert!(summaries[0].has_proxy);
    assert_eq!(
        summaries[0].proxy_check,
        Some(ProxyCheck {
            ok: true,
            reply_ms: Some(240)
        })
    );
    proxies.assign(&owner, None).expect("clears");
    assert!(
        ProfileDetail::new(database)
            .read(&owner)
            .expect("reads")
            .proxy
            .is_none()
    );
}

#[test]
fn an_unknown_profile_or_proxy_is_refused() {
    let database = memory_database();
    let owner = profile(&database);
    let proxies = Proxies::new(database);
    assert_eq!(proxies.assign("missing-id", None), Err(DbError::NotFound));
    assert_eq!(
        proxies.assign(&owner, Some("00000000-0000-0000-0000-000000000000")),
        Err(DbError::Violation(Violation::ForeignKey))
    );
    assert_eq!(
        proxies.get("missing-id").map(|_| ()),
        Err(DbError::NotFound)
    );
}

#[test]
fn an_update_replaces_the_fields_and_keeps_the_profiles_and_the_check() {
    let database = memory_database();
    let owner = profile(&database);
    let first = add_secret_of(&database, 5);
    let second = add_secret_of(&database, 5);
    let proxies = Proxies::new(database);
    let id = proxies
        .add(NewProxy {
            secret_id: Some(first),
            ..proxy(1080)
        })
        .expect("adds");
    proxies.assign(&owner, Some(&id)).expect("assigns");
    proxies
        .record_check(&id, Some(182), "2026-11-26T09:00:00.000Z")
        .expect("records");
    proxies
        .update(
            &id,
            NewProxy {
                scheme: "http".to_owned(),
                host: "203.0.113.8".to_owned(),
                port: 8080,
                login: None,
                secret_id: Some(second),
            },
        )
        .expect("updates");
    let stored = proxies.get(&id).expect("reads");
    assert_eq!(
        (stored.scheme.as_str(), stored.host.as_str(), stored.port),
        ("http", "203.0.113.8", 8080)
    );
    assert_eq!((stored.login, stored.secret_id), (None, Some(second)));
    let listed = proxies.list().expect("lists");
    assert_eq!(listed[0].profiles, 1);
    assert_eq!(listed[0].check.map(|c| c.reply_ms), Some(Some(182)));
    assert_eq!(
        proxies.update("missing-id", proxy(1)),
        Err(DbError::NotFound)
    );
}

#[test]
fn a_deleted_proxy_leaves_its_profiles_without_one_and_names_its_record() {
    let database = memory_database();
    let owner = profile(&database);
    let other = profile(&database);
    let secret = add_secret_of(&database, 5);
    let proxies = Proxies::new(database.clone());
    let id = proxies
        .add(NewProxy {
            secret_id: Some(secret),
            ..proxy(1080)
        })
        .expect("adds");
    proxies.assign(&owner, Some(&id)).expect("assigns");
    proxies.assign(&other, Some(&id)).expect("assigns");
    let mut users = proxies.users(&id).expect("reads");
    users.sort();
    let mut expected = vec![owner.clone(), other.clone()];
    expected.sort();
    assert_eq!(users, expected);
    let deleted = proxies.delete(&id).expect("deletes");
    assert_eq!((deleted.secret_id, deleted.profiles), (Some(secret), 2));
    assert!(proxies.list().expect("lists").is_empty());
    let detail = ProfileDetail::new(database).read(&owner).expect("reads");
    assert!(detail.proxy.is_none());
    assert_eq!(proxies.delete(&id).map(|_| ()), Err(DbError::NotFound));
}
