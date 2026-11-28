//! What the window sends and gets back for a new run. No secret, no proxy and no key is in any of them; an address
//! is a wallet's public one.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::commands::projects::ProjectStatus;
use crate::db::DbError;
use crate::limits::LimitInput;

/// What a run runs on: the profiles of the project (each with its EVM wallet), or the wallets of the pool.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TargetsOn {
    Profiles,
    Wallets,
}

/// The choices of the first two steps: the project, its plugin and the targets (a group of profiles, how many).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunRequest {
    pub project_id: String,
    pub plugin_id: String,
    pub on: TargetsOn,
    pub group_id: Option<String>,
    pub count: u32,
}

/// The three limits as typed: the spend in USD as plain decimal text, the actions, the hours.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunLimitsInput {
    pub max_usd: Option<String>,
    pub max_actions: Option<u32>,
    pub hours: Option<u32>,
}

impl From<&RunLimitsInput> for LimitInput {
    fn from(limits: &RunLimitsInput) -> Self {
        Self {
            max_usd: limits.max_usd.clone(),
            max_actions: limits.max_actions,
            hours: limits.hours,
        }
    }
}

/// «Start run» of the permission: the choices, the limits and the number of targets the person typed.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartRun {
    pub request: RunRequest,
    pub limits: RunLimitsInput,
    pub typed: u32,
}

/// A target of the plan: the profile's name (a pool wallet's label) and the wallet that signs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct PlannedTarget {
    pub name: String,
    pub address: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TargetSkip {
    /// No EVM wallet in the profile: plugins sign on EVM networks only.
    NoWallet,
    /// The last check of the profile's proxy failed.
    ProxyFail,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct SkippedTarget {
    pub name: String,
    pub reason: TargetSkip,
}

/// The targets of a run, the skipped ones of the scope, the steps of the plugin's current manifest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct RunPlan {
    pub targets: Vec<PlannedTarget>,
    pub skipped: Vec<SkippedTarget>,
    pub steps: Vec<String>,
}

/// «New run like this»: the project, the plugin (none when it was deleted) and the limits of a run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunDraft {
    pub project_id: String,
    pub plugin_id: Option<String>,
    pub limits: RunLimitsInput,
}

/// Why a plan or a start was refused. Nothing is written before any of them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum StartRunError {
    Locked,
    UnknownProject,
    UnknownPlugin,
    PluginDisabled,
    /// An exchange adapter is not run by a project (E09).
    NotATask,
    /// A limit is missing, zero, above the ceiling or too long.
    Limits,
    NoTargets,
    /// The typed number is not the number of targets.
    WrongCount,
    UnknownRun,
    /// The run still goes on: a follow-up needs it ended (RN04).
    StillGoing,
    Storage,
}

impl From<DbError> for StartRunError {
    fn from(error: DbError) -> Self {
        match error {
            DbError::NotFound => Self::UnknownRun,
            _ => Self::Storage,
        }
    }
}

/// A project of the first step: its status, its profiles (all of them, ADR 0009) and the plugins of its tasks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct RunProjectOption {
    pub id: String,
    pub name: String,
    pub status: ProjectStatus,
    pub profiles: u32,
    /// The plugins its tasks use, in the order of the tasks.
    pub plugins: Vec<String>,
}

/// A task plugin; a disabled one cannot be chosen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct RunPluginOption {
    pub id: String,
    pub name: String,
    pub version: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct RunGroupOption {
    pub id: String,
    pub name: String,
}

/// Everything the first two steps choose from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct RunOptions {
    pub projects: Vec<RunProjectOption>,
    pub plugins: Vec<RunPluginOption>,
    pub groups: Vec<RunGroupOption>,
}
