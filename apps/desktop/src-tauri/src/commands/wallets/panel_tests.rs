//! The panel of one wallet behind `wallet_panel` (W02, ADR 0043): its tokens over every network with the name of
//! the network, its history newest first; a held token at zero is hidden, the native coin never is.

use super::panel::panel_with;
use super::panel::{PanelToken, PanelTx, TokenAmount, TxDirection, TxStatus};
use super::{ChainKey, GenerateWallets, UsdAmount, WalletError};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{
    BalanceUpdate, Balances, Fee, NewTransaction, Portfolio, PriceUpdate, Prices, Transactions,
};
use crate::db::{TxDirection as DbDirection, TxStatus as DbStatus};

const AT: &str = "2026-11-20T10:00:00Z";
const ONE_AND_HALF: &str = "1500000000000000000";

fn amount(raw: &str, decimals: u32) -> TokenAmount {
    TokenAmount {
        raw: raw.to_owned(),
        decimals,
    }
}

fn held(wallet_id: &str, chain: &str, asset: &str, raw: &str, decimals: u32) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: chain.to_owned(),
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals,
        keep_zero: true,
    }
}

fn sent(wallet_id: &str, hash: &str, ts: &str, status: DbStatus) -> NewTransaction {
    NewTransaction {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        hash: hash.to_owned(),
        direction: DbDirection::Out,
        asset: "ETH".to_owned(),
        amount_raw: "400000000000000000".to_owned(),
        decimals: 18,
        fee: Some(Fee {
            raw: "21000000000000".to_owned(),
            decimals: 18,
        }),
        status,
        ts: ts.to_owned(),
    }
}

fn one_wallet(fixture: &Fixture) -> String {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let (made, _) = fixture.call(|v| Ok(super::generate_with(v, &request)));
    made.expect("runs").expect("generates").remove(0).id
}

/// 1.5 ETH on Ethereum at $2000, 0 BNB on BSC, a USDC on Ethereum that went to zero; two transactions.
fn fill(fixture: &Fixture, id: &str) {
    let (done, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let rows = [
            held(id, "evm:1", "ETH", ONE_AND_HALF, 18),
            held(id, "evm:56", "BNB", "0", 18),
            held(id, "evm:1", "USDC", "0", 6),
        ];
        Balances::new(database.clone())
            .write(&rows, AT)
            .expect("balances");
        let price = PriceUpdate {
            asset: "ETH".to_owned(),
            usd_raw: "200000".to_owned(),
            usd_decimals: 2,
            change_24h_bp: None,
        };
        Prices::new(database.clone())
            .write(&[price], AT)
            .expect("price");
        Portfolio::new(database.clone())
            .revalue(&[("evm:1".to_owned(), "ETH".to_owned())])
            .expect("values");
        let entries = [
            sent(id, "0xaa", "2026-11-12T22:05:00Z", DbStatus::Failed),
            sent(id, "0xbb", "2026-11-13T19:12:00Z", DbStatus::Confirmed),
        ];
        Ok(Transactions::new(database).write(&entries))
    });
    done.expect("runs").expect("writes history");
}

#[test]
fn reads_the_tokens_of_every_network_with_names_and_hides_a_token_at_zero() {
    let fixture = opened();
    let id = one_wallet(&fixture);
    fill(&fixture, &id);

    let (panel, _) = fixture.call(|v| Ok(panel_with(v, &id)));
    let tokens = panel.expect("runs").expect("reads").tokens;
    let eth = PanelToken {
        network: "evm:1".to_owned(),
        network_name: "Ethereum".to_owned(),
        asset: "ETH".to_owned(),
        amount: amount(ONE_AND_HALF, 18),
        price: Some(UsdAmount {
            raw: "200000".to_owned(),
            decimals: 2,
        }),
        usd: Some(UsdAmount {
            raw: "3000".to_owned(),
            decimals: 0,
        }),
        found: None,
    };
    let bnb = PanelToken {
        network: "evm:56".to_owned(),
        network_name: "BSC".to_owned(),
        asset: "BNB".to_owned(),
        amount: amount("0", 18),
        price: None,
        usd: None,
        found: None,
    };
    assert_eq!(tokens, vec![eth, bnb]);
}

#[test]
fn reads_the_history_newest_first() {
    let fixture = opened();
    let id = one_wallet(&fixture);
    fill(&fixture, &id);

    let (panel, _) = fixture.call(|v| Ok(panel_with(v, &id)));
    let history = panel.expect("runs").expect("reads").history;
    let first = PanelTx {
        network: "evm:1".to_owned(),
        network_name: "Ethereum".to_owned(),
        hash: "0xbb".to_owned(),
        at: "2026-11-13T19:12:00Z".to_owned(),
        direction: TxDirection::Out,
        asset: "ETH".to_owned(),
        amount: amount("400000000000000000", 18),
        fee: Some(amount("21000000000000", 18)),
        status: TxStatus::Confirmed,
    };
    assert_eq!(history.len(), 2);
    assert_eq!(history[0], first);
    assert_eq!(
        (history[1].hash.as_str(), history[1].status),
        ("0xaa", TxStatus::Failed)
    );
}

#[test]
fn a_fee_keeps_the_decimals_of_its_own_coin() {
    let fixture = opened();
    let id = one_wallet(&fixture);
    let mut row = sent(
        &id,
        &"ab".repeat(32),
        "2026-11-21T10:00:00Z",
        DbStatus::Confirmed,
    );
    row.chain_key = "bitcoin".to_owned();
    row.asset = "BTC".to_owned();
    row.decimals = 8;
    row.fee = Some(Fee {
        raw: "141".to_owned(),
        decimals: 8,
    });
    let (written, _) =
        fixture.call(|v| Ok(Transactions::new(v.store_mut().database()).write(&[row])));
    written.expect("runs").expect("writes");
    let (panel, _) = fixture.call(|v| Ok(panel_with(v, &id)));
    let history = panel.expect("runs").expect("reads").history;
    assert_eq!(history[0].fee, Some(amount("141", 8)));
    assert_eq!(history[0].network_name, "Bitcoin");
}

#[test]
fn a_wallet_never_read_has_an_empty_panel() {
    let fixture = opened();
    let id = one_wallet(&fixture);
    let (panel, _) = fixture.call(|v| Ok(panel_with(v, &id)));
    let panel = panel.expect("runs").expect("reads");
    assert!(panel.tokens.is_empty() && panel.history.is_empty());
}

#[test]
fn an_unknown_wallet_is_refused() {
    let fixture = opened();
    let unknown = "00000000-0000-0000-0000-000000000000";
    let (panel, _) = fixture.call(|v| Ok(panel_with(v, unknown)));
    assert_eq!(panel.expect("runs"), Err(WalletError::UnknownWallet));
}

#[test]
fn a_locked_vault_reads_nothing() {
    let fixture = opened();
    let id = one_wallet(&fixture);
    let (locked, _) = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    locked.expect("locks");
    let (panel, _) = fixture.call(|v| Ok(panel_with(v, &id)));
    assert_eq!(panel.expect("runs"), Err(WalletError::Locked));
}
