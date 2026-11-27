//! Message signatures in a plugin's run (PL07): `ctx.sign.evmMessage` — an EIP-191 text signed with the key of the
//! target in flight. The target names the wallet, never the request. A signature is one action of the run and costs
//! nothing; a pause, a stop, the deadline and the limit of actions refuse it as they refuse a transaction.

use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::{RunBook, RunError};
use crate::db::Database;
use crate::limits::{self, Usd};
use crate::signer::evm::message::{Message, signature_hex};

impl RunBook {
    /// Signs `message` for the target `item` of `run`, or refuses. Returns the signature (`0x`, r, s, v).
    pub fn sign_message(
        &self,
        database: &Database,
        (run, item): (&str, &str),
        message: &Message,
        now_ms: u64,
    ) -> Result<String, RunError> {
        let shared = self.active(run)?;
        let mut active = guard(&shared);
        if self.is_paused(run) {
            self.record_refusal(database, run, "paused", now_ms);
            return Err(RunError::Paused);
        }
        let target = self.item_in_flight(run, item)?;
        let wallet = target.wallet_id.ok_or(RunError::WalletNotInRun)?;
        let secret = *active
            .wallets
            .get(&wallet)
            .ok_or(RunError::WalletNotInRun)?;
        let free = Usd::zero();
        if let Err(hit) = limits::check(&active.limits, &active.tally, &free, now_ms) {
            self.stop(database, run, &active, hit, now_ms);
            return Err(RunError::Stopped(hit));
        }
        let signature = active
            .keys
            .sign_prehash(secret, &message.hash())
            .map_err(|_| RunError::SigningFailed)?;
        active.tally.record(&free);
        self.record_tally(database, run, &active.tally);
        self.message_line(database, (run, &wallet), &free, now_ms);
        if let Some(hit) = active.limits.exhausted(&active.tally) {
            self.stop(database, run, &active, hit, now_ms);
        }
        Ok(signature_hex(&signature))
    }

    /// The line of a message signature: the kind and the cost, never the text or the signature.
    fn message_line(&self, database: &Database, (run, wallet): (&str, &str), cost: &Usd, now: u64) {
        let item = self.count_action(database, run, wallet);
        let mut line = Line::new(Level::Info, &Word::of("sign"), Key::Signed)
            .with("kind", Var::word(&Word::of("message")))
            .with("cost", Var::usd(cost));
        if let Some(item) = item {
            line = line.about(&item);
        }
        self.log(database, run, &line, now);
    }
}
