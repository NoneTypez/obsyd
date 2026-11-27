//! Limits of a run: maximum spend, number of actions, deadline (RN01a, ADR 0006, 0020, 0051). Pure rules: the
//! runs module keeps the tally and asks `check` before every signature.

use std::cmp::Ordering;

use crate::db::decimal::{
    DecimalSum, compare_decimals, format_decimal, multiply, parse_decimal_text, subtract,
};

/// The ceiling of the spend limit of one run, in USD ([[0020]]: `ceilingCents: 500000`).
pub const CEILING_USD: &str = "5000";
/// The limits the reference offers first ([[0020]]: `defaultLimits`).
pub const DEFAULT_MAX_USD: &str = "800";
pub const DEFAULT_MAX_ACTIONS: u32 = 150;
pub const DEFAULT_HOURS: u32 = 6;
/// The longest time limit (the reference names none; ADR 0051).
pub const MAX_HOURS: u32 = 168;
const HOUR_MS: u64 = 3_600_000;

/// An exact USD amount: digits and a scale, never a float.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Usd {
    raw: String,
    decimals: u32,
}

impl Usd {
    /// Plain decimal text as a person types it (`800`, `12.5`): no sign, exponent or separators.
    pub fn parse(text: &str) -> Option<Self> {
        if text.bytes().any(|byte| byte == b'e' || byte == b'E') {
            return None;
        }
        let (raw, decimals) = parse_decimal_text(text)?;
        Some(Self { raw, decimals })
    }

    /// Exact digits and a scale (as `db::decimal` gives them); trailing zeros of the fraction go.
    pub fn from_raw(raw: &str, decimals: u32) -> Option<Self> {
        let (raw, decimals) = multiply(raw, decimals, "1", 0)?;
        Some(Self { raw, decimals })
    }

    pub fn zero() -> Self {
        Self {
            raw: "0".to_owned(),
            decimals: 0,
        }
    }

    pub fn is_zero(&self) -> bool {
        self.raw.bytes().all(|byte| byte == b'0')
    }

    pub fn plus(&self, other: &Self) -> Self {
        let mut sum = DecimalSum::default();
        sum.add(&self.raw, self.decimals);
        sum.add(&other.raw, other.decimals);
        let (raw, decimals) = sum.raw().unwrap_or_else(|| ("0".to_owned(), 0));
        Self { raw, decimals }
    }

    pub fn exceeds(&self, other: &Self) -> bool {
        compare_decimals(self.raw(), other.raw()) == Ordering::Greater
    }

    pub fn raw(&self) -> (&str, u32) {
        (&self.raw, self.decimals)
    }

    pub fn to_text(&self) -> String {
        format_decimal(&self.raw, self.decimals).unwrap_or_default()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitKind {
    Spend,
    Actions,
    Time,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitError {
    Missing(LimitKind),
    Zero(LimitKind),
    BadAmount,
    AboveCeiling,
    TooLong,
}

/// The limits as a person enters them: each may still be missing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LimitInput {
    pub max_usd: Option<String>,
    pub max_actions: Option<u32>,
    pub hours: Option<u32>,
}

impl LimitInput {
    pub fn defaults() -> Self {
        Self {
            max_usd: Some(DEFAULT_MAX_USD.to_owned()),
            max_actions: Some(DEFAULT_MAX_ACTIONS),
            hours: Some(DEFAULT_HOURS),
        }
    }
}

/// The checked limits of one run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunLimits {
    max_usd: Usd,
    max_actions: u32,
    deadline_ms: u64,
}

impl RunLimits {
    /// Every limit is required; the spend limit is above zero and at most the ceiling, the time a week at most.
    pub fn new(input: &LimitInput, now_ms: u64) -> Result<Self, LimitError> {
        let text = input
            .max_usd
            .as_deref()
            .ok_or(LimitError::Missing(LimitKind::Spend))?;
        let max_actions = input
            .max_actions
            .ok_or(LimitError::Missing(LimitKind::Actions))?;
        let hours = input.hours.ok_or(LimitError::Missing(LimitKind::Time))?;
        let max_usd = Usd::parse(text).ok_or(LimitError::BadAmount)?;
        if max_usd.is_zero() {
            return Err(LimitError::Zero(LimitKind::Spend));
        }
        if max_usd.exceeds(&Usd::parse(CEILING_USD).ok_or(LimitError::BadAmount)?) {
            return Err(LimitError::AboveCeiling);
        }
        if max_actions == 0 {
            return Err(LimitError::Zero(LimitKind::Actions));
        }
        if hours == 0 {
            return Err(LimitError::Zero(LimitKind::Time));
        }
        if hours > MAX_HOURS {
            return Err(LimitError::TooLong);
        }
        Ok(Self {
            max_usd,
            max_actions,
            deadline_ms: now_ms.saturating_add(u64::from(hours) * HOUR_MS),
        })
    }

    pub fn max_usd(&self) -> &Usd {
        &self.max_usd
    }

    pub fn max_actions(&self) -> u32 {
        self.max_actions
    }

    pub fn deadline_ms(&self) -> u64 {
        self.deadline_ms
    }

    pub fn expired(&self, now_ms: u64) -> bool {
        now_ms >= self.deadline_ms
    }

    /// A limit the tally has used up, so that no further action can fit: the actions.
    pub fn exhausted(&self, tally: &Tally) -> Option<LimitHit> {
        (tally.actions >= self.max_actions).then_some(LimitHit::Actions)
    }
}

/// Which limit stopped a run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitHit {
    Spend,
    Actions,
    Deadline,
}

/// What a run has used so far.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tally {
    spent: Usd,
    actions: u32,
}

impl Default for Tally {
    fn default() -> Self {
        Self {
            spent: Usd {
                raw: "0".to_owned(),
                decimals: 0,
            },
            actions: 0,
        }
    }
}

impl Tally {
    /// One signed action and its cost.
    pub fn record(&mut self, cost: &Usd) {
        self.spent = self.spent.plus(cost);
        self.actions = self.actions.saturating_add(1);
    }

    /// An action the network settled (W07b): what it paid counts in place of the worst case counted at its
    /// signature. A worst case larger than the whole spend is no part of this tally and changes nothing.
    pub fn settle(&mut self, worst: &Usd, paid: &Usd) {
        let Some((raw, decimals)) = subtract(self.spent.raw(), worst.raw()) else {
            return;
        };
        self.spent = Usd { raw, decimals }.plus(paid);
    }

    pub fn spent(&self) -> &Usd {
        &self.spent
    }

    pub fn actions(&self) -> u32 {
        self.actions
    }
}

/// Whether one more action costing `cost` fits the limits at `now_ms`. The deadline is checked first, then the
/// actions, then the spend: `spent + cost` may reach the limit but not pass it.
pub fn check(limits: &RunLimits, tally: &Tally, cost: &Usd, now_ms: u64) -> Result<(), LimitHit> {
    if limits.expired(now_ms) {
        return Err(LimitHit::Deadline);
    }
    if let Some(hit) = limits.exhausted(tally) {
        return Err(hit);
    }
    if tally.spent.plus(cost).exceeds(&limits.max_usd) {
        return Err(LimitHit::Spend);
    }
    Ok(())
}

#[cfg(test)]
mod tests;
