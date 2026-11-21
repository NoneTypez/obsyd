//! The wallets file on a real export (W08): section 4 of the reference test `tools/p2/csv.test.mjs` moved to the
//! core, which writes the file. The header follows the data set, the balances cell is quoted and starts with a
//! network name, the key column comes only when asked and confirmed, quotes are doubled, no key leaves the file.
//! The preview gives the same open cells as the file.

use super::run::preview_with;
use super::test_seed::{KEY, choice, export, place, seeded};
use super::types::ExportRequest;
use crate::commands::test_fixture::Fixture;
use crate::db::{BalanceUpdate, Balances, ExportSet, NewWallet, WalletOrigin, Wallets};

const PASSWORD: &str = crate::commands::test_fixture::PASSWORD;
const AT: &str = "2026-11-21T10:00:00Z";

/// The seeded wallet becomes an EVM wallet `My "main", farm` holding ETH and USDC on Ethereum and ETH on Arbitrum.
fn with_balances(fixture: &Fixture) {
    let (done, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let wallets = Wallets::new(database.clone());
        let seeded = wallets.list().expect("lists").remove(0);
        // The same key under an EVM wallet with a label that needs quoting.
        wallets.delete(&seeded.id).expect("deletes the row");
        let id = wallets
            .insert(NewWallet {
                profile_id: None,
                chain_key: "evm".to_owned(),
                address: "0xfeed".to_owned(),
                secret_id: seeded.secret_id,
                origin: WalletOrigin::Generated,
                label: "My \"main\", farm".to_owned(),
            })
            .expect("inserts");
        let held = |chain: &str, asset: &str, raw: &str| BalanceUpdate {
            wallet_id: id.clone(),
            chain_key: chain.to_owned(),
            asset: asset.to_owned(),
            amount_raw: raw.to_owned(),
            decimals: 2,
            keep_zero: true,
        };
        let rows = [
            held("evm:1", "ETH", "150"),
            held("evm:1", "USDC", "206000"),
            held("evm:42161", "ETH", "25"),
        ];
        Ok(Balances::new(database).write(&rows, AT).map(|_| ()))
    });
    done.expect("runs").expect("writes balances");
}

fn request(columns: &[&str]) -> ExportRequest {
    ExportRequest {
        sets: vec![choice(ExportSet::Wallets, Some(columns))],
    }
}

fn read(fixture: &Fixture, columns: &[&str], secret: bool) -> String {
    let file = fixture.dir().join(format!("{}.csv", columns.join("-")));
    let (password, word) = if secret {
        (Some(PASSWORD), Some("EXPORT"))
    } else {
        (None, None)
    };
    let (result, _) = export(
        fixture,
        &place(&file, false),
        &request(columns),
        password,
        word,
    );
    result.expect("exports");
    std::fs::read_to_string(&file).expect("the file is written")
}

#[test]
fn the_wallet_file_follows_the_reference() {
    let fixture = seeded();
    with_balances(&fixture);
    let text = read(
        &fixture,
        &["address", "network", "label", "balances"],
        false,
    );
    let lines: Vec<&str> = text.trim_start_matches('\u{feff}').split("\r\n").collect();
    assert_eq!(
        lines[0], "address,network,label,balances",
        "header in the data set order"
    );
    assert_eq!(
        lines[1],
        "0xfeed,EVM,\"My \"\"main\"\", farm\",\"Ethereum\nETH 1.5\nUSDC 2060\nArbitrum\nETH 0.25\"",
        "the family label, doubled quotes and the quoted balances cell under network names"
    );
    let open = read(&fixture, &["address", "balances"], false);
    assert!(!open.contains(KEY), "no key column unless asked");
    let keyed = read(&fixture, &["address", "private_key"], true);
    assert!(
        keyed.contains(&format!("0xfeed,{KEY}")),
        "the key column carries the key"
    );
}

#[test]
fn the_preview_shows_the_same_open_cells_as_the_file() {
    let fixture = seeded();
    with_balances(&fixture);
    let (preview, _) = fixture.call(|v| {
        Ok(preview_with(
            v,
            &request(&["network", "balances", "private_key"]),
        ))
    });
    let preview = preview.expect("runs").expect("previews");
    assert_eq!(
        preview[0].rows[0],
        vec![
            Some("EVM".to_owned()),
            Some("Ethereum\nETH 1.5\nUSDC 2060\nArbitrum\nETH 0.25".to_owned()),
            None,
        ]
    );
}
