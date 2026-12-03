//! Every token of a wallet (N09, ADR 0098): what a network answers outside the short list of `tokens.json` is kept
//! per wallet (at most `MAX_FOUND_PER_WALLET` a network), described once (symbol and decimals, cached for good) and
//! read with the balances; a token nobody bought is spam and hidden (`db::found_tokens`).

mod node;
mod round;
mod settle;

pub use node::{FoundNode, Others};
pub use round::{Context, context, discovered, discovery_due, found};
pub use settle::{ChainMeta, Settled};

/// New tokens a network is asked about in one refresh; the rest wait for the next one.
pub const META_PER_ROUND: usize = 50;
/// The longest symbol kept; a longer one (an airdrop's advertisement) is not a symbol.
const MAX_SYMBOL_CHARS: usize = 32;

/// A symbol the chain gave, trimmed, when it is short printable text; otherwise none.
pub fn clean_symbol(symbol: Option<&str>) -> Option<String> {
    let symbol = symbol?.trim();
    let printable = symbol.chars().all(|c| !c.is_control());
    let fits = (1..=MAX_SYMBOL_CHARS).contains(&symbol.chars().count());
    (printable && fits).then(|| symbol.to_owned())
}

/// How a found token is named on screen (W02's panel): its symbol, else the last name of a Sui coin type, else the
/// shortened contract, mint or master (6…4, as the window shortens an address).
pub fn display_name(token: &str, symbol: Option<&str>) -> String {
    if let Some(symbol) = symbol {
        return symbol.to_owned();
    }
    if let Some((_, name)) = token.rsplit_once("::") {
        return name.to_owned();
    }
    let chars: Vec<char> = token.chars().collect();
    if chars.len() <= 13 {
        return token.to_owned();
    }
    let head: String = chars[..6].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}…{tail}")
}

#[cfg(test)]
mod round_tests;
#[cfg(test)]
mod settle_tests;
