//! The form of an exchange deposit address per network (E05, ADR 0063): the wallet parsers of N01–N07, and for
//! Bitcoin every mainnet form an exchange gives (P2PKH, P2SH, segwit v0 and Taproot). Vectors: EIP-55, the Bitcoin
//! wiki, BIP-173, BIP-350 and the `vectors.json` of each network.

use super::deposit::{DepositRefusal, deposit_address};

fn ok(network: &str, text: &str) -> String {
    deposit_address(network, text).unwrap_or_else(|refusal| panic!("{network} {text}: {refusal:?}"))
}

#[test]
fn an_evm_address_of_any_evm_network_is_kept_in_eip55() {
    assert_eq!(
        ok("evm:42161", " 0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed "),
        "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"
    );
    assert_eq!(
        ok("evm:1", "0x52908400098527886E0F7030069857D2E4169EE7"),
        "0x52908400098527886E0F7030069857D2E4169EE7"
    );
    assert_eq!(
        deposit_address("evm:1", "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD"),
        Err(DepositRefusal::Format)
    );
    assert_eq!(
        deposit_address("evm:1", "0x5aaeb6053f3e94c9b9a09f33669435e7ef1bea"),
        Err(DepositRefusal::Format)
    );
}

#[test]
fn bitcoin_takes_every_mainnet_form_an_exchange_gives() {
    assert_eq!(
        ok("bitcoin", "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2"),
        "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2"
    );
    assert_eq!(
        ok("bitcoin", "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"),
        "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"
    );
    assert_eq!(
        ok("bitcoin", "BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4"),
        "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"
    );
    let taproot = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0";
    assert_eq!(ok("bitcoin", taproot), taproot);
}

#[test]
fn bitcoin_refuses_a_broken_checksum_another_version_byte_and_the_test_network() {
    for text in [
        "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN3",
        "mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn",
        "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx",
        "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5",
        "",
    ] {
        assert_eq!(
            deposit_address("bitcoin", text),
            Err(DepositRefusal::Format),
            "{text}"
        );
    }
}

#[test]
fn the_other_networks_use_their_wallet_parsers() {
    assert_eq!(
        ok("solana", "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z"),
        "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z"
    );
    assert_eq!(
        ok("cosmos", "COSMOS19RL4CM2HMR8AFY4KLDPXZ3FKA4JGUQ0AUQDAL4"),
        "cosmos19rl4cm2hmr8afy4kldpxz3fka4jguq0auqdal4"
    );
    assert_eq!(
        ok("ton", "UQCUp64SJJ505dIdcgHDG1oD8JKMLXpQzu5W6lLFdQGtA8kY"),
        "UQCUp64SJJ505dIdcgHDG1oD8JKMLXpQzu5W6lLFdQGtA8kY"
    );
    assert_eq!(
        ok(
            "sui",
            "0x304AF458E90E97C841685B8CBBC59B909F3E2CF150DF590ADA4C81452C29737D"
        ),
        "0x304af458e90e97c841685b8cbbc59b909f3e2cf150df590ada4c81452c29737d"
    );
    assert_eq!(
        deposit_address("solana", "0x304af458"),
        Err(DepositRefusal::Format)
    );
    assert_eq!(
        deposit_address("ton", "cosmos19rl4cm2hmr8afy4kldpxz3fka4jguq0auqdal4"),
        Err(DepositRefusal::Format)
    );
}

#[test]
fn an_unknown_network_is_refused_as_such() {
    for network in ["", "evm", "evm:", "evm:x", "ethereum", "tron"] {
        assert_eq!(
            deposit_address(network, "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"),
            Err(DepositRefusal::Network),
            "{network}"
        );
    }
}
