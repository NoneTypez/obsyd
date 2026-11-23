//! Exchanges in the connection indicator (E04, Q72 A, ADR 0062): an exchange joins the popover with the answer of the
//! last read of its balances; one that did not answer makes the connection partial and keeps the time of its last
//! answer. The monitor never asks an exchange itself.

use super::{Connection, NetMonitor, SourceStatus};
use crate::commands::ExchangeReport;
use crate::signer::exchange::ExchangeId;

const T1: &str = "2026-11-22T10:00:00Z";
const T2: &str = "2026-11-22T10:05:00Z";

fn status(name: &str, up: bool, at: Option<&str>) -> SourceStatus {
    SourceStatus {
        name: name.to_owned(),
        up,
        last_ok: at.map(str::to_owned),
    }
}

fn report(read: &[ExchangeId], failed: &[ExchangeId]) -> ExchangeReport {
    ExchangeReport {
        written: 1,
        read: read.to_vec(),
        failed: failed.to_vec(),
    }
}

#[test]
fn a_read_puts_each_exchange_in_the_popover_with_its_answer() {
    let monitor = NetMonitor::default();
    let both = [ExchangeId::Binance, ExchangeId::Okx];
    let first = monitor
        .record_exchanges(&report(&both, &[]), true, T1)
        .expect("tells");
    assert_eq!(first.connection, Connection::Ok);
    assert_eq!(
        first.exchanges,
        [
            status("Binance", true, Some(T1)),
            status("OKX", true, Some(T1))
        ]
    );
    let second = monitor
        .record_exchanges(&report(&both, &[ExchangeId::Okx]), true, T2)
        .expect("tells");
    assert_eq!(second.connection, Connection::Partial);
    assert_eq!(
        second.exchanges,
        [
            status("Binance", true, Some(T2)),
            status("OKX", false, Some(T1))
        ]
    );
    assert_eq!(second.last_ok.as_deref(), Some(T2));
}

#[test]
fn a_read_of_one_exchange_keeps_the_others_and_a_full_read_drops_the_gone() {
    let monitor = NetMonitor::default();
    let both = [ExchangeId::Binance, ExchangeId::Okx];
    monitor.record_exchanges(&report(&both, &[]), true, T1);
    let one = monitor
        .record_exchanges(&report(&[ExchangeId::Okx], &[ExchangeId::Okx]), false, T2)
        .expect("tells");
    assert_eq!(
        one.exchanges,
        [
            status("Binance", true, Some(T1)),
            status("OKX", false, Some(T1))
        ]
    );
    let full = monitor
        .record_exchanges(&report(&[ExchangeId::Binance], &[]), true, T2)
        .expect("tells");
    assert_eq!(full.exchanges, [status("Binance", true, Some(T2))]);
}
