//! The wallet list behind `list_wallets` (W01, ADR 0041): public data, the profile name, the exact value and
//! the time of the data; nothing while the vault is locked.

use super::list::list_with;
use super::{ChainKey, GenerateWallets, UsdAmount, WalletError};
use crate::commands::test_fixture::{handle, opened};
use crate::db::{BalanceUpdate, Balances, Portfolio, PriceUpdate, Prices};

const AT: &str = "2026-11-19T11:00:00Z";

/// Values a wallet at 2 ETH × $1234.56, read at `AT`.
fn value_two_eth(fixture: &crate::commands::test_fixture::Fixture, wallet_id: &str) {
    let (written, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let update = BalanceUpdate {
            wallet_id: wallet_id.to_owned(),
            chain_key: "evm:1".to_owned(),
            asset: "ETH".to_owned(),
            amount_raw: "2000000000000000000".to_owned(),
            decimals: 18,
            keep_zero: true,
        };
        Balances::new(database.clone())
            .write(&[update], AT)
            .expect("writes");
        let price = PriceUpdate {
            asset: "ETH".to_owned(),
            usd_raw: "123456".to_owned(),
            usd_decimals: 2,
            change_24h_bp: None,
        };
        Prices::new(database.clone())
            .write(&[price], AT)
            .expect("prices");
        let pair = [("evm:1".to_owned(), "ETH".to_owned())];
        Ok(Portfolio::new(database).revalue(&pair))
    });
    written.expect("runs").expect("values");
}

#[test]
fn lists_generated_wallets_with_their_value_and_time() {
    let fixture = opened();
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 2,
    };
    let (made, _) = fixture.call(|v| Ok(super::generate_with(v, &request)));
    let made = made.expect("runs").expect("generates");
    value_two_eth(&fixture, &made[0].id);

    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    let list = list.expect("runs").expect("lists");
    assert_eq!(list.len(), 2);
    let first = &list[0];
    assert_eq!(
        (first.id.as_str(), first.chain.as_str()),
        (made[0].id.as_str(), "evm")
    );
    assert_eq!(first.address, made[0].address);
    assert_eq!((first.label.as_str(), first.profile.as_deref()), ("", None));
    assert_eq!(
        first.usd,
        Some(UsdAmount {
            raw: "246912".to_owned(),
            decimals: 2
        })
    );
    assert_eq!(first.updated_at.as_deref(), Some(AT));
    assert_eq!(
        (list[1].usd.as_ref(), list[1].updated_at.as_ref()),
        (None, None)
    );
}

#[test]
fn a_locked_vault_lists_nothing() {
    let fixture = opened();
    let (locked, _) = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    locked.expect("locks");
    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(list.expect("runs"), Err(WalletError::Locked));
}

#[test]
fn a_vault_not_made_yet_lists_nothing() {
    let fixture = handle();
    let (list, _) = fixture.call(|v| Ok(list_with(v)));
    assert_eq!(list.expect("runs"), Err(WalletError::Locked));
}
