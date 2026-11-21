//! The connection state the window shows (X02, ADR 0037) and the time written in it.

use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Connection {
    Ok,
    Partial,
    Off,
}

/// One source as the popover lists it: no address, no secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceStatus {
    pub name: String,
    pub up: bool,
    /// When it last answered (ISO 8601 UTC), if it ever did in this run.
    pub last_ok: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetStatus {
    pub connection: Connection,
    pub networks: Vec<SourceStatus>,
    pub exchanges: Vec<SourceStatus>,
    /// The price source after the last balance refresh that asked it (D02, Q51); empty before.
    pub rates: Vec<SourceStatus>,
    /// The latest answer of any source: the time of the last data.
    pub last_ok: Option<String>,
}

impl Default for NetStatus {
    fn default() -> Self {
        Self {
            connection: Connection::Off,
            networks: Vec::new(),
            exchanges: Vec::new(),
            rates: Vec::new(),
            last_ok: None,
        }
    }
}

/// Milliseconds since 1970 as `YYYY-MM-DDTHH:MM:SSZ`, to the second.
pub fn iso_utc(ms: u64) -> String {
    let seconds = ms / 1000;
    let (year, month, day) = civil_from_days(seconds / 86_400);
    let rest = seconds % 86_400;
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

/// The proleptic Gregorian date of a day count since 1970-01-01 (H. Hinnant, «chrono-compatible low-level date
/// algorithms», `civil_from_days`), for days on or after the epoch.
fn civil_from_days(days: u64) -> (u64, u64, u64) {
    let z = days + 719_468;
    let era = z / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 {
        shifted_month + 3
    } else {
        shifted_month - 9
    };
    let year = year_of_era + era * 400 + u64::from(month <= 2);
    (year, month, day)
}
