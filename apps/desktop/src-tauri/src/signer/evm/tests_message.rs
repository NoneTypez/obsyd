//! EIP-191 messages (PL07) against vectors of unmodified viem (`message_vectors.json`,
//! `node packages/sidecar/test/make-evm-message-vectors.ts`): the hash the key signs, the rules of the text, the
//! form of the signature. The text is always signed with the prefix: no raw hash and no EIP-712 digest.

use serde::Deserialize;

use super::message::{MAX_MESSAGE_BYTES, Message, MessageRefusal, signature_hex};
use super::tests_tx::hex;
use crate::vault::EvmSignature;

#[derive(Deserialize)]
pub(crate) struct MessageVector {
    pub name: String,
    pub key: String,
    pub text: String,
    pub bytes: usize,
    pub hash: String,
    pub signature: String,
}

#[derive(Deserialize)]
struct File {
    vectors: Vec<MessageVector>,
}

pub(crate) fn message_vectors() -> Vec<MessageVector> {
    let file: File =
        serde_json::from_str(include_str!("message_vectors.json")).expect("the vectors parse");
    file.vectors
}

#[test]
fn every_vector_gives_the_hash_of_viem() {
    for vector in message_vectors() {
        let message = Message::parse(&vector.text).expect("a message");
        assert_eq!(vector.text.len(), vector.bytes, "{}", vector.name);
        assert_eq!(hex(&message.hash()), vector.hash, "{}", vector.name);
    }
}

#[test]
fn the_longest_message_is_2048_bytes() {
    let longest = "a".repeat(MAX_MESSAGE_BYTES);
    assert!(Message::parse(&longest).is_ok());
    let longer = format!("{longest}a");
    assert_eq!(Message::parse(&longer).err(), Some(MessageRefusal::TooLong));
    // Bytes count, not characters: 1025 two-byte letters are 2050 bytes.
    assert_eq!(
        Message::parse(&"ж".repeat(1025)).err(),
        Some(MessageRefusal::TooLong)
    );
}

#[test]
fn an_empty_message_is_refused() {
    assert_eq!(Message::parse("").err(), Some(MessageRefusal::Empty));
}

#[test]
fn control_characters_other_than_tab_and_line_breaks_are_refused() {
    assert!(Message::parse("line one\r\nline two\tend").is_ok());
    for text in ["a\u{0}b", "\u{1b}[0m", "a\u{7f}", "a\u{85}b", "\u{9f}"] {
        assert_eq!(
            Message::parse(text).err(),
            Some(MessageRefusal::Control),
            "{text:?}"
        );
    }
}

#[test]
fn a_digest_passed_as_text_is_hashed_with_the_prefix() {
    // An EIP-712 digest (`\x19\x01` ‖ domain ‖ struct) given as text: the core hashes the prefixed text, so the
    // signature can never be one over the digest itself.
    let digest = [0x5a_u8; 32];
    let as_text = hex(&digest);
    let message = Message::parse(&as_text).expect("printable text");
    assert_ne!(message.hash(), digest);
    let typed = "\u{19}\u{1}domain-and-struct";
    assert_eq!(Message::parse(typed).err(), Some(MessageRefusal::Control));
}

#[test]
fn the_signature_is_r_s_and_v_of_27_or_28() {
    let signature = EvmSignature {
        r: [1; 32],
        s: [2; 32],
        y_parity: 1,
    };
    let text = signature_hex(&signature);
    assert_eq!(text.len(), 2 + 130);
    assert!(text.starts_with(&format!("0x{}", "01".repeat(32))));
    assert!(text.ends_with("1c"));
    let even = EvmSignature {
        y_parity: 0,
        ..signature
    };
    assert!(signature_hex(&even).ends_with("1b"));
}
