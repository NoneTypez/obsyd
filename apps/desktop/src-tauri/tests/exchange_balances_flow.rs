//! E04 end to end (ADR 0062): accounts of the eight exchanges in a vault on files, the real sidecar running ccxt and
//! the stub exchange that checks every signature. A refresh stores the exact balances of each account; an exchange
//! that falls silent keeps its last data, reads «not responding» and the others still refresh; neither the secret
//! nor the KuCoin passphrase reaches the sidecar. All keys and amounts are fictional.

mod common;

use common::exchange::{derivatives, expected, funding};
use common::exchange_bench::{PASSPHRASE, bench, connect, key, node};
use obsyd_core::commands::{
    ExchangeError, ExchangeNode, ExchangeStatus, KeyPermissions, SpotBalance,
    exchange_balances_with, list_exchanges_with, refresh_exchanges_with,
};
use obsyd_core::db::ExchangeAsset;
use obsyd_core::signer::exchange::ExchangeId;

const T1: &str = "2026-11-22T10:00:00Z";
const T2: &str = "2026-11-22T10:05:00Z";

/// Gate asked at a silent origin, every other exchange at the stub.
struct GateSilent<'a, A, B> {
    stub: &'a A,
    silent: &'a B,
}

impl<A: ExchangeNode, B: ExchangeNode> ExchangeNode for GateSilent<'_, A, B> {
    fn check_key(&self, id: ExchangeId, account: &str) -> Result<KeyPermissions, ExchangeError> {
        self.stub.check_key(id, account)
    }

    fn balances(&self, id: ExchangeId, account: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        match id {
            ExchangeId::Gate => self.silent.balances(id, account),
            _ => self.stub.balances(id, account),
        }
    }

    fn funding(&self, id: ExchangeId, account: &str) -> Result<Vec<SpotBalance>, ExchangeError> {
        self.stub.funding(id, account)
    }
}

/// What the exchange answered, as stored: symbols in capitals, exact digits and scales, no zero asset.
/// An asset as stored: symbol, free and locked as digits and a scale.
type Stored = (String, (String, u32), (String, u32));

fn stored_form(balances: Vec<SpotBalance>) -> Vec<Stored> {
    let mut assets: Vec<_> = balances
        .iter()
        .map(|b| ExchangeAsset::parse(&b.asset, &b.free, &b.locked).expect("plain"))
        .filter(|a| a.free.0 != "0" || a.locked.0 != "0")
        .map(|a| (a.asset, a.free, a.locked))
        .collect();
    assets.sort();
    assets
}

#[test]
fn every_exchange_stores_its_exact_balances_and_a_silent_one_keeps_them() {
    let bench = bench();
    let stub = node(&bench, &bench.stub.origin);
    let silent = node(&bench, &bench.silent);
    let accounts: Vec<(ExchangeId, String)> = ExchangeId::ALL
        .into_iter()
        .map(|id| {
            let (api_key, secret) = key(id, "ok");
            (id, connect(&bench, id, &api_key, &secret))
        })
        .collect();
    let report = refresh_exchanges_with(&bench.vault, &stub, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.read, ExchangeId::ALL);
    assert!(report.failed.is_empty(), "{:?}", report.failed);
    for (id, account) in &accounts {
        let read = exchange_balances_with(&bench.vault, account)
            .0
            .expect("reads");
        let got: Vec<_> = read
            .rows
            .into_iter()
            .map(|r| {
                let free = (r.free.raw, r.free.decimals);
                let locked = (r.locked.raw, r.locked.decimals);
                (r.asset, free, locked)
            })
            .collect();
        // OKX and KuCoin add their funding account (E10); its assets are not on the trading account.
        let wanted = [expected(*id).1, funding(*id)].concat();
        assert_eq!(got, stored_form(wanted), "{}", id.as_str());
        assert_eq!(read.updated_at.as_deref(), Some(T1));
    }

    let split = GateSilent {
        stub: &stub,
        silent: &silent,
    };
    let report = refresh_exchanges_with(&bench.vault, &split, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, [ExchangeId::Gate]);
    let list = list_exchanges_with(&bench.vault).0.expect("lists");
    for row in list.rows {
        let gate = row.exchange == "gate";
        let status = if gate {
            ExchangeStatus::Down
        } else {
            ExchangeStatus::Ok
        };
        assert_eq!(row.status, status, "{}", row.exchange);
        let time = if gate { T1 } else { T2 };
        assert_eq!(row.updated_at.as_deref(), Some(time), "{}", row.exchange);
    }
    let (_, gate) = &accounts[4];
    let kept = exchange_balances_with(&bench.vault, gate).0.expect("reads");
    assert_eq!(
        kept.rows.len(),
        stored_form(expected(ExchangeId::Gate).1).len()
    );

    let traffic = String::from_utf8_lossy(&bench.tap.lock().expect("tap")).into_owned();
    for id in ExchangeId::ALL {
        for form in derivatives(&key(id, "ok").1) {
            assert!(
                !traffic.contains(&form),
                "{}: the traffic holds {form}",
                id.as_str()
            );
        }
    }
    let kucoin: String = traffic
        .split('\n')
        .filter(|l| l.contains("KC-API-"))
        .collect();
    assert!(!kucoin.is_empty());
    assert!(!kucoin.contains(PASSPHRASE));
}
