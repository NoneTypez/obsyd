//! The fee a receipt says a signed transaction paid (W07b, ADR 0079). At its signature a transaction counts its
//! worst case, `gas × maxFeePerGas` at the cached price of the native coin; the receipt gives
//! `gasUsed × effectiveGasPrice` (plus the L1 data fee of an OP-stack chain), which then counts in place of the
//! worst case, at the same price, exactly, once — in a run that goes on or has ended. The receipt comes through the
//! sidecar, so a fee no transaction could pay (below the intrinsic gas, above the signed gas or fee cap) is not
//! believed and the worst case stays.

use std::cmp::Ordering;

use super::RunBook;
use super::book::guard;
use super::events::TxHash;
use crate::db::Database;
use crate::db::decimal::{self, DecimalSum, compare_decimals, is_digits};
use crate::limits::{Tally, Usd};
use crate::signer::evm::tx::Eip1559Tx;

/// What a receipt says a transaction paid, in wei digits (`evm.receipt`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GasPaid {
    pub gas_used: String,
    pub effective_gas_price: String,
    /// The L1 data fee of an OP-stack chain (Optimism, Base).
    pub l1_fee: Option<String>,
}

/// What a receipt did to the tally.
pub(super) enum Settled {
    /// The fee paid now counts.
    Paid(Usd),
    /// A receipt of this signature counted before: this one says nothing new.
    Before,
    /// No signature to settle, or a fee it could not have paid: the worst case stays.
    NotBelieved,
}

/// The gas of the plainest transaction: no transaction uses less.
const INTRINSIC_GAS: &str = "21000";
const NATIVE_DECIMALS: u32 = 18;

/// What the core keeps of a signature: its hash, nonce, the bounds of what it can pay, the price it counted.
#[derive(Debug, Clone)]
pub(super) struct SignedOp {
    pub wallet: String,
    pub hash: TxHash,
    pub nonce: u64,
    gas: String,
    max_fee_per_gas: String,
    price: Usd,
    worst: Usd,
    settled: bool,
}

impl SignedOp {
    pub fn of(wallet: &str, tx: &Eip1559Tx, hash: TxHash, (price, worst): (Usd, Usd)) -> Self {
        Self {
            wallet: wallet.to_owned(),
            hash,
            nonce: tx.nonce,
            gas: tx.gas.to_decimal(),
            max_fee_per_gas: tx.max_fee_per_gas.to_decimal(),
            price,
            worst,
            settled: false,
        }
    }

    /// The fee paid in USD at the price of the signature; none for a receipt this transaction could not have.
    fn paid_usd(&self, paid: &GasPaid) -> Option<Usd> {
        fn number(text: &str) -> Option<(&str, u32)> {
            is_digits(text).then_some((text, 0))
        }
        let (used, price) = (number(&paid.gas_used)?, number(&paid.effective_gas_price)?);
        let within = compare_decimals(used, (INTRINSIC_GAS, 0)) != Ordering::Less
            && compare_decimals(used, (&self.gas, 0)) != Ordering::Greater
            && compare_decimals(price, (&self.max_fee_per_gas, 0)) != Ordering::Greater;
        if !within {
            return None;
        }
        let (gas_wei, _) = decimal::multiply(used.0, 0, price.0, 0)?;
        let mut wei = DecimalSum::default();
        wei.add(&gas_wei, 0)?;
        if let Some(l1) = &paid.l1_fee {
            wei.add(l1, 0)?;
        }
        let (wei, _) = wei.raw()?;
        let (price_raw, price_decimals) = self.price.raw();
        let (raw, decimals) = decimal::multiply(&wei, NATIVE_DECIMALS, price_raw, price_decimals)?;
        Usd::from_raw(&raw, decimals)
    }
}

impl RunBook {
    /// Counts the fee `paid` of `wallet`'s last signature in `run` in place of its worst case, once.
    pub(super) fn settle_fee(
        &self,
        database: &Database,
        (run, wallet): (&str, &str),
        paid: &GasPaid,
    ) -> Settled {
        let (worst, fee) = {
            let mut signed = guard(&self.signed);
            let Some(op) = signed
                .get_mut(run)
                .and_then(|ops| ops.iter_mut().rev().find(|op| op.wallet == wallet))
            else {
                return Settled::NotBelieved;
            };
            if op.settled {
                return Settled::Before;
            }
            let Some(fee) = op.paid_usd(paid) else {
                return Settled::NotBelieved;
            };
            op.settled = true;
            (op.worst.clone(), fee)
        };
        if let Some(tally) = self.settled_tally(run, (&worst, &fee)) {
            self.record_tally(database, run, &tally);
        }
        Settled::Paid(fee)
    }

    /// The tally of `run` with one worst case settled: of the run while it goes on, else of the ended run.
    fn settled_tally(&self, run: &str, (worst, fee): (&Usd, &Usd)) -> Option<Tally> {
        let active = guard(&self.runs).get(run).cloned();
        if let Some(active) = active {
            let mut active = guard(&active);
            active.tally.settle(worst, fee);
            return Some(active.tally.clone());
        }
        let mut ended = guard(&self.ended);
        let tally = ended.get_mut(run)?;
        tally.settle(worst, fee);
        Some(tally.clone())
    }

    /// The nonce of the transaction `wallet` had signed last in `run`: a later mined nonce without its receipt
    /// means another transaction took its place and it will never go.
    pub fn signed_nonce(&self, run: &str, wallet: &str) -> Option<u64> {
        guard(&self.signed)
            .get(run)?
            .iter()
            .rev()
            .find(|op| op.wallet == wallet)
            .map(|op| op.nonce)
    }
}
