//! Top-ups of a withdrawal run (E10, ADR 0068). OKX and KuCoin pay a withdrawal only from the funding account,
//! while the coin may sit on the trading account (orders, the balances of E04). A permitted withdrawal of these
//! exchanges may therefore carry one transfer of its coin from the trading account to the funding account of the
//! same account: at most the amount and the fee of the withdrawal, with an id the core gave, and only while the
//! withdrawal itself is not signed yet. The transfer the core reads from the signed request
//! (`signer/exchange/transfer.rs`) is admitted only then and only once. It is not an action of the run and costs
//! nothing: the coin stays on the account, so the limits the person confirmed stay as they were.

use super::RunBook;
use super::book::guard;
use super::events::{Key, Level, Line, Var, Word};
use super::withdrawals::PermittedWithdrawal;
use crate::db::decimal::compare_decimals;
use crate::db::Database;
use crate::limits::LimitHit;
use crate::signer::exchange::{Decimal, ExchangeId, SignError, TransferSpec, has_transfers};

/// The transfer a withdrawal may need first: up to `cap` of its coin, under the core's id.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TopUp {
    cap: Decimal,
    client_id: String,
    signed: bool,
}

impl PermittedWithdrawal {
    /// The same withdrawal allowed to top up its funding account by up to `cap` (its amount and its fee) under
    /// `client_id`: none on an exchange that pays from the trading account, for a cap below the amount or an id
    /// that is not letters and digits.
    #[must_use]
    pub fn with_top_up(self, cap: Decimal, client_id: String) -> Option<Self> {
        let covers = compare_decimals(cap.raw(), self.payout.amount.raw()).is_ge();
        let id_ok = (1..=32).contains(&client_id.len())
            && client_id.bytes().all(|b| b.is_ascii_alphanumeric());
        if !(has_transfers(self.payout.exchange) && covers && id_ok) {
            return None;
        }
        let mut topped = self;
        topped.top_up = Some(TopUp {
            cap,
            client_id,
            signed: false,
        });
        Some(topped)
    }

    /// Whether `transfer` of `account` on `exchange` is this withdrawal's top-up, still to be signed.
    fn tops_up(&self, account: &str, exchange: ExchangeId, transfer: &TransferSpec) -> bool {
        let p = &self.payout;
        self.top_up.as_ref().is_some_and(|top_up| {
            !top_up.signed
                && p.account == account
                && p.exchange == exchange
                && p.coin == transfer.coin
                && top_up.client_id == transfer.client_id
                && compare_decimals(transfer.amount.raw(), top_up.cap.raw()).is_le()
        })
    }
}

impl RunBook {
    /// Lets `transfer` of `account` through when it is the top-up of a withdrawal of the run that is not signed
    /// yet, within its cap and under its id; marks it signed. Not counted against the run's limits.
    pub fn admit_transfer(
        &self,
        database: &Database,
        id: &str,
        account: &str,
        exchange: ExchangeId,
        transfer: &TransferSpec,
        now_ms: u64,
    ) -> Result<(), SignError> {
        let run = self.order_run(id)?;
        let mut run = guard(&run);
        if !run
            .withdrawals
            .iter()
            .any(|(w, _)| w.payout.account == account)
        {
            return Err(SignError::RunNotAllowed);
        }
        let Some(at) = run
            .withdrawals
            .iter()
            .position(|(w, signed)| !signed && w.tops_up(account, exchange, transfer))
        else {
            self.record_refusal(database, id, "transfer", now_ms);
            return Err(SignError::TransferMismatch);
        };
        if run.limits.expired(now_ms) {
            self.stop_orders(database, id, &run, LimitHit::Deadline, now_ms);
            return Err(SignError::RunStopped);
        }
        if let Some(top_up) = run.withdrawals[at].0.top_up.as_mut() {
            top_up.signed = true;
        }
        let line = Line::new(Level::Info, &Word::of("transfer"), Key::TopUp)
            .with("exchange", Var::word(&Word::of(exchange.as_str())))
            .with("asset", Var::asset(&transfer.coin));
        self.log(database, id, &line, now_ms);
        Ok(())
    }
}
