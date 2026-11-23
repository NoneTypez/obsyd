//! Bitcoin deposit addresses of an exchange (E05, ADR 0063). A wallet of the core is P2WPKH only (Q67), but an
//! exchange gives any mainnet form: P2PKH (`1…`) and P2SH (`3…`) in base58check, segwit v0 (`bc1q…`) and Taproot
//! or a later version (`bc1p…`). base58 and SHA-256 stay in the vault (public data, `vault::digest`).

use bech32::hrp::BC;
use bech32::segwit;

use crate::vault::base58;
use crate::vault::digest::sha256d;

/// Version bytes of mainnet P2PKH and P2SH.
const BASE58_VERSIONS: [u8; 2] = [0x00, 0x05];

/// The address in its stored form (segwit in lower case), or `None` when it is no mainnet address.
pub fn deposit_form(text: &str) -> Option<String> {
    let text = text.trim();
    if let Ok((hrp, version, program)) = segwit::decode(text) {
        if hrp != BC {
            return None;
        }
        let mut lower = String::new();
        segwit::encode_lower_to_fmt_unchecked(&mut lower, BC, version, &program).ok()?;
        return Some(lower);
    }
    let bytes = base58::decode(text)?;
    let (payload, checksum) = bytes.split_at_checked(21)?;
    let valid = checksum.len() == 4
        && BASE58_VERSIONS.contains(&payload[0])
        && sha256d(payload)[..4] == *checksum;
    valid.then(|| text.to_owned())
}
