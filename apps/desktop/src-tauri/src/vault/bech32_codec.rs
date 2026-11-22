//! Bech32 with the classic checksum (BIP-173) for key lines (N07, ADR 0058): a Sui private key is written as
//! `suiprivkey1…`. The `bech32` crate returns plain `Vec`s, so the vault has its own codec, like `base58`: every
//! buffer that may hold a key is wiped on drop. Addresses (public data) use the crate in `signer`.

use zeroize::Zeroizing;

const CHARSET: &[u8; 32] = b"qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATOR: [u32; 5] = [
    0x3b6a_57b2,
    0x2650_8e6d,
    0x1ea1_19fa,
    0x3d42_33dd,
    0x2a14_62b3,
];
/// BIP-173 allows at most 90 characters; a longer word is not decoded.
const LONGEST: usize = 90;

fn polymod(values: impl Iterator<Item = u8>) -> u32 {
    let mut check: u32 = 1;
    for value in values {
        let top = check >> 25;
        check = ((check & 0x01ff_ffff) << 5) ^ u32::from(value);
        for (bit, generator) in GENERATOR.iter().enumerate() {
            if (top >> bit) & 1 == 1 {
                check ^= generator;
            }
        }
    }
    check
}

fn expanded_hrp(hrp: &[u8]) -> impl Iterator<Item = u8> + '_ {
    let high = hrp.iter().map(|c| c >> 5);
    let low = hrp.iter().map(|c| c & 0x1f);
    high.chain([0]).chain(low)
}

fn checksum_holds(hrp: &[u8], data: &[u8]) -> bool {
    polymod(expanded_hrp(hrp).chain(data.iter().copied())) == 1
}

/// Five-bit groups to bytes; leftover bits must be fewer than five and all zero.
fn to_bytes(groups: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    let mut bytes = Zeroizing::new(Vec::with_capacity(groups.len() * 5 / 8));
    let (mut acc, mut bits) = (0u32, 0u32);
    for group in groups {
        acc = ((acc << 5) | u32::from(*group)) & 0xfff;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            bytes.push((acc >> bits) as u8);
        }
    }
    (bits < 5 && acc & ((1 << bits) - 1) == 0).then_some(bytes)
}

/// The text under the given human-readable part, or `None`: another prefix, mixed case, a character outside the
/// set, a wrong checksum (bech32m too), bad padding or more than 90 characters.
pub fn decode(text: &str, hrp: &str) -> Option<Zeroizing<Vec<u8>>> {
    if text.len() > LONGEST || !text.is_ascii() {
        return None;
    }
    let lower = text.bytes().any(|c| c.is_ascii_lowercase());
    if lower && text.bytes().any(|c| c.is_ascii_uppercase()) {
        return None;
    }
    let text = Zeroizing::new(text.to_ascii_lowercase());
    let (prefix, rest) = text.rsplit_once('1')?;
    if prefix != hrp || rest.len() < 6 {
        return None;
    }
    let mut groups = Zeroizing::new(Vec::with_capacity(rest.len()));
    for c in rest.bytes() {
        groups.push(CHARSET.iter().position(|s| *s == c)? as u8);
    }
    if !checksum_holds(prefix.as_bytes(), &groups) {
        return None;
    }
    to_bytes(&groups[..groups.len() - 6])
}

/// Lower-case bech32 of the bytes under the human-readable part.
pub fn encode(hrp: &str, bytes: &[u8]) -> Zeroizing<String> {
    let mut groups = Zeroizing::new(Vec::with_capacity(bytes.len() * 8 / 5 + 7));
    let (mut acc, mut bits) = (0u32, 0u32);
    for byte in bytes {
        acc = ((acc << 8) | u32::from(*byte)) & 0x1fff;
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            groups.push(((acc >> bits) & 0x1f) as u8);
        }
    }
    if bits > 0 {
        groups.push(((acc << (5 - bits)) & 0x1f) as u8);
    }
    let check = polymod(
        expanded_hrp(hrp.as_bytes())
            .chain(groups.iter().copied())
            .chain([0; 6]),
    ) ^ 1;
    let mut text = Zeroizing::new(String::with_capacity(hrp.len() + 1 + groups.len() + 6));
    text.push_str(hrp);
    text.push('1');
    for group in groups.iter() {
        text.push(char::from(CHARSET[usize::from(*group)]));
    }
    for at in 0..6 {
        text.push(char::from(
            CHARSET[((check >> (5 * (5 - at))) & 0x1f) as usize],
        ));
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_valid_strings_of_bip173_pass_their_checksum() {
        for (text, hrp) in [
            ("A12UEL5L", "a"),
            ("a12uel5l", "a"),
            ("abcdef1qpzry9x8gf2tvdw0s3jn54khce6mua7lmqqqxw", "abcdef"),
            (
                "split1checkupstagehandshakeupstreamerranterredcaperred2y9e3w",
                "split",
            ),
            ("?1ezyfcl", "?"),
        ] {
            assert!(decode(text, hrp).is_some(), "{text}");
        }
    }

    #[test]
    fn mixed_case_a_wrong_checksum_bech32m_and_another_prefix_are_refused() {
        for (text, hrp) in [
            ("A12uEL5L", "a"),
            ("a12uel5m", "a"),
            // The BIP-350 (bech32m) example "a1lqfn3a": a valid bech32m string is not classic bech32.
            ("a1lqfn3a", "a"),
            ("a12uel5l", "b"),
            ("a1uel5l", "a"),
            ("abcdef1qpzry9x8gf2tvdw0s3jn54khce6mua7lmqqqxb", "abcdef"),
        ] {
            assert!(decode(text, hrp).is_none(), "{text}");
        }
    }

    #[test]
    fn bytes_round_trip_and_the_encoding_is_the_known_one() {
        let bytes: Vec<u8> = (0u8..=32).collect();
        let text = encode("suiprivkey", &bytes);
        assert_eq!(decode(&text, "suiprivkey").as_deref(), Some(&bytes));
        assert_eq!(encode("a", &[]).as_str(), "a12uel5l");
    }
}
