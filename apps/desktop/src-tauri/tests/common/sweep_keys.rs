//! Z03: the private keys of the sweep as secrets of the searcher. Every wallet's key is shown once through «Show key»
//! (the answer the window gets) and read back into its secret bytes, so the searcher knows each key by its bytes in
//! every form and by the text «Show key» gives. The import lines are the public vectors of the W04 test.

use bech32::primitives::decode::CheckedHrpstring;
use obsyd_core::vault::base58;
use serde_json::Value;

use super::leak::Secret;

fn vectors(network: &str) -> Value {
    let text = match network {
        "evm" => include_str!("../../src/signer/evm/vectors.json"),
        "solana" => include_str!("../../src/signer/solana/vectors.json"),
        "sui" => include_str!("../../src/signer/sui/vectors.json"),
        "cosmos" => include_str!("../../src/signer/cosmos/vectors.json"),
        "bitcoin" => include_str!("../../src/signer/bitcoin/vectors.json"),
        "ton" => include_str!("../../src/signer/ton/vectors.json"),
        _ => panic!("no vectors for {network}"),
    };
    serde_json::from_str(text).expect("vectors parse")
}

fn vector(network: &str, list: &str, index: usize, name: &str) -> String {
    vectors(network)[list][index][name]
        .as_str()
        .expect(name)
        .to_owned()
}

/// A key of each of the six networks (the W04 file of criterion 1).
pub fn import_lines() -> Vec<String> {
    vec![
        format!("0x{}", vector("evm", "keyaddr", 0, "key")),
        // Not the Bitcoin wiki's key 1 of the W04 test: 31 zero bytes are in every padded field of a transaction.
        vector("bitcoin", "bip84", 0, "wif"),
        vector("solana", "rfc8032", 0, "keypair"),
        format!("cosmos:{}", vector("cosmos", "accounts", 0, "key")),
        vector("ton", "rfc8032", 0, "secretKey"),
        vector("sui", "rfc8032", 0, "suiprivkey"),
    ]
}

/// A key-shaped line the import refuses: one hex digit short of an EVM key. The report names its number only.
pub fn refused_line() -> String {
    let key = vector("evm", "keyaddr", 1, "key");
    format!("0x{}", &key[..63])
}

fn from_hex(text: &str) -> Vec<u8> {
    let text = text.trim_start_matches("0x");
    (0..text.len() / 2 * 2)
        .step_by(2)
        .map(|at| u8::from_str_radix(&text[at..at + 2], 16).expect("hex"))
        .collect()
}

/// The 32 secret bytes of a key as «Show key» of `chain` writes it.
fn secret_bytes(chain: &str, shown: &str) -> Vec<u8> {
    match chain {
        "evm" | "cosmos" => from_hex(shown),
        "ton" => from_hex(&shown[..64]),
        "bitcoin" => base58::decode(shown).expect("a WIF")[1..33].to_vec(),
        "solana" => base58::decode(shown).expect("a keypair")[..32].to_vec(),
        "sui" => {
            let parsed = CheckedHrpstring::new::<bech32::Bech32>(shown).expect("suiprivkey");
            parsed.byte_iter().skip(1).collect()
        }
        other => panic!("no key form for {other}"),
    }
}

/// The key of a wallet of `chain` as a secret, from what «Show key» gave.
pub fn key_secret(chain: &str, shown: &str) -> Secret {
    let bytes = secret_bytes(chain, shown);
    assert_eq!(bytes.len(), 32, "{chain}: a 32-byte secret");
    // A TON key is shown as secret ‖ public: the public half is not a secret.
    let written = if chain == "ton" { &shown[..64] } else { shown };
    Secret::bytes(&format!("the {chain} key"), &bytes, &[written])
}
