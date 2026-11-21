//! The dashboard reads (D03, ADR 0049): no history gives an empty answer, offline the last values come with their
//! time, the period names map onto the reference grid, nothing is read while the vault is locked.

use super::{
    AssetQuote, ChartPeriod, ChartPoint, ChartRequest, PortfolioChart, PortfolioError, chart_with,
    quotes_with,
};
use crate::commands::UsdAmount;
use crate::commands::test_fixture::{Fixture, handle, opened};
use crate::db::{
    BalanceUpdate, Balances, NewWallet, Portfolio, PriceUpdate, Prices, WalletOrigin, Wallets,
};

/// Two days before `NOW`: the last refresh that read anything.
const THEN: &str = "2026-11-19T12:00:00Z";
const NOW: &str = "2026-11-21T12:00:00Z";

fn usd(raw: &str, decimals: u32) -> UsdAmount {
    UsdAmount {
        raw: raw.to_owned(),
        decimals,
    }
}

fn request(network: Option<&str>, period: ChartPeriod) -> ChartRequest {
    ChartRequest {
        network: network.map(str::to_owned),
        period,
    }
}

/// One wallet holding 2 ETH at $3412.80 (+1.20 %), valued and snapshotted at `THEN`.
fn refreshed_then(fixture: &Fixture) {
    let (done, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let wallet = Wallets::new(database.clone()).insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: "0x00000000000000000000000000000000000000a1".to_owned(),
            secret_id: crate::db::test_support::add_secret(&database),
            origin: WalletOrigin::Generated,
            label: String::new(),
        });
        let row = BalanceUpdate {
            wallet_id: wallet.expect("adds a wallet"),
            chain_key: "evm:1".to_owned(),
            asset: "ETH".to_owned(),
            amount_raw: "2".to_owned(),
            decimals: 0,
            keep_zero: true,
        };
        Balances::new(database.clone())
            .write(&[row], THEN)
            .expect("writes");
        let price = PriceUpdate {
            asset: "ETH".to_owned(),
            usd_raw: "341280".to_owned(),
            usd_decimals: 2,
            change_24h_bp: Some(120),
        };
        Prices::new(database.clone())
            .write(&[price], THEN)
            .expect("prices");
        let portfolio = Portfolio::new(database);
        portfolio
            .revalue(&[("evm:1".to_owned(), "ETH".to_owned())])
            .expect("values");
        Ok(portfolio.write_snapshot(THEN))
    });
    assert_eq!(done.expect("runs"), Ok(2));
}

#[test]
fn no_history_gives_an_empty_answer_not_zeros() {
    let fixture = opened();
    let (chart, _) = fixture.call(|v| Ok(chart_with(v, &request(None, ChartPeriod::Day), NOW)));
    let empty = PortfolioChart {
        points: vec![],
        latest: None,
    };
    assert_eq!(chart.expect("runs"), Ok(empty));
    let (quotes, _) = fixture.call(|v| Ok(quotes_with(v)));
    assert_eq!(quotes.expect("runs"), Ok(vec![]));
}

#[test]
fn offline_the_last_values_come_with_their_time() {
    let fixture = opened();
    refreshed_then(&fixture);
    let saved = ChartPoint {
        ts: THEN.to_owned(),
        usd: usd("68256", 1),
    };
    // Nothing was read for two days: the day has no point, the latest value keeps its time.
    let (day, _) = fixture.call(|v| Ok(chart_with(v, &request(None, ChartPeriod::Day), NOW)));
    let day = day.expect("runs").expect("reads");
    assert_eq!((day.points.len(), day.latest.as_ref()), (0, Some(&saved)));
    let (week, _) =
        fixture.call(|v| Ok(chart_with(v, &request(Some("evm"), ChartPeriod::Week), NOW)));
    let week = week.expect("runs").expect("reads");
    assert_eq!(week.points, vec![saved.clone()]);
    let (quotes, _) = fixture.call(|v| Ok(quotes_with(v)));
    let eth = AssetQuote {
        asset: "ETH".to_owned(),
        price: usd("341280", 2),
        change_24h_bp: Some(120),
        fetched_at: THEN.to_owned(),
    };
    assert_eq!(quotes.expect("runs"), Ok(vec![eth]));
}

#[test]
fn the_periods_are_the_reference_grid() {
    let grids: Vec<(u32, u32)> = [
        ChartPeriod::Day,
        ChartPeriod::Week,
        ChartPeriod::Month,
        ChartPeriod::Quarter,
    ]
    .iter()
    .map(|period| {
        let grid = period.grid();
        (grid.buckets, grid.step_secs)
    })
    .collect();
    assert_eq!(
        grids,
        [(24, 3600), (28, 21_600), (30, 86_400), (45, 172_800)]
    );
    let names: Vec<ChartPeriod> =
        serde_json::from_str(r#"["24h", "7d", "30d", "90d"]"#).expect("parses");
    assert_eq!(names[1], ChartPeriod::Week);
    assert_eq!(names[3], ChartPeriod::Quarter);
}

#[test]
fn nothing_is_read_while_the_vault_is_locked() {
    let fixture = handle();
    let (chart, _) = fixture.call(|v| Ok(chart_with(v, &request(None, ChartPeriod::Day), NOW)));
    assert_eq!(chart.expect("runs"), Err(PortfolioError::Locked));
    let (quotes, _) = fixture.call(|v| Ok(quotes_with(v)));
    assert_eq!(quotes.expect("runs"), Err(PortfolioError::Locked));
}

#[test]
fn a_change_beyond_the_window_type_is_left_out_not_cut() {
    let fixture = opened();
    refreshed_then(&fixture);
    let (written, _) = fixture.call(|v| {
        let update = PriceUpdate {
            asset: "ETH".to_owned(),
            usd_raw: "341280".to_owned(),
            usd_decimals: 2,
            change_24h_bp: Some(3_000_000_000),
        };
        Ok(Prices::new(v.store_mut().database()).write(&[update], NOW))
    });
    assert_eq!(written.expect("runs"), Ok(1));
    let (quotes, _) = fixture.call(|v| Ok(quotes_with(v)));
    let quotes = quotes.expect("runs").expect("reads");
    assert_eq!(
        (quotes[0].change_24h_bp, quotes[0].fetched_at.as_str()),
        (None, NOW)
    );
}
