//! Runs of exact transfers (B01, ADR 0067). A batch of deposits allows a list of transfers, each from one wallet to
//! that wallet's own deposit address on an exchange. A run of a permit (RN01a) lets any wallet of the run pay any
//! address of its allow list; a batch is narrower: the core signs a transaction only when it is exactly one of the
//! permitted transfers not signed yet — the wallet, the network, the asset, the recipient and the amount — so a
//! wallet never pays the deposit address of another wallet of the same run. The spend limit counts the amount sent
//! (its USD value, decided when the batch was allowed) and the worst-case gas.
//!
//! A permitted transfer can only be made from a row of deposit addresses with the wallet's own address and no memo
//! (`PermittedTransfer::to_deposit`): no caller can name an address of its own.

use super::book::{Change, guard};
use super::{Permit, RunBook, RunError, SignRequest, TxKind};
use crate::db::{AllowKind, Allowed, Database, DepositRow, RunEnd, RunStatus, iso_utc};
use crate::limits::{LimitInput, Usd};
use crate::signer::evm::EvmAddress;
use crate::signer::evm::tx::Uint;
use crate::vault::{Clock, SecretStore, Vault};

/// What a wallet sends: the token contract (none for the native coin), the amount in base units as decimal digits,
/// and its USD value counted against the spend limit.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransferAsset {
    pub contract: Option<String>,
    pub amount: String,
    pub value_usd: Usd,
}

/// One transfer a person allowed: from a wallet to its own deposit address in one EVM network.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PermittedTransfer {
    wallet_id: String,
    network: String,
    recipient: EvmAddress,
    contract: Option<EvmAddress>,
    amount: Uint,
    value_usd: Usd,
}

impl PermittedTransfer {
    /// `asset` from the wallet of `row` to the address of `row`: none unless the row holds an EVM address and no
    /// memo, and the amount is above zero. This is the only way to make one.
    pub fn to_deposit(row: &DepositRow, asset: TransferAsset) -> Option<Self> {
        if row.memo.is_some() || !row.network.starts_with("evm:") {
            return None;
        }
        let recipient = EvmAddress::parse(row.address.as_deref()?).ok()?;
        let contract = match asset.contract.as_deref() {
            Some(text) => Some(EvmAddress::parse(text).ok()?),
            None => None,
        };
        let amount = Uint::from_decimal(&asset.amount)?;
        if amount == Uint::from_decimal("0")? {
            return None;
        }
        Some(Self {
            wallet_id: row.wallet_id.clone(),
            network: row.network.clone(),
            recipient,
            contract,
            amount,
            value_usd: asset.value_usd,
        })
    }

    pub fn wallet_id(&self) -> &str {
        &self.wallet_id
    }

    fn kind(&self) -> TxKind {
        if self.contract.is_some() {
            TxKind::Token
        } else {
            TxKind::Native
        }
    }

    /// Whether the request (whose transaction matches its claim) is this transfer exactly.
    fn is(&self, request: &SignRequest, claim: &Claimed) -> bool {
        self.wallet_id == request.wallet_id
            && self.network == request.network
            && self.kind() == request.kind
            && self.recipient == claim.recipient
            && self.contract == claim.contract
            && self.amount == claim.amount
    }
}

/// What a request's claim says, read and checked against its transaction.
pub(super) struct Claimed {
    pub recipient: EvmAddress,
    pub contract: Option<EvmAddress>,
    pub amount: Uint,
}

/// The permit behind a batch: its wallets, and its recipients and contracts as the allow list.
fn permit_of(transfers: &[PermittedTransfer], limits: &LimitInput) -> Permit {
    let mut wallet_ids: Vec<String> = Vec::new();
    let mut allow: Vec<Allowed> = Vec::new();
    let mut add = |kind, network: &str, address: &EvmAddress| {
        let entry = Allowed {
            kind,
            chain_key: network.to_owned(),
            address: address.to_string(),
        };
        if !allow.contains(&entry) {
            allow.push(entry);
        }
    };
    for transfer in transfers {
        if !wallet_ids.contains(&transfer.wallet_id) {
            wallet_ids.push(transfer.wallet_id.clone());
        }
        add(AllowKind::Recipient, &transfer.network, &transfer.recipient);
        if let Some(contract) = &transfer.contract {
            add(AllowKind::Contract, &transfer.network, contract);
        }
    }
    Permit {
        project_id: None,
        limits: limits.clone(),
        wallet_ids,
        allow,
    }
}

