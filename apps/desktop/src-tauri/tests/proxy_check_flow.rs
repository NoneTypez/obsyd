//! P05 criterion 1 (ADR 0072) with the real sidecar from source and a local SOCKS5 proxy: a new proxy is checked
//! through the sidecar before it is saved, its password goes into the vault and reaches the proxy, a stored proxy is
//! checked again with the password from the vault, and the profile shows the result. The password is never in a
//! result, the profile page, the log, the sidecar's own output or the database file. No public network. S03 (ADR 0099):
//! an edit that keeps the password is checked with the one from the vault; a wrong new one changes nothing.

mod common;

use std::time::Duration;

use common::evm::{opened_vault, tapped_sidecar};
use common::proxy::{closed_port, socks5, target};
use common::{Scratch, contains};
use obsyd_core::commands::{
    CheckedProxy, NewProfileRequest, ProxyCheckTarget, ProxyDraft, ProxyEdit, ProxyState,
    SidecarChecker, check_edited_proxy_with, check_new_proxy_with, check_proxy_with,
    create_profile_with, profile_page_with, save_checked_proxy_with, update_checked_proxy_with,
};
use obsyd_core::db::ActivityLog;
use obsyd_core::sidecar::Sidecar;
use serde_json::Value;

// check:secrets-allow: fictional values of the test, never a real password
const PROXY_PASSWORD: &str = "fictional-proxy-pass-5521";
const LOGIN: &str = "user14";

fn checker(
    sidecar: &Sidecar,
) -> SidecarChecker<impl Fn(&str, Value) -> Result<Value, obsyd_core::sidecar::SidecarError> + '_> {
    SidecarChecker(move |method: &str, params| {
        sidecar.call(method, params, Duration::from_secs(15))
    })
}

fn draft(port: u16, password: &str) -> ProxyDraft {
    ProxyDraft {
        scheme: "socks5".to_owned(),
        host: "127.0.0.1".to_owned(),
        port: u32::from(port),
        login: Some(LOGIN.to_owned()),
        password: Some(password.to_owned()),
    }
}

fn local_target() -> ProxyCheckTarget {
    ProxyCheckTarget {
        url: format!("http://localhost:{}/", target()),
        timeout_ms: 5000,
    }
}

#[test]
fn a_proxy_is_checked_saved_and_checked_again_through_the_sidecar_without_leaking_its_password() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, tap) = tapped_sidecar();
    let (port, seen) = socks5(LOGIN, PROXY_PASSWORD);
    let goal = local_target();
    let slot = CheckedProxy::default();
    let request = NewProfileRequest {
        name: "Farm 014".to_owned(),
        group_id: None,
        proxy_id: None,
        notes: String::new(),
    };
    let owner = vault
        .call(|v| Ok(create_profile_with(v, &request)))
        .0
        .expect("runs")
        .expect("creates");

    let first = check_new_proxy_with(
        &vault,
        &checker(&sidecar),
        &slot,
        &goal,
        draft(port, PROXY_PASSWORD),
    );
    let first = first.0.expect("checks");
    assert!(first.ok && first.reply_ms.is_some(), "{first:?}");
    let id = vault
        .call(|v| Ok(save_checked_proxy_with(v, &slot, Some(&owner))))
        .0
        .expect("runs")
        .expect("saves");
    let again = check_proxy_with(&vault, &checker(&sidecar), &goal, &id)
        .0
        .expect("checks");
    assert!(again.ok);
    let told = seen.lock().expect("not poisoned").clone();
    let pair = (LOGIN.to_owned(), PROXY_PASSWORD.to_owned());
    assert_eq!(
        told,
        [pair.clone(), pair],
        "from the draft, then from the vault"
    );

    let page = vault
        .call(|v| Ok(profile_page_with(v, &owner)))
        .0
        .expect("runs")
        .expect("reads");
    let shown = page.proxy.clone().expect("has a proxy");
    assert_eq!(
        (shown.id.as_str(), shown.state),
        (id.as_str(), ProxyState::Ok)
    );
    assert_eq!(shown.reply_ms, again.reply_ms);

    let log = vault
        .call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)))
        .0;
    let log = format!("{:?}", log.expect("runs").expect("reads"));
    let replies: Vec<String> = String::from_utf8_lossy(&tap.lock().expect("tap"))
        .lines()
        .filter(|l| l.contains("\"result\""))
        .map(str::to_owned)
        .collect();
    assert!(!replies.is_empty(), "the tap saw the answers");
    for text in [
        format!("{first:?}{again:?}"),
        format!("{page:?}"),
        log,
        sidecar.stderr_tail().join("\n"),
        replies.join("\n"),
    ] {
        assert!(!text.contains(PROXY_PASSWORD), "{text}");
    }
    let file = std::fs::read(scratch.file("obsyd.db")).expect("the database file exists");
    assert!(
        !contains(&file, PROXY_PASSWORD.as_bytes()),
        "the file is encrypted"
    );
}

