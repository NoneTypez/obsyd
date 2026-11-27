//! The core side of a plugin's token and message calls (PL07): the token of the target profile's account goes only
//! towards the hosts of its service in the core's table — a host outside it is refused before the target or the
//! vault is read — and a message is signed with the key of the target in flight, never typed data.

use serde_json::json;

use super::stand::{Stand, TOKEN};
use super::{CallError, code};
use crate::runs::RunError;
use crate::sidecar::rpc::ErrorCode;

fn token(stand: &Stand, service: &str, host: &str) -> Result<String, CallError> {
    let answer = stand.call("account_token", json!({ "service": service, "host": host }))?;
    Ok(answer["header"].as_str().expect("a header").to_owned())
}

#[test]
fn a_discord_token_goes_as_it_is_and_a_github_token_as_bearer() {
    let stand = Stand::new();
    stand.account("discord", "farm014", Some(TOKEN));
    stand.account("github", "farm014-gh", Some("fictional-github-token-31"));
    assert_eq!(
        token(&stand, "discord", "discord.com"),
        Ok(TOKEN.to_owned())
    );
    assert_eq!(
        token(&stand, "github", "api.github.com"),
        Ok("Bearer fictional-github-token-31".to_owned())
    );
}

#[test]
fn a_host_outside_the_service_s_table_is_refused_before_anything_is_read() {
    let stand = Stand::new();
    stand.account("discord", "farm014", Some(TOKEN));
    let hosts = [
        "discord.com.evil.test",
        "cdn.discord.com",
        "api.example.org",
        "DISCORD.COM",
        "api.github.com",
        "",
    ];
    for host in hosts {
        assert_eq!(
            token(&stand, "discord", host),
            Err(CallError::HostNotAllowed),
            "{host}"
        );
    }
    // A service that keeps a password, not a token, has no hosts at all.
    assert_eq!(
        token(&stand, "twitter", "x.com"),
        Err(CallError::HostNotAllowed)
    );
    // Neither a stopped target nor a locked vault is reached for a wrong host.
    let _ = stand.fixture.call(|v| {
        v.lock();
        Ok(())
    });
    let refused = stand.call(
        "account_token",
        json!({ "runId": "nothing", "service": "discord", "host": "evil.test" }),
    );
    assert_eq!(refused, Err(CallError::HostNotAllowed));
}

#[test]
fn several_accounts_of_a_service_need_the_login() {
    let stand = Stand::new();
    stand.account("discord", "farm014", Some(TOKEN));
    stand.account("discord", "farm014_alt", Some("fictional-alt-token-77"));
    assert_eq!(
        token(&stand, "discord", "discord.com"),
        Err(CallError::Invalid)
    );
    let chosen = stand.call(
        "account_token",
        json!({ "service": "discord", "login": "farm014_alt", "host": "discord.com" }),
    );
    assert_eq!(
        chosen.expect("a header")["header"],
        "fictional-alt-token-77"
    );
    let unknown = stand.call(
        "account_token",
        json!({ "service": "discord", "login": "nobody", "host": "discord.com" }),
    );
    assert_eq!(unknown, Err(CallError::NotFound));
}

#[test]
fn an_account_without_a_token_or_a_target_without_a_profile_has_nothing() {
    let stand = Stand::new();
    assert_eq!(
        token(&stand, "discord", "discord.com"),
        Err(CallError::NotFound)
    );
    stand.account("discord", "farm014", None);
    assert_eq!(
        token(&stand, "discord", "discord.com"),
        Err(CallError::NotFound)
    );
    let pool = Stand::pool();
    assert_eq!(
        token(&pool, "discord", "discord.com"),
        Err(CallError::NotFound)
    );
}

#[test]
fn only_the_target_in_flight_of_a_run_this_process_carries_out_is_served() {
    let stand = Stand::new();
    stand.account("discord", "farm014", Some(TOKEN));
    let other = stand.call(
        "account_token",
        json!({ "itemId": "nothing", "service": "discord", "host": "discord.com" }),
    );
    assert_eq!(other, Err(CallError::Run(RunError::UnknownItem)));
    stand.pins.release(&stand.run);
    assert_eq!(
        token(&stand, "discord", "discord.com"),
        Err(CallError::Run(RunError::UnknownRun))
    );
}

#[test]
fn a_call_with_a_field_of_its_own_is_invalid() {
    let stand = Stand::new();
    stand.account("discord", "farm014", Some(TOKEN));
    let refused = stand.call(
        "account_token",
        json!({ "service": "discord", "host": "discord.com", "walletId": stand.wallet }),
    );
    assert_eq!(refused, Err(CallError::Invalid));
    assert_eq!(stand.call("unknown", json!({})), Err(CallError::Unknown));
}

#[test]
fn a_message_is_signed_with_the_key_of_the_target() {
    let stand = Stand::new();
    let signed = stand
        .call("sign_message", json!({ "text": "hello" }))
        .expect("signs");
    // The `ascii` vector of `message_vectors.json` (viem, the same key).
    assert!(
        signed["signature"]
            .as_str()
            .expect("text")
            .starts_with("0x9208d5f8")
    );
}

#[test]
fn typed_data_too_long_or_unreadable_text_is_never_signed() {
    let stand = Stand::new();
    let typed = json!({ "text": "x", "typedData": { "primaryType": "Permit" } });
    assert_eq!(stand.call("sign_message", typed), Err(CallError::Invalid));
    let long = "a".repeat(2049);
    assert_eq!(
        stand.call("sign_message", json!({ "text": long })),
        Err(CallError::Invalid)
    );
    let digest = "\u{19}\u{1}domain";
    assert_eq!(
        stand.call("sign_message", json!({ "text": digest })),
        Err(CallError::Invalid)
    );
    stand.pins.release(&stand.run);
    assert_eq!(
        stand.call("sign_message", json!({ "text": "hello" })),
        Err(CallError::Run(RunError::UnknownRun))
    );
}

#[test]
fn every_refusal_has_its_protocol_code() {
    assert_eq!(code(CallError::HostNotAllowed), ErrorCode::NotAllowlisted);
    assert_eq!(code(CallError::NotFound), ErrorCode::NotFound);
    assert_eq!(code(CallError::Invalid), ErrorCode::InvalidParams);
    assert_eq!(code(CallError::Unknown), ErrorCode::MethodNotFound);
    assert_eq!(code(CallError::Run(RunError::Paused)), ErrorCode::RunPaused);
    assert_eq!(
        code(CallError::Run(RunError::Finished)),
        ErrorCode::RunStopped
    );
    assert_eq!(
        code(CallError::Run(RunError::ItemState)),
        ErrorCode::RunNotAllowed
    );
}
