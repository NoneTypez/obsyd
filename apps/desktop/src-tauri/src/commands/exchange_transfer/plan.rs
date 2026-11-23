//! How the typed amount of a transfer is understood (E06): the amount of every wallet (`amount.rs`), who takes
//! part and who is left out, the total. A withdrawal from an account whose key has no withdrawal right, or from
//! an exchange without withdrawals, is an error here — before anything is sent (criterion 1). B01 builds its
//! queue from the same rows.

use super::amount::{AmountError, Draw, Fit, Kind, Parsed, amount_for, fit, parse};
use super::options::tokens;
use super::scope::{Events, Scope, TokenOption, from_db, open, read};
use super::{
    AmountKind, ExchangeTransferError as Error, TransferDirection, TransferPlan,
    TransferPlanRequest, TransferScope,
};
use crate::commands::VaultHandle;
use crate::commands::exchanges::rights_of;
use crate::commands::spot::math::{Amount, cmp, is_zero, plus, zero};
use crate::commands::wallets::TokenAmount;
use crate::db::{Wallet, WalletDetail};
use crate::signer::exchange::has_withdrawals;

/// What becomes of one wallet of the transfer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Row {
    /// It sends (a deposit) or receives (a withdrawal) this amount.
    Ready(Amount),
    /// It does not hold the amount.
    Short,
    /// It has no deposit address of its own on the exchange in the token's network.
    NoAddress,
    /// It lives in another network than the token's.
    OtherNetwork,
}

fn amount_error(error: AmountError) -> Error {
    match error {
        AmountError::Empty => Error::AmountEmpty,
        AmountError::Syntax => Error::AmountSyntax,
        AmountError::Mixed => Error::AmountMixed,
        AmountError::Order => Error::AmountOrder,
        AmountError::Percent => Error::AmountPercent,
        AmountError::Zero => Error::AmountZero,
        AmountError::Decimals => Error::AmountDecimals,
    }
}

/// What the plan computes with: the token, the parsed amount, the seed and the reserve of a native coin.
struct Terms<'a> {
    token: &'a TokenOption,
    parsed: &'a Parsed,
    seed: u32,
    reserve: Amount,
}

impl Terms<'_> {
    fn row(&self, wallet: &Wallet, balance: &Amount) -> Row {
        let draw = Draw {
            seed: self.seed,
            key: &wallet.id,
            max_decimals: self.token.decimals,
            reserve: &self.reserve,
        };
        let amount = amount_for(self.parsed, balance, &draw);
        match fit(self.parsed, &amount, balance, &self.reserve) {
            Fit::Ok => Row::Ready(amount),
            Fit::Low | Fit::Zero => Row::Short,
        }
    }
}

/// What the wallet holds of the token.
fn held(scope: &Scope, wallet: &Wallet, token: &TokenOption) -> Result<Amount, Error> {
    let assets = WalletDetail::new(scope.database.clone())
        .assets(&wallet.id)
        .map_err(from_db)?;
    Ok(assets
        .into_iter()
        .find(|held| held.asset == token.asset && held.chain_key == token.network.key)
        .map_or_else(zero, |held| (held.amount_raw, held.decimals)))
}

/// A deposit: a wallet sends from its own balance to its own address; without one (or with one that needs a
/// memo, which a transfer cannot carry) it is left out.
fn deposit_row(scope: &Scope, wallet: &Wallet, terms: &Terms<'_>) -> Result<Row, Error> {
    let own = scope.bindings.iter().any(|row| {
        row.wallet_id == wallet.id
            && row.network == terms.token.network.key
            && row.address.is_some()
            && row.memo.is_none()
    });
    if !own {
        return Ok(Row::NoAddress);
    }
    Ok(terms.row(wallet, &held(scope, wallet, terms.token)?))
}

/// The rows of the transfer, one per wallet in their order.
fn rows(scope: &Scope, terms: &Terms<'_>) -> Result<Vec<Row>, Error> {
    let available = terms.token.available.clone().unwrap_or_else(zero);
    scope
        .wallets
        .iter()
        .map(|wallet| match scope.direction {
            TransferDirection::Deposit => deposit_row(scope, wallet, terms),
            TransferDirection::Withdraw if wallet.chain_key != terms.token.network.family => {
                Ok(Row::OtherNetwork)
            }
            // A withdrawal: every recipient's amount is of what the account has.
            TransferDirection::Withdraw => Ok(terms.row(wallet, &available)),
        })
        .collect()
}

