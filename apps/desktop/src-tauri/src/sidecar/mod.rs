//! The Node process: started, owned and spoken to over JSON-RPC by the core (T00f spike, ADR 0028; X01 adds the
//! full lifecycle). The sidecar never receives a secret: no key in its arguments, environment or traffic.

mod client;
mod command;
mod pipe;
mod policy;
pub mod rpc;
mod selftest;
mod stderr;
mod supervisor;

use std::fmt;

pub use client::{Handler, NoHandler, PING_TIMEOUT, Pong, Sidecar, SidecarOptions, Tap};
pub use command::{NODE_BINARY, SCRIPT_IN_RESOURCES, SidecarCommand};
pub use pipe::MAX_IN_FLIGHT;
pub use policy::{AfterExit, RestartPolicy};
pub use selftest::{SELF_TEST_FLAG, self_test, self_test_log};
pub use stderr::StderrLog;
pub use supervisor::{SidecarState, Supervisor, SystemTiming, Timing};

use rpc::{FrameError, RpcError};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SidecarError {
    /// The Node binary or the sidecar script is not where the application expects it.
    Missing,
    /// The process could not be started.
    Spawn,
    /// The process has exited or closed its pipe.
    Exited,
    /// The supervisor has no running process (restarting, stopped or given up).
    NotRunning,
    /// No answer in time.
    Timeout,
    /// The sidecar wrote something that is not protocol v1.
    Protocol(FrameError),
    /// The sidecar speaks another protocol version.
    ProtocolMismatch,
    /// The answer does not have the expected shape.
    BadReply,
    /// The sidecar answered with an error.
    Rpc(RpcError),
}

impl fmt::Display for SidecarError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Missing => f.write_str("the sidecar is not installed"),
            Self::Spawn => f.write_str("the sidecar could not be started"),
            Self::Exited => f.write_str("the sidecar has exited"),
            Self::NotRunning => f.write_str("the sidecar is not running"),
            Self::Timeout => f.write_str("the sidecar did not answer in time"),
            Self::Protocol(error) => write!(f, "the sidecar broke the protocol: {error}"),
            Self::ProtocolMismatch => f.write_str("the sidecar speaks another protocol version"),
            Self::BadReply => f.write_str("the answer of the sidecar has the wrong shape"),
            Self::Rpc(error) => write!(f, "the sidecar answered with an error: {error}"),
        }
    }
}

impl std::error::Error for SidecarError {}

#[cfg(test)]
mod tests_policy;
#[cfg(test)]
mod tests_rpc;
