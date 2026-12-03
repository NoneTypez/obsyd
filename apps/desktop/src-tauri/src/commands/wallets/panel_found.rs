//! The found tokens of a wallet panel: their names on screen (N09), the mark that lets the person hide one and the
//! list of the hidden ones (W11, ADR 0103). A found token is one `token_meta` describes; the native coin and the
//! listed tokens are not, so they carry no mark.

use std::collections::HashMap;

use serde::Serialize;
use specta::Type;

use super::WalletError;
use super::flow::from_db;
use super::panel::{TokenAmount, network_name};
use crate::commands::net::Source;
use crate::commands::tokens::display_name;
use crate::db::{Database, FoundTokens, HeldAsset};

/// A shown found token: its name for `set_token_hidden` and whether the person chose to show it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundMark {
    pub token: String,
    pub shown_by_you: bool,
}

/// A hidden found token of the wallet: by the spam rule, or by the person (`byYou`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HiddenToken {
    pub network: String,
    pub network_name: String,
    pub token: String,
    /// The name on screen.
    pub asset: String,
    pub amount: TokenAmount,
    pub by_you: bool,
}

type Key = (String, String);

/// The found tokens of the networks a panel shows.
pub(super) struct Found {
    names: HashMap<Key, String>,
    choices: HashMap<Key, bool>,
}

impl Found {
    pub(super) fn read<'a>(
        database: &Database,
        keys: impl Iterator<Item = &'a str>,
    ) -> Result<Self, WalletError> {
        let mut keys: Vec<&str> = keys.collect();
        keys.sort_unstable();
        keys.dedup();
        let store = FoundTokens::new(database.clone());
        let mut found = Self {
            names: HashMap::new(),
            choices: HashMap::new(),
        };
        for key in keys {
            for (token, meta) in store.meta(key).map_err(from_db)? {
                let name = display_name(&token, meta.symbol.as_deref());
                found.names.insert((key.to_owned(), token), name);
            }
            for (token, hidden) in store.choices(key).map_err(from_db)? {
                found.choices.insert((key.to_owned(), token), hidden);
            }
        }
        Ok(found)
    }

    /// The name on screen of an asset: a found token's own, else the asset as stored.
    pub(super) fn name(&self, key: &str, asset: &str) -> String {
        self.names
            .get(&(key.to_owned(), asset.to_owned()))
            .cloned()
            .unwrap_or_else(|| asset.to_owned())
    }

    pub(super) fn mark(&self, key: &str, asset: &str) -> Option<FoundMark> {
        let at = (key.to_owned(), asset.to_owned());
        self.names.contains_key(&at).then(|| FoundMark {
            token: asset.to_owned(),
            shown_by_you: self.choices.get(&at) == Some(&false),
        })
    }

    /// The hidden found tokens the wallet holds some of.
    pub(super) fn hidden(&self, sources: &[Source], held: Vec<HeldAsset>) -> Vec<HiddenToken> {
        held.into_iter()
            .filter(|h| h.amount_raw.bytes().any(|digit| digit != b'0'))
            .map(|h| {
                let by_you =
                    self.choices.get(&(h.chain_key.clone(), h.asset.clone())) == Some(&true);
                HiddenToken {
                    network_name: network_name(sources, &h.chain_key),
                    asset: self.name(&h.chain_key, &h.asset),
                    network: h.chain_key,
                    token: h.asset,
                    amount: TokenAmount {
                        raw: h.amount_raw,
                        decimals: h.decimals,
                    },
                    by_you,
                }
            })
            .collect()
    }
}