#[test]
fn a_wrong_password_or_a_closed_proxy_is_a_failed_check_and_nothing_is_kept() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, _) = tapped_sidecar();
    let (port, _) = socks5(LOGIN, PROXY_PASSWORD);
    let goal = local_target();
    let slot = CheckedProxy::default();
    for wrong in [
        draft(port, "fictional-not-it"),
        draft(closed_port(), PROXY_PASSWORD),
    ] {
        let result = check_new_proxy_with(&vault, &checker(&sidecar), &slot, &goal, wrong)
            .0
            .expect("checks");
        assert!(!result.ok && result.reply_ms.is_none(), "{result:?}");
        assert!(!slot.holds());
    }
    let log = vault
        .call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)))
        .0;
    let details: Vec<String> = log
        .expect("runs")
        .expect("reads")
        .into_iter()
        .map(|e| e.details)
        .collect();
    assert_eq!(
        details,
        [
            "proxy=new; result=fail; reason=refused",
            "proxy=new; result=fail; reason=auth"
        ]
    );
}

fn edit(id: &str, port: u16, password: Option<&str>) -> ProxyEdit {
    ProxyEdit {
        proxy_id: id.to_owned(),
        scheme: "socks5".to_owned(),
        host: "localhost".to_owned(),
        port: u32::from(port),
        login: Some(LOGIN.to_owned()),
        password: password.map(str::to_owned),
    }
}

#[test]
fn an_edit_keeping_the_password_is_checked_with_the_stored_one_and_a_wrong_new_one_changes_nothing()
{
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    let (sidecar, _) = tapped_sidecar();
    let (port, seen) = socks5(LOGIN, PROXY_PASSWORD);
    let goal = local_target();
    let slot = CheckedProxy::default();
    let checked = check_new_proxy_with(
        &vault,
        &checker(&sidecar),
        &slot,
        &goal,
        draft(port, PROXY_PASSWORD),
    );
    assert!(checked.0.expect("checks").ok);
    let id = vault
        .call(|v| Ok(save_checked_proxy_with(v, &slot, None)))
        .0
        .expect("runs")
        .expect("saves");

    let kept = check_edited_proxy_with(
        &vault,
        &checker(&sidecar),
        &slot,
        &goal,
        edit(&id, port, None),
    );
    assert!(kept.0.expect("checks").ok);
    vault
        .call(|v| Ok(update_checked_proxy_with(v, &slot)))
        .0
        .expect("runs")
        .expect("saves");
    let told = seen.lock().expect("not poisoned").clone();
    assert_eq!(told.last().map(|p| p.1.as_str()), Some(PROXY_PASSWORD));

    let wrong = check_edited_proxy_with(
        &vault,
        &checker(&sidecar),
        &slot,
        &goal,
        edit(&id, port, Some("fictional-wrong-pass")),
    );
    assert!(!wrong.0.expect("answers").ok);
    assert!(!slot.holds(), "nothing waits for a save");
    let again = check_proxy_with(&vault, &checker(&sidecar), &goal, &id)
        .0
        .expect("checks");
    assert!(again.ok, "the stored password still works");
}
