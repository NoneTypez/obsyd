//! «New run like this» (RN03): the project, the plugin and the limits of a run of a project, so the wizard opens on
//! its limits. The hours are the time the permit gave, rounded up.

use super::{RunDraft, RunLimitsInput, StartRunError};
use crate::db::{Database, Runs, ms_from_iso};
use crate::limits::Usd;

const HOUR_MS: u64 = 3_600_000;

pub fn like_with(database: &Database, run: &str) -> Result<RunDraft, StartRunError> {
    let record = Runs::new(database.clone()).get(run)?;
    let project_id = record.project_id.ok_or(StartRunError::UnknownRun)?;
    let (raw, decimals) = &record.max_usd;
    let max_usd = Usd::from_raw(raw, *decimals).map(|usd| usd.to_text());
    let hours = ms_from_iso(&record.deadline)
        .zip(ms_from_iso(&record.approved_at))
        .map(|(deadline, approved)| deadline.saturating_sub(approved).div_ceil(HOUR_MS))
        .and_then(|hours| u32::try_from(hours).ok());
    Ok(RunDraft {
        project_id,
        plugin_id: record.plugin.map(|plugin| plugin.plugin_id),
        limits: RunLimitsInput {
            max_usd,
            max_actions: Some(record.max_actions),
            hours,
        },
    })
}