fn token_amount(amount: &Amount) -> TokenAmount {
    TokenAmount {
        raw: amount.0.clone(),
        decimals: amount.1,
    }
}

fn kind_of(kind: Kind) -> AmountKind {
    match kind {
        Kind::Exact => AmountKind::Exact,
        Kind::Percent => AmountKind::Percent,
        Kind::Range => AmountKind::Range,
        Kind::RangePercent => AmountKind::RangePercent,
        Kind::All => AmountKind::All,
    }
}

fn count(rows: &[Row], wanted: &Row) -> u32 {
    let same = |row: &&Row| std::mem::discriminant(*row) == std::mem::discriminant(wanted);
    u32::try_from(rows.iter().filter(same).count()).unwrap_or(u32::MAX)
}

fn summary(scope: &Scope, terms: &Terms<'_>, rows: &[Row]) -> TransferPlan {
    let withdraw = scope.direction == TransferDirection::Withdraw;
    let total = rows.iter().fold(zero(), |sum, row| match row {
        Row::Ready(amount) => plus(&sum, amount),
        _ => sum,
    });
    let ready = count(rows, &Row::Ready(zero()));
    let available = terms.token.available.clone().filter(|_| withdraw);
    let over = available
        .as_ref()
        .is_some_and(|available| cmp(&total, available).is_gt());
    let all = terms.parsed.kind == Kind::All;
    TransferPlan {
        kind: kind_of(terms.parsed.kind),
        from: (!all).then(|| token_amount(&terms.parsed.from)),
        to: terms.parsed.to.as_ref().map(token_amount),
        reserve: (all && !is_zero(&terms.reserve)).then(|| token_amount(&terms.reserve)),
        total: token_amount(&total),
        ready,
        short: count(rows, &Row::Short),
        no_address: count(rows, &Row::NoAddress),
        other_network: count(rows, &Row::OtherNetwork),
        over,
        available: available.as_ref().map(token_amount),
        valid: ready > 0 && !over,
    }
}

/// The token, the amount as understood and what becomes of every wallet of the scope, in its order: the rows a
/// plan sums up and a batch (B01) builds its operations from.
pub(super) struct Planned {
    pub token: TokenOption,
    pub parsed: Parsed,
    pub reserve: Amount,
    pub rows: Vec<Row>,
}

pub(super) fn planned(scope: &Scope, request: &TransferPlanRequest) -> Result<Planned, Error> {
    let withdraw = scope.direction == TransferDirection::Withdraw;
    if withdraw && !has_withdrawals(scope.exchange) {
        return Err(Error::Unsupported);
    }
    if withdraw && rights_of(&scope.account.permissions).withdraw == Some(false) {
        return Err(Error::NoWithdrawRight);
    }
    let token = tokens(scope)?
        .into_iter()
        .find(|token| token.key() == request.token)
        .ok_or(Error::UnknownToken)?;
    let parsed = parse(&request.amount, token.decimals).map_err(amount_error)?;
    let reserve = if withdraw {
        zero()
    } else {
        token.network.reserve_of(&token.asset)
    };
    let terms = Terms {
        token: &token,
        parsed: &parsed,
        seed: request.roll,
        reserve: reserve.clone(),
    };
    let rows = rows(scope, &terms)?;
    Ok(Planned {
        token,
        parsed,
        reserve,
        rows,
    })
}

fn plan_of(scope: &Scope, request: &TransferPlanRequest) -> Result<TransferPlan, Error> {
    let planned = planned(scope, request)?;
    let terms = Terms {
        token: &planned.token,
        parsed: &planned.parsed,
        seed: request.roll,
        reserve: planned.reserve.clone(),
    };
    Ok(summary(scope, &terms, &planned.rows))
}

pub fn plan_with(
    vault: &VaultHandle,
    request: &TransferPlanRequest,
) -> (Result<TransferPlan, Error>, Events) {
    let mut events = Vec::new();
    let scope = TransferScope {
        direction: request.direction,
        exchange: request.exchange.clone(),
        wallet_ids: request.wallet_ids.clone(),
        account_id: request.account_id.clone(),
    };
    let result = open(vault, &mut events)
        .and_then(|database| read(&database, &scope))
        .and_then(|scope| plan_of(&scope, request));
    (result, events)
}
