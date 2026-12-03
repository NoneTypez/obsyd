//! How long each network took to answer in the last round (S02): the reply of the data sources tab.

use super::tests::FakeNode;
use super::{NetMonitor, resolve_sources};
use crate::commands::NodeError;

const T1: &str = "2026-11-19T10:05:00Z";
const T2: &str = "2026-11-19T10:06:00Z";

#[test]
fn a_round_keeps_how_long_each_answering_network_took() {
    let node = FakeNode::default();
    let sources = resolve_sources(None);
    node.set(&sources[0].rpc_url, Ok(1));
    let monitor = NetMonitor::default();
    monitor.run_round(&sources, &node, T1);
    assert!(monitor.reply_ms("Ethereum").is_some());
    assert_eq!(monitor.reply_ms("BSC"), None);
    node.set(&sources[0].rpc_url, Err(NodeError::Network));
    monitor.run_round(&sources, &node, T2);
    assert_eq!(
        monitor.reply_ms("Ethereum"),
        None,
        "a silent network has no reply time"
    );
}
