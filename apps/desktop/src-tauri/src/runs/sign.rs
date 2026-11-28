//! `sign_request` ([[04-Архитектура]], the signing flow, step 4): the run goes on, the wallet is its own, the
//! transaction is on the claimed network and does what the claim says, every address is on the allow list, the
//! fee fits the limits. Only then the held key signs the bytes the core built itself.

use super::book::{ActiveRun, allowed_in, chain_id_of, guard};
use super::calls;
use super::events::{Key, Level, Line, TxHash, Var, Word};
use super::fees::SignedOp;
use super::transfers::{Claimed, exact_slot};
use super::{Claim, Pricing, RunBook, RunError, SignRequest, SignedTx, TxKind};
use crate::db::{AllowKind, Allowed, Database, decimal};
use crate::limits::{self, Usd};
use crate::signer::evm::EvmAddress;
use crate::signer::evm::tx::{Eip1559Tx, TokenCall, Uint, decode_token_call};
use crate::vault::SecretId;

/// The decimals of the native coin of every EVM network.
const NATIVE_DECIMALS: u32 = 18;

/// A request that passed every check, with the worst-case fee in USD.
struct Checked {
    tx: Eip1559Tx,
    secret: SecretId,
    cost: Usd,
    /// The price of the native coin the cost was counted at; a receipt is counted at the same (W07b).
    price: Usd,
    claim: Claimed,
}

impl Checked {
    /// What the core keeps of the signature to read its receipt later (W07b).
    fn op(self, wallet: &str, hash: TxHash) -> SignedOp {
        SignedOp::of(wallet, &self.tx, hash, (self.price, self.cost))
    }
}

impl RunBook {
    /// Signs the transaction of `request` inside its run, or refuses. A refusal signs and counts nothing and
    /// leaves an event; a limit stops the run.
    pub fn sign(
        &self,
        database: &Database,
        pricing: &dyn Pricing,
        request: &SignRequest,
        now_ms: u64,
    ) -> Result<SignedTx, RunError> {
        let shared = self.active(&request.run_id)?;
        let mut run = guard(&shared);
        let id = request.run_id.as_str();
        // Another request may have stopped the run while this one waited for its lock.
        self.active(id)?;
        if self.is_paused(id) {
            self.record_refusal(database, id, "paused", now_ms);
            return Err(RunError::Paused);
        }
        let checked = check(&run, pricing, request).and_then(|checked| {
            let slot = exact_slot(run.exact.as_ref(), request, &checked.claim)?;
            Ok((checked, slot))
        });
        let (checked, slot) = match checked {
            Ok(found) => found,
            Err(error) => {
                self.record_refusal(database, id, refusal_reason(error), now_ms);
                return Err(error);
            }
        };
        // A batch counts the amount it sends too (B01).
        let cost = slot.as_ref().map_or_else(
            || checked.cost.clone(),
            |(_, value)| checked.cost.plus(value),
        );
        if let Err(hit) = limits::check(&run.limits, &run.tally, &cost, now_ms) {
            self.stop(database, id, &run, hit, now_ms);
            return Err(RunError::Stopped(hit));
        }
        let signature = run
            .keys
            .sign_prehash(checked.secret, &checked.tx.signing_hash())
            .map_err(|_| RunError::SigningFailed)?;
        let raw = checked.tx.signed(&signature);
        let hash = TxHash::of_signed(&raw);
        if let (Some((at, _)), Some(exact)) = (slot, run.exact.as_mut()) {
            exact[at].1 = true;
        }
        self.remember_signed(id, checked.op(&request.wallet_id, hash));
        run.tally.record(&cost);
        self.record_tally(database, id, &run.tally);
        self.signed_line(database, (id, request), (hash, &cost), now_ms);
        self.near_limit(database, id, &run, now_ms);
        if let Some(hit) = run.limits.exhausted(&run.tally) {
            self.stop(database, id, &run, hit, now_ms);
        }
        Ok(SignedTx {
            hash: hash.to_hex(),
            raw: hex(&raw),
        })
    }

    /// The line of a signature (an action, criterion 1): the target, the network, the kind, the hash the core
    /// computed and the cost counted. No address, amount or byte of the transaction.
    fn signed_line(
        &self,
        database: &Database,
        (id, request): (&str, &SignRequest),
        (hash, cost): (TxHash, &Usd),
        now_ms: u64,
    ) {
        let item = self.count_action(database, id, &request.wallet_id);
        let kind = match request.kind {
            TxKind::Native => "native",
            TxKind::Token => "token",
            TxKind::Approve => "approve",
            TxKind::Call => "call",
        };
        let mut line = Line::new(Level::Info, &Word::of("sign"), Key::Signed)
            .with("network", Var::network(&request.network))
            .with("kind", Var::word(&Word::of(kind)))
            .with("hash", Var::hash(hash))
            .with("cost", Var::usd(cost));
        if let Some(item) = item {
            line = line.about(&item);
        }
        self.log(database, id, &line, now_ms);
    }

    /// `nearLimit` once, when the spend reaches 90 % of the limit.
    fn near_limit(&self, database: &Database, id: &str, run: &ActiveRun, now_ms: u64) {
        let (spent, max) = (run.tally.spent(), run.limits.max_usd());
        let tenfold = |usd: &Usd, times: &str| {
            let (raw, decimals) = usd.raw();
            decimal::multiply(raw, decimals, times, 0)
                .and_then(|(raw, decimals)| Usd::from_raw(&raw, decimals))
        };
        let (Some(spent10), Some(max9)) = (tenfold(spent, "10"), tenfold(max, "9")) else {
            return;
        };
        if max9.exceeds(&spent10) || !guard(&self.warned).insert(id.to_owned()) {
            return;
        }
        let line = Line::new(Level::Warn, &Word::of("limit"), Key::NearLimit)
            .with("spent", Var::usd(spent))
            .with("limit", Var::usd(max));
        self.log(database, id, &line, now_ms);
    }
}

