//! The page of one profile (P03): everything its tabs show, read at once, and the notes saved with an audit line
//! that never holds their text.

use super::{
    NewProfileRequest, ProfileError, ProxyState, create_profile_with, profile_page_with,
    save_notes_with,
};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::ActivityLog;
use crate::db::test_support::{add_account, add_secret_of};

const NOTE: &str = "Keep bridge volume under the weekly cap";

fn make(fixture: &Fixture, notes: &str) -> String {
    let request = NewProfileRequest {
        name: "Farm 014".to_owned(),
        group_id: None,
        notes: notes.to_owned(),
    };
    let (made, _) = fixture.call(|v| Ok(create_profile_with(v, &request)));
    made.expect("runs").expect("creates")
}

fn audit(fixture: &Fixture) -> Vec<(String, String)> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    entries
        .expect("runs")
        .expect("reads the log")
        .into_iter()
        .map(|e| (e.action, e.details))
        .collect()
}

#[test]
fn the_page_reads_accounts_without_secrets_and_no_proxy_or_browser_yet() {
    let fixture = opened();
    let id = make(&fixture, "Season 2");
    fixture
        .call(|v| {
            let database = v.store_mut().database();
            add_account(
                &database,
                &id,
                "farm014#2210",
                Some(add_secret_of(&database, 4)),
            );
            Ok(())
        })
        .0
        .expect("runs");
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &id)));
    let page = page.expect("runs").expect("reads");
    assert_eq!(page.notes, "Season 2");
    assert_eq!(page.accounts.len(), 1);
    assert_eq!(page.accounts[0].kind, "discord");
    assert!(page.accounts[0].stored);
    assert_eq!(page.proxy, None);
    assert_eq!(page.browser, None);
    assert!(page.wallets.is_empty());
}

#[test]
fn a_set_proxy_is_not_checked_and_has_no_reply_time_until_the_proxy_check() {
    let fixture = opened();
    let id = make(&fixture, "");
    fixture.call(|v| {
        let database = v.store_mut().database();
        database
            .with(|conn| {
                conn.execute_batch(&format!(
                    "INSERT INTO proxies (id, scheme, host, port, login) \
                     VALUES ('00000000-0000-4000-8000-0000000000a1', 'socks5', '198.51.100.24', 1080, 'user14');
                     UPDATE profiles SET proxy_id = '00000000-0000-4000-8000-0000000000a1' WHERE id = '{id}';"
                ))?;
                Ok(())
            })
            .expect("sets a proxy");
        Ok(())
    })
    .0
    .expect("runs");
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &id)));
    let proxy = page.expect("runs").expect("reads").proxy.expect("a proxy");
    assert_eq!(proxy.state, ProxyState::Unchecked);
    assert_eq!(proxy.reply_ms, None);
    assert!(!proxy.stored);
    assert_eq!(proxy.port, 1080);
}

#[test]
fn a_saved_note_reads_back_and_the_log_keeps_its_length_only() {
    let fixture = opened();
    let id = make(&fixture, "");
    let (saved, _) = fixture.call(|v| Ok(save_notes_with(v, &id, NOTE)));
    saved.expect("runs").expect("saves");
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, &id)));
    assert_eq!(page.expect("runs").expect("reads").notes, NOTE);
    let log = audit(&fixture);
    let expected = format!("profile={id}; chars={}", NOTE.chars().count());
    assert!(log.contains(&("notes".to_owned(), expected)));
    assert!(log.iter().all(|(_, details)| !details.contains("bridge")));
}

#[test]
fn an_unknown_profile_is_not_found_for_the_page_and_the_notes() {
    let fixture = opened();
    let unknown = "00000000-0000-4000-8000-00000000dead";
    let (page, _) = fixture.call(|v| Ok(profile_page_with(v, unknown)));
    assert_eq!(page.expect("runs"), Err(ProfileError::NotFound));
    let (saved, _) = fixture.call(|v| Ok(save_notes_with(v, unknown, NOTE)));
    assert_eq!(saved.expect("runs"), Err(ProfileError::NotFound));
    assert!(audit(&fixture).iter().all(|(action, _)| action != "notes"));
}
