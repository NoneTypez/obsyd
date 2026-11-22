//! Sui addresses against the RFC 8032 vectors written by @mysten/sui (N07, ADR 0058).

use serde_json::Value;

use super::*;
use crate::vault::SuiKey;

fn vectors() -> Vec<Value> {
    let file: Value = serde_json::from_str(include_str!("vectors.json")).expect("vectors parse");
    file["rfc8032"].as_array().expect("list").clone()
}

fn text(vector: &Value, name: &str) -> String {
    vector[name].as_str().expect(name).to_owned()
}

#[test]
fn the_address_of_each_rfc8032_key_is_the_one_of_the_sui_library() {
    let list = vectors();
    assert_eq!(list.len(), 4);
    for vector in list {
        let key = SuiKey::parse(&text(&vector, "suiprivkey")).expect("valid");
        let address = SuiAddress::from_public_key(&key.public_key());
        assert_eq!(address.to_string(), text(&vector, "address"));
    }
}

#[test]
fn an_address_reads_back_in_lower_case_from_either_case() {
    for vector in vectors() {
        let written = text(&vector, "address");
        let upper = format!("0x{}", written[2..].to_uppercase());
        for form in [written.as_str(), upper.as_str(), &format!(" {written}\n")] {
            let address = SuiAddress::parse(form).expect("an address");
            assert_eq!(address.to_string(), written, "{form}");
        }
    }
}

#[test]
fn other_text_is_refused() {
    let first = text(&vectors()[0], "address");
    let digits = &first[2..];
    let longer = format!("{first}0");
    let not_hex = format!("0x{}g", &digits[..63]);
    for form in [
        "",
        "0x",
        "0x2",
        digits,
        &first[..65],
        &longer,
        &not_hex,
        &format!("0X{digits}"),
    ] {
        assert_eq!(
            SuiAddress::parse(form),
            Err(AddressRefusal::Format),
            "{form}"
        );
    }
}