fn check(
    run: &ActiveRun,
    pricing: &dyn Pricing,
    request: &SignRequest,
) -> Result<Checked, RunError> {
    let secret = *run
        .wallets
        .get(&request.wallet_id)
        .ok_or(RunError::WalletNotInRun)?;
    let Assessed {
        tx,
        cost,
        price,
        claim,
        ..
    } = assess(&run.allow, pricing, request)?;
    Ok(Checked {
        tx,
        secret,
        cost,
        price,
        claim,
    })
}

/// A request judged without a key (RN03b): the transaction the core read, what a run counts for it and the fee alone.
pub(super) struct Assessed {
    pub tx: Eip1559Tx,
    /// The worst-case fee, plus the value of a plugin's call: what the spend limit counts.
    pub cost: Usd,
    /// The worst-case fee alone.
    pub fee: Usd,
    pub price: Usd,
    pub claim: Claimed,
}

/// Every check of a signature but the key: the network, the transaction against its claim, the allow list and the
/// worst-case cost at the cached price. A trial estimates with it (RN03b); a run signs after it.
pub(super) fn assess(
    allow: &[Allowed],
    pricing: &dyn Pricing,
    request: &SignRequest,
) -> Result<Assessed, RunError> {
    let chain_id = chain_id_of(&request.network).ok_or(RunError::WrongNetwork)?;
    let tx = Eip1559Tx::from_wire(&request.tx).map_err(|_| RunError::Malformed)?;
    if tx.chain_id != chain_id {
        return Err(RunError::WrongNetwork);
    }
    let claim = read_claim(&request.claim)?;
    let addresses = matches_claim(&tx, request.kind, &claim)?;
    for (kind, address) in addresses {
        if !allowed_in(allow, kind, &request.network, &address) {
            return Err(RunError::NotAllowlisted);
        }
    }
    let price = pricing
        .native_usd(&request.network)
        .ok_or(RunError::NoPrice)?;
    let (price_raw, price_decimals) = price.raw();
    let (cost_raw, cost_decimals) = decimal::multiply(
        &tx.max_fee_wei(),
        NATIVE_DECIMALS,
        price_raw,
        price_decimals,
    )
    .ok_or(RunError::NoPrice)?;
    let fee = Usd::from_raw(&cost_raw, cost_decimals).ok_or(RunError::NoPrice)?;
    // A plugin's call spends its value too (PL02): the spend limit covers it.
    let cost = match request.kind {
        TxKind::Call => {
            fee.plus(&calls::value_usd(&tx, &price, NATIVE_DECIMALS).ok_or(RunError::NoPrice)?)
        }
        _ => fee.clone(),
    };
    Ok(Assessed {
        tx,
        cost,
        fee,
        price,
        claim,
    })
}

/// The claim read into addresses and a number; anything unreadable is a mismatch.
fn read_claim(claim: &Claim) -> Result<Claimed, RunError> {
    let address = |text: &str| EvmAddress::parse(text).map_err(|_| RunError::ClaimMismatch);
    Ok(Claimed {
        recipient: address(&claim.recipient)?,
        amount: Uint::from_decimal(&claim.amount).ok_or(RunError::ClaimMismatch)?,
        contract: claim.contract.as_deref().map(address).transpose()?,
    })
}

/// The transaction against its claim; the addresses the allow list must hold when they match.
fn matches_claim(
    tx: &Eip1559Tx,
    kind: TxKind,
    claim: &Claimed,
) -> Result<Vec<(AllowKind, EvmAddress)>, RunError> {
    let mismatch = Err(RunError::ClaimMismatch);
    if kind == TxKind::Call {
        return calls::call_addresses(tx, claim);
    }
    match (kind, claim.contract) {
        (TxKind::Native, None) => {
            let same = tx.data.is_empty() && tx.to == claim.recipient && tx.value == claim.amount;
            if !same {
                return mismatch;
            }
            Ok(vec![(AllowKind::Recipient, claim.recipient)])
        }
        (TxKind::Token | TxKind::Approve, Some(contract)) => {
            if tx.to != contract || !tx.value.is_zero() {
                return mismatch;
            }
            let call = decode_token_call(&tx.data);
            match (kind, call) {
                (TxKind::Token, Some(TokenCall::Transfer { to, amount }))
                    if to == claim.recipient && amount == claim.amount =>
                {
                    Ok(vec![
                        (AllowKind::Contract, contract),
                        (AllowKind::Recipient, to),
                    ])
                }
                (TxKind::Approve, Some(TokenCall::Approve { spender, amount }))
                    if spender == claim.recipient && amount == claim.amount =>
                {
                    Ok(vec![
                        (AllowKind::Contract, contract),
                        (AllowKind::Contract, spender),
                    ])
                }
                _ => mismatch,
            }
        }
        _ => mismatch,
    }
}

/// The word of a refusal in the run's events.
fn refusal_reason(error: RunError) -> &'static str {
    match error {
        RunError::WalletNotInRun => "wallet",
        RunError::WrongNetwork => "network",
        RunError::Malformed => "malformed",
        RunError::ClaimMismatch => "claim",
        RunError::NotAllowlisted => "allowlist",
        RunError::NoPrice => "price",
        _ => "other",
    }
}

fn hex(bytes: &[u8]) -> String {
    let digits: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("0x{digits}")
}