impl RunBook {
    /// Allows a run of exactly `transfers` under `limits` (the keys of their wallets are held, as for a permit).
    pub fn approve_transfers<S: SecretStore, C: Clock>(
        &self,
        vault: &mut Vault<S, C>,
        database: &Database,
        transfers: Vec<PermittedTransfer>,
        limits: &LimitInput,
        now_ms: u64,
    ) -> Result<String, RunError> {
        if transfers.is_empty() {
            return Err(RunError::NoWallets);
        }
        let id = self.approve(vault, database, &permit_of(&transfers, limits), now_ms)?;
        let run = self.active(&id)?;
        guard(&run).exact = Some(transfers.into_iter().map(|t| (t, false)).collect());
        Ok(id)
    }

    /// Ends a batch's run of this process when its queue is through: `done` when every operation went, `failed`
    /// otherwise. Its keys go and it signs nothing more. An unknown run writes nothing.
    pub fn finish_batch(&self, database: &Database, id: &str, ok: bool, now_ms: u64) {
        if !self.retire(id) {
            return;
        }
        let (status, level, message) = if ok {
            (RunStatus::Done, "info", "done")
        } else {
            (RunStatus::Failed, "error", "failed; reason=operations")
        };
        let end = RunEnd {
            status,
            at: iso_utc(now_ms),
            step: "batch",
            level,
            message: message.to_owned(),
        };
        self.record(
            database,
            Change::Finish {
                run: id.to_owned(),
                end,
            },
        );
    }

    /// Ends a run that still goes because the person cancelled it: its keys go and it signs nothing more. Returns
    /// whether such a run was here.
    pub fn cancel(&self, database: &Database, id: &str, now_ms: u64) -> bool {
        if !self.is_active(id) || !self.retire(id) {
            return false;
        }
        let end = RunEnd {
            status: RunStatus::Stopped,
            at: iso_utc(now_ms),
            step: "batch",
            level: "warn",
            message: "stopped; reason=user".to_owned(),
        };
        self.record(
            database,
            Change::Finish {
                run: id.to_owned(),
                end,
            },
        );
        true
    }
}

impl RunBook {
    pub(super) fn remember_hash(&self, run: &str, wallet: &str, hash: &str) {
        guard(&self.signed)
            .entry(run.to_owned())
            .or_default()
            .push((wallet.to_owned(), hash.to_owned()));
    }

    /// The hash of the transaction `wallet` had signed in the batch `run`, if it had one signed. A batch asks this
    /// before it sends a transfer again whose sending failed: the signed one may have reached the network.
    pub fn signed_hash(&self, run: &str, wallet: &str) -> Option<String> {
        guard(&self.signed)
            .get(run)?
            .iter()
            .find(|(signed, _)| signed == wallet)
            .map(|(_, hash)| hash.clone())
    }
}

/// The permitted transfer `request` is, and the USD value it adds to the cost; `None` for a run of a permit. A
/// request that is no unsigned permitted transfer is a mismatch.
pub(super) fn exact_slot(
    exact: Option<&Vec<(PermittedTransfer, bool)>>,
    request: &SignRequest,
    claim: &Claimed,
) -> Result<Option<(usize, Usd)>, RunError> {
    let Some(transfers) = exact else {
        return Ok(None);
    };
    transfers
        .iter()
        .position(|(permitted, signed)| !signed && permitted.is(request, claim))
        .map(|at| Some((at, transfers[at].0.value_usd.clone())))
        .ok_or(RunError::ClaimMismatch)
}
