//! Found tokens (N09, ADR 0098): `token_meta` caches what a token is — symbol and decimals as the chain reported
//! them, once and for good, plus the person's choice to show or hide it — and `wallet_tokens` lists the tokens found
//! on each wallet outside the short list, at most `MAX_FOUND_PER_WALLET` a network, so an airdrop of a thousand
//! junk tokens cannot make every refresh heavier.

use std::collections::HashMap;

use rusqlite::OptionalExtension;

use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// The most found tokens a wallet keeps in one network; past it new ones are counted, not kept.
pub const MAX_FOUND_PER_WALLET: usize = 50;

/// What a token is: its symbol (when the chain told it) and its decimals.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenMeta {
    pub chain_key: String,
    pub token: String,
    pub symbol: Option<String>,
    pub decimals: u32,
    /// `Some("token2022")` for a Solana mint of the Token-2022 program; `None` elsewhere.
    pub program: Option<String>,
}

/// A token found on a wallet in a network.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct FoundToken {
    pub wallet_id: String,
    pub chain_key: String,
    pub token: String,
}

/// What `track` did: tokens newly kept, tokens left out over the limit.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct TrackReport {
    pub added: usize,
    pub capped: usize,
}

#[derive(Debug, Clone)]
pub struct FoundTokens(Database);

/// The balance row `b` is not shown (N09 criterion 3): a found token the person hid, or one the person left to the
/// rule that has no value and that the wallet never sent away nor received in a transaction it sent (a swap).
/// Listed tokens and native coins have no `token_meta` row and are always shown.
pub(crate) const HIDDEN_ROW: &str = "EXISTS (SELECT 1 FROM token_meta m \
    WHERE m.chain_key = b.chain_key AND m.token = b.asset AND (m.hidden = 1 OR (m.hidden IS NULL \
    AND b.usd_raw IS NULL AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.wallet_id = b.wallet_id \
    AND t.chain_key = b.chain_key AND t.asset = b.asset AND (t.direction <> 'in' OR EXISTS (SELECT 1 \
    FROM transactions o WHERE o.wallet_id = t.wallet_id AND o.chain_key = t.chain_key AND o.hash = t.hash \
    AND o.direction = 'out'))))))";

// A known token keeps its decimals for good; only a symbol it did not have yet is filled in.
const PUT_META: &str = "INSERT INTO token_meta (id, chain_key, token, symbol, decimals, found_at, program) \
    VALUES (?6, ?1, ?2, ?3, ?4, ?5, ?7) ON CONFLICT (chain_key, token) DO UPDATE SET \
    symbol = coalesce(token_meta.symbol, excluded.symbol) WHERE token_meta.symbol IS NULL";

const CANDIDATES: &str = "SELECT t.wallet_id, t.chain_key, t.asset, max(t.amount_decimals) \
    FROM transactions t WHERE t.chain_key = ?1 AND t.direction = 'in' AND NOT EXISTS (SELECT 1 \
    FROM wallet_tokens f WHERE f.wallet_id = t.wallet_id AND f.chain_key = t.chain_key AND f.token = t.asset) \
    GROUP BY t.wallet_id, t.chain_key, t.asset ORDER BY t.wallet_id, t.asset";

/// An asset that came in to a wallet, with the decimals its history was written with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenCandidate {
    pub found: FoundToken,
    pub decimals: u32,
}

