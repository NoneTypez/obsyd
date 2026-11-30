//! The lines of a run's log (RN01b, ADR 0078). A line is a level, a step, a key and named values: `key; name=value`.
//! The key is a key of the catalog (`rn.ev.*`) or one of the core's own; a value can only be made from what it
//! names — an id, a count, a USD amount, a transaction hash the core computed, a network key, an asset symbol, a
//! time or a word — and is checked when made. No value takes free text, so no address, amount of a token, request,
//! key, signature or password can reach the log (criterion 3).

use std::borrow::Cow;

use crate::db::{EventRow, iso_utc};
use crate::limits::Usd;
use crate::signer::evm::tx::keccak;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    Info,
    Warn,
    Error,
}

impl Level {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Info => "info",
            Self::Warn => "warn",
            Self::Error => "error",
        }
    }
}

/// The keys the window has words for (`rn.ev.*`): the run card (RN04) and the journal (L01) show these lines only;
/// signatures, sends, receipts and refusals are the core's own.
pub const CATALOG_KEYS: [&str; 14] = [
    "start",
    "itemStart",
    "itemDone",
    "retry",
    "failedItem",
    "pause",
    "resume",
    "userStop",
    "nearLimit",
    "limitReached",
    "limitStop",
    "done",
    "doneErrors",
    "crash",
];

/// What a line says: the keys of the reference first, then the core's own.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Key {
    Start,
    ItemStart,
    ItemDone,
    Retry,
    FailedItem,
    Pause,
    Resume,
    UserStop,
    NearLimit,
    LimitReached,
    LimitStop,
    Done,
    DoneErrors,
    Crash,
    /// A signature the core gave (an action).
    Signed,
    /// A signed transaction or a request the network or the exchange took.
    Sent,
    Confirmed,
    Reverted,
    Refused,
    Interrupted,
    Failed,
    Order,
    Withdraw,
    TopUp,
    /// A plugin's step that failed or was skipped for its target (PL02); a done step is `ItemDone`.
    StepFailed,
    StepSkipped,
    /// A target the person's pause interrupted went back to the queue (PL02).
    Requeued,
}

impl Key {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Start => "start",
            Self::ItemStart => "itemStart",
            Self::ItemDone => "itemDone",
            Self::Retry => "retry",
            Self::FailedItem => "failedItem",
            Self::Pause => "pause",
            Self::Resume => "resume",
            Self::UserStop => "userStop",
            Self::NearLimit => "nearLimit",
            Self::LimitReached => "limitReached",
            Self::LimitStop => "limitStop",
            Self::Done => "done",
            Self::DoneErrors => "doneErrors",
            Self::Crash => "crash",
            Self::Signed => "signed",
            Self::Sent => "sent",
            Self::Confirmed => "confirmed",
            Self::Reverted => "reverted",
            Self::Refused => "refused",
            Self::Interrupted => "interrupted",
            Self::Failed => "failed",
            Self::Order => "order",
            Self::Withdraw => "withdraw",
            Self::TopUp => "top_up",
            Self::StepFailed => "step_failed",
            Self::StepSkipped => "step_skipped",
            Self::Requeued => "requeued",
        }
    }
}

/// A word: 1 to 32 lower-case letters, digits or `_`, starting with a letter. A step of a plugin (PL02) or a
/// reason; text of any other form is not a word.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Word(Cow<'static, str>);

const UNREADABLE: &str = "unreadable";

