//! Showing or hiding a found token (N09, ADR 0098): the person's choice overrides the spam rule, `null` gives the
//! token back to the rule, an unknown token changes nothing, and the log names the network only.

use super::WalletError;
use super::token_hide::{TokenVisibility, set_token_hidden_with};
use crate::commands::test_fixture::opened;
use crate::db::{ActivityLog, FoundTokens, TokenMeta};

const TOKEN: &str = "0x00000000000000000000000000000000000A11CE";

fn request(token: &str, hidden: Option<bool>) -> TokenVisibility {
    TokenVisibility {
        network: "evm:1".to_owned(),
        token: token.to_owned(),
        hidden,
    }
}

#[test]
fn the_choice_is_kept_logged_without_the_token_and_an_unknown_token_is_refused() {
    let fixture = opened();
    fixture
        .call(|v| {
            let meta = TokenMeta {
                chain_key: "evm:1".to_owned(),
                token: TOKEN.to_owned(),
                symbol: Some("ALICE".to_owned()),
                decimals: 6,
                program: None,
            };
            Ok(
                FoundTokens::new(v.store_mut().database())
                    .put_meta(&[meta], "2026-12-03T10:00:00Z"),
            )
        })
        .0
        .expect("runs")
        .expect("puts");
    let set = |token: &str, hidden| {
        fixture
            .call(|v| Ok(set_token_hidden_with(v, &request(token, hidden))))
            .0
            .expect("runs")
    };
    assert_eq!(set(TOKEN, Some(false)), Ok(()));
    assert_eq!(set(TOKEN, None), Ok(()));
    assert_eq!(set(TOKEN, Some(true)), Ok(()));
    assert_eq!(set("0xB0B", Some(true)), Err(WalletError::UnknownToken));
    let (hidden, _) =
        fixture.call(|v| Ok(FoundTokens::new(v.store_mut().database()).hidden("evm:1", TOKEN)));
    assert_eq!(hidden.expect("runs").expect("reads"), Some(true));
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    let entries = entries.expect("runs").expect("reads");
    let actions: Vec<&str> = entries.iter().map(|e| e.action.as_str()).collect();
    assert_eq!(actions, ["token_hide", "token_auto", "token_show"]);
    assert!(
        entries
            .iter()
            .all(|e| e.details == "network=evm:1" && e.category == "wallets")
    );
}
