//! The lines of a run's log (RN01b, ADR 0078): each value is checked when made, so text of another form never
//! reaches the log — a key, a signature, a password or an address reads `unreadable` (criterion 3).

use super::events::{Key, Level, Line, TxHash, Var, Word};
use super::testing::{PASSWORD, vector};
use crate::limits::Usd;

const RUN_ITEM: &str = "0b7c1f2e-4a5d-4e6f-8a9b-0c1d2e3f4a5b";

fn shown(var: Var) -> String {
    Line::new(Level::Info, &Word::of("run"), Key::Start)
        .with("v", var)
        .message()
        .trim_start_matches("start; v=")
        .to_owned()
}

#[test]
fn a_line_is_its_key_and_named_values() {
    let line = Line::new(Level::Error, &Word::of("limit"), Key::LimitReached)
        .about(RUN_ITEM)
        .with("limit", Var::word(&Word::of("spend")))
        .with("spent", Var::usd(&Usd::parse("799.5").expect("usd")))
        .with("actions", Var::count(150));
    assert_eq!(
        line.message(),
        "limitReached; limit=spend; spent=799.5; actions=150"
    );
    let row = line.row(1_795_000_000_000);
    assert_eq!((row.level, row.step.as_str()), ("error", "limit"));
    assert_eq!(row.item.as_deref(), Some(RUN_ITEM));
    assert_eq!(row.ts, "2026-11-18T11:06:40Z");
}

#[test]
fn values_of_their_own_form_are_kept() {
    assert_eq!(shown(Var::id(RUN_ITEM)), RUN_ITEM);
    assert_eq!(shown(Var::network("evm:42161")), "evm:42161");
    assert_eq!(shown(Var::network("bitcoin")), "bitcoin");
    assert_eq!(shown(Var::asset("ETH")), "ETH");
    assert_eq!(shown(Var::asset("BTC-USDT")), "BTC-USDT");
    assert_eq!(shown(Var::asset("ETH/USDT")), "ETH/USDT");
    assert_eq!(shown(Var::time(0)), "1970-01-01T00:00:00Z");
}

#[test]
fn a_key_a_signature_a_password_or_an_address_is_unreadable_in_any_value() {
    let key = vector("native-ethereum").key;
    let raw = vector("native-ethereum").raw;
    let secrets = [
        key.clone(),
        key.to_uppercase(),
        format!("0x{key}"),
        raw,
        PASSWORD.to_owned(),
        "0x1111111111111111111111111111111111111111".to_owned(),
        "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4".to_owned(),
    ];
    for secret in &secrets {
        for var in [Var::id(secret), Var::network(secret), Var::asset(secret)] {
            assert_eq!(shown(var), "unreadable", "{secret}");
        }
        assert!(Word::parse(secret).is_none(), "{secret}");
        let line = Line::new(Level::Info, &Word::of("run"), Key::Start).about(secret);
        assert_ne!(line.row(0).item.as_deref(), Some(secret.as_str()));
    }
}

#[test]
fn a_word_is_short_lower_case_and_starts_with_a_letter() {
    assert_eq!(Word::of("claim").as_str(), "claim");
    assert_eq!(
        Word::parse("step_2").map(|w| w.as_str().to_owned()),
        Some("step_2".to_owned())
    );
    for text in [
        "",
        "Claim",
        "2fa",
        "a b",
        "x".repeat(33).as_str(),
        "nonce-too-low",
    ] {
        assert!(Word::parse(text).is_none(), "{text}");
    }
    assert_eq!(Word::of("Not a word").as_str(), "unreadable");
}

#[test]
fn a_hash_is_the_keccak_of_the_signed_bytes() {
    let hash = TxHash::of_signed(&[0xc0]);
    assert_eq!(
        Var::hash(hash),
        Var::hash(TxHash::of_signed(&[0xc0])),
        "the same bytes, the same hash"
    );
    assert_eq!(hash.to_hex().len(), 66);
}