fn is_word(text: &str) -> bool {
    let mut bytes = text.bytes();
    let first = bytes.next().is_some_and(|b| b.is_ascii_lowercase());
    first
        && text.len() <= 32
        && bytes.all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

impl Word {
    /// A word the core names itself; one of another form reads `unreadable`.
    pub fn of(text: &'static str) -> Self {
        if is_word(text) {
            Self(Cow::Borrowed(text))
        } else {
            Self(Cow::Borrowed(UNREADABLE))
        }
    }

    /// A word from outside the core (a plugin's step); none when the text is not a word.
    pub fn parse(text: &str) -> Option<Self> {
        is_word(text).then(|| Self(Cow::Owned(text.to_owned())))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The hash of a transaction the core signed: computed by the core from the bytes it signed, never taken as text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TxHash([u8; 32]);

impl TxHash {
    pub(super) fn of_signed(raw: &[u8]) -> Self {
        Self(keccak(raw))
    }

    pub fn to_hex(self) -> String {
        let digits: String = self.0.iter().map(|byte| format!("{byte:02x}")).collect();
        format!("0x{digits}")
    }
}

/// One value of a line, checked when made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Var(String);

fn checked(text: &str, ok: bool) -> Var {
    Var(if ok {
        text.to_owned()
    } else {
        UNREADABLE.to_owned()
    })
}

impl Var {
    /// An id of the database (a UUID).
    pub fn id(text: &str) -> Self {
        let ok = text.len() == 36
            && text.bytes().enumerate().all(|(at, b)| match at {
                8 | 13 | 18 | 23 => b == b'-',
                _ => b.is_ascii_hexdigit(),
            });
        checked(text, ok)
    }

    pub fn count(value: u64) -> Self {
        Self(value.to_string())
    }

    pub fn usd(value: &Usd) -> Self {
        Self(value.to_text())
    }

    pub fn hash(value: TxHash) -> Self {
        Self(value.to_hex())
    }

    /// A network key: `evm:<chain id>` or a lower-case name (`bitcoin`).
    pub fn network(text: &str) -> Self {
        let (name, id) = text.split_once(':').unwrap_or((text, ""));
        let ok = is_word(name)
            && name.len() <= 16
            && (text.len() == name.len()
                || (!id.is_empty() && id.len() <= 16 && id.bytes().all(|b| b.is_ascii_digit())));
        checked(text, ok)
    }

    /// An asset or a pair of an exchange: capitals and digits, `-`, `_` or `/` between them, 24 at most.
    pub fn asset(text: &str) -> Self {
        let ok = !text.is_empty()
            && text.len() <= 24
            && text.bytes().all(|b| {
                b.is_ascii_uppercase() || b.is_ascii_digit() || matches!(b, b'-' | b'_' | b'/')
            })
            && text
                .bytes()
                .next()
                .is_some_and(|b| b.is_ascii_alphanumeric());
        checked(text, ok)
    }

    pub fn time(ms: u64) -> Self {
        Self(iso_utc(ms))
    }

    pub fn word(value: &Word) -> Self {
        Self(value.as_str().to_owned())
    }
}

/// One line of a run's log, about the run or one of its items.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    level: Level,
    step: Word,
    key: Key,
    item: Option<String>,
    vars: Vec<(&'static str, Var)>,
}

impl Line {
    pub fn new(level: Level, step: &Word, key: Key) -> Self {
        Self {
            level,
            step: step.clone(),
            key,
            item: None,
            vars: Vec::new(),
        }
    }

    /// The line names the item `id`; text that is not an id names none.
    pub fn about(mut self, item: &str) -> Self {
        let id = Var::id(item).0;
        self.item = (id == item).then_some(id);
        self
    }

    pub fn with(mut self, name: &'static str, value: Var) -> Self {
        self.vars.push((name, value));
        self
    }

    pub fn level(&self) -> Level {
        self.level
    }

    pub fn step(&self) -> &Word {
        &self.step
    }

    pub fn message(&self) -> String {
        let mut text = self.key.as_str().to_owned();
        for (name, value) in &self.vars {
            text.push_str(&format!("; {name}={}", value.0));
        }
        text
    }

    pub(super) fn row(&self, now_ms: u64) -> EventRow {
        EventRow {
            item: self.item.clone(),
            ts: iso_utc(now_ms),
            level: self.level.as_str(),
            step: self.step.as_str().to_owned(),
            message: self.message(),
            attempt: None,
        }
    }
}
