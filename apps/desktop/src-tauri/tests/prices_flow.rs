//! D01 criteria 1–2 (ADR 0039) on recorded answers: the real sidecar reads balances and DefiLlama prices from one
//! local server; the core stores each price exactly and values every balance as amount × price, by wallet,
//! network and in total, with a portfolio snapshot. When the price source fails the last prices keep valuing; when
//! the network drops, nothing is asked and nothing changes. No public network; the ignored test asks it.

mod common;

use common::Scratch;
use common::evm::{node_of, opened_vault, tapped_sidecar};
use common::evm_data::{RecordedServer, WALLET, import_vector_wallets};
use obsyd_core::commands::{
    PRICE_API, RefreshReport, SidecarNode, Source, VaultHandle, refresh_portfolio_with,
};
use obsyd_core::db::{Database, Portfolio, Prices, Usd, Wallets};
use obsyd_core::sidecar::{Sidecar, SidecarError};
use serde_json::{Value, json};

const T1: &str = "2026-11-19T10:00:00Z";
const T2: &str = "2026-11-19T11:00:00Z";
const T3: &str = "2026-11-19T12:00:00Z";

fn usd(raw: &str, decimals: u32) -> Usd {
    Usd {
        raw: raw.to_owned(),
        decimals,
    }
}

fn database(vault: &VaultHandle) -> Database {
    vault
        .call(|v| Ok(v.store_mut().database()))
        .0
        .expect("open")
}

fn ethereum_at(url: &str) -> Source {
    Source {
        name: "Ethereum".to_owned(),
        chain_id: 1,
        rpc_url: url.to_owned(),
        symbol: "ETH".to_owned(),
        history_url: None,
        last_data: None,
    }
}

/// The real sidecar, with the price source moved from DefiLlama to the local server.
fn redirected<'a>(
    sidecar: &'a Sidecar,
    url: &'a str,
) -> SidecarNode<impl Fn(&str, Value) -> Result<Value, SidecarError> + 'a> {
    let node = node_of(sidecar);
    SidecarNode(move |method: &str, mut params: Value| {
        if method == "prices.current" {
            assert_eq!(params["apiUrl"], PRICE_API);
            params["apiUrl"] = json!(url);
        }
        (node.0)(method, params)
    })
}

fn prices_of(db: &Database) -> Vec<(String, String, u32, Option<i64>, String)> {
    let all = Prices::new(db.clone()).all().expect("reads");
    all.into_iter()
        .map(|p| {
            (
                p.asset,
                p.usd_raw,
                p.usd_decimals,
                p.change_24h_bp,
                p.fetched_at,
            )
        })
        .collect()
}

fn row(
    asset: &str,
    raw: &str,
    decimals: u32,
    change: Option<i64>,
) -> (String, String, u32, Option<i64>, String) {
    (
        asset.to_owned(),
        raw.to_owned(),
        decimals,
        change,
        T1.to_owned(),
    )
}

#[test]
fn recorded_prices_value_the_portfolio_exactly_and_the_last_ones_stay() {
    let scratch = Scratch::new();
    let vault = opened_vault(&scratch);
    import_vector_wallets(&vault);
    let server = RecordedServer::start();
    let (sidecar, _) = tapped_sidecar();
    let node = redirected(&sidecar, &server.url);
    let sources = [ethereum_at(&server.url)];

    let report = refresh_portfolio_with(&vault, &node, &sources, None, T1)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, Vec::<String>::new());
    let db = database(&vault);
    assert_eq!(
        prices_of(&db),
        [
            row("DAI", "1", 0, Some(0)),
            row("ETH", "180621098", 5, Some(66)),
            row("LINK", "125", 9, None),
            row("USDC", "9998889110000001", 16, Some(-1)),
        ],
        "every price exactly as written, the change in basis points"
    );
    // 1.5 ETH × 1806.21098 + 2.5 USDC × 0.9998889110000001, and 7 LINK × 1.25e-7.
    let total = usd("271181619315250000025", 17);
    let portfolio = Portfolio::new(db.clone());
    let totals = portfolio.totals().expect("reads");
    assert_eq!(totals.total, Some(total.clone()));
    assert_eq!(totals.by_network, [("evm:1".to_owned(), total.clone())]);
    let first = Wallets::new(db.clone())
        .find("evm", WALLET)
        .expect("reads")
        .expect("stored");
    let mine = totals
        .by_wallet
        .iter()
        .find(|(id, _)| id == &first.id)
        .expect("valued");
    assert_eq!(mine.1, usd("271181619227750000025", 17));
    assert!(
        totals
            .by_wallet
            .iter()
            .any(|(_, value)| value == &usd("875", 9))
    );
    assert_eq!(portfolio.snapshots(None, 10).expect("reads")[0].usd, total);

    server.fail_prices();
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T2)
        .0
        .expect("refreshes");
    assert_eq!(report.failed, ["DefiLlama"]);
    assert!(
        prices_of(&db).iter().all(|p| p.4 == T1),
        "the last prices stay"
    );
    let latest = portfolio.snapshots(None, 10).expect("reads");
    assert_eq!(
        (latest.len(), latest[0].ts.as_str(), latest[0].usd.clone()),
        (2, T2, total.clone())
    );

    server.silence();
    let report = refresh_portfolio_with(&vault, &node, &sources, None, T3)
        .0
        .expect("refreshes");
    assert_eq!(
        report,
        RefreshReport {
            written: 0,
            failed: vec!["Ethereum".to_owned()]
        }
    );
    assert_eq!(
        portfolio.snapshots(None, 10).expect("reads").len(),
        2,
        "no snapshot without new data"
    );
    assert_eq!(portfolio.totals().expect("reads").total, Some(total));
}

/// By hand, once: `cargo test -p obsyd-core --test prices_flow -- --ignored`. DefiLlama is asked for every priced
/// asset through the real sidecar; each answer must be a price the core can read.
#[test]
#[ignore = "asks the public DefiLlama coins API"]
fn the_public_price_source_answers_every_priced_asset() {
    use obsyd_core::commands::{PriceNode, priced_assets};
    use obsyd_core::db::decimal::parse_decimal_text;
    let (sidecar, _) = tapped_sidecar();
    let node = node_of(&sidecar);
    let coins: Vec<String> = priced_assets().iter().map(|a| a.coin.clone()).collect();
    let quotes = node.prices(PRICE_API, &coins).expect("DefiLlama answers");
    assert_eq!(quotes.len(), coins.len(), "every listed asset has a price");
    for (coin, quote) in quotes {
        assert!(
            parse_decimal_text(&quote.price).is_some(),
            "{coin}: {}",
            quote.price
        );
    }
}