impl FoundTokens {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Stores what each token is, in one transaction; returns how many rows were new or gained a symbol.
    pub fn put_meta(&self, metas: &[TokenMeta], found_at: &str) -> Result<usize, DbError> {
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let mut written = 0;
            for meta in metas {
                written += batch.execute(
                    PUT_META,
                    (
                        &meta.chain_key,
                        &meta.token,
                        &meta.symbol,
                        meta.decimals,
                        found_at,
                        new_id(),
                        &meta.program,
                    ),
                )?;
            }
            batch.commit()?;
            Ok(written)
        })
    }

    /// Gives a token without a symbol the one another source knows (N09: DefiLlama); a symbol stays as it is.
    pub fn fill_symbol(&self, chain_key: &str, token: &str, symbol: &str) -> Result<bool, DbError> {
        self.0.with(|conn| {
            let changed = conn.execute(
                "UPDATE token_meta SET symbol = ?3 \
                 WHERE chain_key = ?1 AND token = ?2 AND symbol IS NULL",
                [chain_key, token, symbol],
            )?;
            Ok(changed > 0)
        })
    }

    /// Every known token of a network, by its name.
    pub fn meta(&self, chain_key: &str) -> Result<HashMap<String, TokenMeta>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT token, symbol, decimals, program FROM token_meta WHERE chain_key = ?1",
            )?;
            let rows = query.query_map([chain_key], |row| {
                Ok(TokenMeta {
                    chain_key: chain_key.to_owned(),
                    token: row.get(0)?,
                    symbol: row.get(1)?,
                    decimals: row.get(2)?,
                    program: row.get(3)?,
                })
            })?;
            let mut known = HashMap::new();
            for meta in rows {
                let meta = meta?;
                known.insert(meta.token.clone(), meta);
            }
            Ok(known)
        })
    }

    /// Keeps the found tokens of wallets, in one transaction, up to the limit of each wallet in each network.
    pub fn track(&self, found: &[FoundToken], found_at: &str) -> Result<TrackReport, DbError> {
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let mut report = TrackReport::default();
            for token in found {
                if kept(&batch, token)? {
                    continue;
                }
                if held_count(&batch, token)? >= MAX_FOUND_PER_WALLET {
                    report.capped += 1;
                    continue;
                }
                batch.execute(
                    "INSERT INTO wallet_tokens (id, wallet_id, chain_key, token, found_at) \
                     VALUES (?5, ?1, ?2, ?3, ?4)",
                    (
                        &token.wallet_id,
                        &token.chain_key,
                        &token.token,
                        found_at,
                        new_id(),
                    ),
                )?;
                report.added += 1;
            }
            batch.commit()?;
            Ok(report)
        })
    }

    /// Every token found on a wallet of the network, by wallet and token.
    pub fn tracked(&self, chain_key: &str) -> Result<Vec<FoundToken>, DbError> {
        self.found_rows(
            "SELECT wallet_id, chain_key, token FROM wallet_tokens WHERE chain_key = ?1 \
             ORDER BY wallet_id, token",
            chain_key,
        )
    }

    /// The assets that came in to a wallet in its history and are not kept yet (EVM discovery, N09); the caller
    /// leaves out the listed ones and the native coin.
    pub fn candidates(&self, chain_key: &str) -> Result<Vec<TokenCandidate>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(CANDIDATES)?;
            let rows = query.query_map([chain_key], |row| {
                Ok(TokenCandidate {
                    found: FoundToken {
                        wallet_id: row.get(0)?,
                        chain_key: row.get(1)?,
                        token: row.get(2)?,
                    },
                    decimals: row.get(3)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// The person's choice for a token: `Some(true)` hidden, `Some(false)` shown, `None` by the spam rule.
    /// Returns whether the token is known.
    pub fn set_hidden(
        &self,
        chain_key: &str,
        token: &str,
        hidden: Option<bool>,
    ) -> Result<bool, DbError> {
        self.0.with(|conn| {
            let changed = conn.execute(
                "UPDATE token_meta SET hidden = ?3 WHERE chain_key = ?1 AND token = ?2",
                (chain_key, token, hidden),
            )?;
            Ok(changed == 1)
        })
    }

    /// The person's choices in a network (W11): token → hidden; a token left to the spam rule is not listed.
    pub fn choices(&self, chain_key: &str) -> Result<HashMap<String, bool>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT token, hidden FROM token_meta WHERE chain_key = ?1 AND hidden IS NOT NULL",
            )?;
            let rows = query.query_map([chain_key], |row| Ok((row.get(0)?, row.get(1)?)))?;
            Ok(rows.collect::<Result<HashMap<_, _>, _>>()?)
        })
    }

    /// Whether the wallet keeps the token, and how many found tokens it keeps in the token's network (W11).
    pub fn kept_by(&self, token: &FoundToken) -> Result<(bool, usize), DbError> {
        self.0
            .with(|conn| Ok((kept(conn, token)?, held_count(conn, token)?)))
    }

    /// The person's choice for a token, if any.
    pub fn hidden(&self, chain_key: &str, token: &str) -> Result<Option<bool>, DbError> {
        self.0.with(|conn| {
            let row: Option<Option<bool>> = conn
                .query_row(
                    "SELECT hidden FROM token_meta WHERE chain_key = ?1 AND token = ?2",
                    (chain_key, token),
                    |row| row.get(0),
                )
                .optional()?;
            Ok(row.flatten())
        })
    }

    fn found_rows(&self, sql: &str, chain_key: &str) -> Result<Vec<FoundToken>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(sql)?;
            let rows = query.query_map([chain_key], |row| {
                Ok(FoundToken {
                    wallet_id: row.get(0)?,
                    chain_key: row.get(1)?,
                    token: row.get(2)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }
}

fn kept(conn: &rusqlite::Connection, token: &FoundToken) -> Result<bool, DbError> {
    Ok(conn
        .query_row(
            "SELECT 1 FROM wallet_tokens WHERE wallet_id = ?1 AND chain_key = ?2 AND token = ?3",
            (&token.wallet_id, &token.chain_key, &token.token),
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

fn held_count(conn: &rusqlite::Connection, token: &FoundToken) -> Result<usize, DbError> {
    let count: i64 = conn.query_row(
        "SELECT count(*) FROM wallet_tokens WHERE wallet_id = ?1 AND chain_key = ?2",
        (&token.wallet_id, &token.chain_key),
        |row| row.get(0),
    )?;
    Ok(usize::try_from(count).unwrap_or(usize::MAX))
}
