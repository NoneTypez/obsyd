//! `sign_request` ([[04-Архитектура]], the signing flow, step 4): the run goes on, the wallet is its own, the
//! transaction is on the claimed network and does what the claim says, every address is on the allow list, the
//! fee fits the limits. Only then the held key signs the bytes the core built itself.

use super::book::{ActiveRun, allows, chain_id_of, guard};
use super::transfers::{Claimed, exact_slot};
use super::{Claim, Pricing, RunBook, RunError, SignRequest, SignedTx, TxKind};
use crate::db::{AllowKind, Database, decimal};
use crate::limits::{self, Usd};
use crate::signer::evm::EvmAddress;
use crate::signer::evm::tx::{Eip1559Tx, TokenCall, Uint, decode_token_call, keccak};
use crate::vault::SecretId;

/// The decimals of the native coin of every EVM network.
const NATIVE_DECIMALS: u32 = 18;

/// A request that passed every check, with the worst-case fee in USD.
struct Checked {
    tx: Eip1559Tx,
    secret: SecretId,
    cost: Usd,
    claim: Claimed,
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
        let hash = hex(&keccak(&raw));
        if let (Some((at, _)), Some(exact)) = (slot, run.exact.as_mut()) {
            exact[at].1 = true;
            self.remember_hash(id, &request.wallet_id, &hash);
        }
        run.tally.record(&cost);
        self.record_tally(database, id, &run.tally);
        if let Some(hit) = run.limits.exhausted(&run.tally) {
            self.stop(database, id, &run, hit, now_ms);
        }
        Ok(SignedTx {
            hash,
            raw: hex(&raw),
        })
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
    let chain_id = chain_id_of(&request.network).ok_or(RunError::WrongNetwork)?;
    let tx = Eip1559Tx::from_wire(&request.tx).map_err(|_| RunError::Malformed)?;
    if tx.chain_id != chain_id {
        return Err(RunError::WrongNetwork);
    }
    let claim = read_claim(&request.claim)?;
    let addresses = matches_claim(&tx, request.kind, &claim)?;
    for (kind, address) in addresses {
        if !allows(run, kind, &request.network, &address) {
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
    let cost = Usd::from_raw(&cost_raw, cost_decimals).ok_or(RunError::NoPrice)?;
    Ok(Checked {
        tx,
        secret,
        cost,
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
