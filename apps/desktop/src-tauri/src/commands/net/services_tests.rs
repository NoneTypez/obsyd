//! Where the API key of a service goes in the address of its source (S02).

use super::services::*;

#[test]
fn a_known_service_is_named_by_its_host() {
    let name = |url: &str| service_of(url).map(|service| service.name);
    assert_eq!(
        name("https://eth-mainnet.g.alchemy.com/v2"),
        Some("Alchemy")
    );
    assert_eq!(name("https://mainnet.helius-rpc.com/"), Some("Helius"));
    assert_eq!(name("https://toncenter.com/api/v3"), Some("toncenter"));
    assert_eq!(
        name("https://user:pw@mainnet.infura.io:443/v3"),
        Some("Infura")
    );
    assert_eq!(name("https://notalchemy.com/v2"), None);
    assert_eq!(name("https://rpc.example.org"), None);
}

#[test]
fn the_key_goes_where_the_service_takes_it() {
    let keyed = |url: &str| with_key(url, "k3y-ABC_1.2~x").expect("placed");
    assert_eq!(
        keyed("https://eth-mainnet.g.alchemy.com/v2"),
        "https://eth-mainnet.g.alchemy.com/v2/k3y-ABC_1.2~x"
    );
    assert_eq!(
        keyed("https://eth-mainnet.g.alchemy.com/v2/"),
        "https://eth-mainnet.g.alchemy.com/v2/k3y-ABC_1.2~x"
    );
    assert_eq!(
        keyed("https://mainnet.helius-rpc.com/"),
        "https://mainnet.helius-rpc.com/?api-key=k3y-ABC_1.2~x"
    );
    assert_eq!(
        keyed("https://mainnet.helius-rpc.com/?cluster=main"),
        "https://mainnet.helius-rpc.com/?cluster=main&api-key=k3y-ABC_1.2~x"
    );
    assert_eq!(
        keyed("https://toncenter.com/api/v3"),
        "https://toncenter.com/api/v3?api_key=k3y-ABC_1.2~x"
    );
    assert_eq!(
        keyed("https://rpc.example.org/{key}/x"),
        "https://rpc.example.org/k3y-ABC_1.2~x/x"
    );
}

#[test]
fn a_key_without_a_place_or_with_unsafe_characters_is_refused() {
    assert_eq!(
        with_key("https://rpc.example.org/", "abc"),
        Err(KeyRefusal::NoPlace)
    );
    for key in ["", "a b", "a/b", "a?b", "a&b", "a#b", "ключ"] {
        assert_eq!(
            with_key("https://eth-mainnet.g.alchemy.com/v2", key),
            Err(KeyRefusal::Invalid),
            "{key:?}"
        );
    }
    assert_eq!(
        with_key("https://eth-mainnet.g.alchemy.com/v2", &"a".repeat(257)),
        Err(KeyRefusal::Invalid)
    );
}

#[test]
fn an_address_must_be_http_or_https_without_spaces() {
    assert!(valid_url("https://rpc.example.org"));
    assert!(valid_url("http://127.0.0.1:8545"));
    assert!(!valid_url("ftp://rpc.example.org"));
    assert!(!valid_url("https://"));
    assert!(!valid_url("https://rpc example.org"));
    assert!(!valid_url(&format!("https://{}", "a".repeat(600))));
}

#[test]
fn a_placeholder_needs_a_key() {
    assert!(!valid_url("https://rpc.example.org/{key}"));
    assert!(placeholder_in("https://rpc.example.org/{key}"));
}

#[test]
fn the_authority_is_what_the_gate_counts() {
    assert_eq!(
        authority_of("http://127.0.0.1:8545/v2/k").as_deref(),
        Some("127.0.0.1:8545")
    );
    assert_eq!(
        authority_of("https://User:pw@Toncenter.com:443/api").as_deref(),
        Some("toncenter.com")
    );
    assert_eq!(
        authority_of("http://rpc.example.org:80").as_deref(),
        Some("rpc.example.org")
    );
    assert_eq!(authority_of("https://").as_deref(), None);
}
