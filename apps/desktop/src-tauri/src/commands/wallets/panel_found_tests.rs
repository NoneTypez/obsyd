//! The found tokens in the panel (W11, ADR 0103): a shown found token carries its name for the menu and whether the
//! person showed it; the hidden ones — by the spam rule or by the person — are listed apart, a zero among them never.

use super::panel::panel_with;
use super::panel::{FoundMark, HiddenToken, TokenAmount};
use super::{ChainKey, GenerateWallets};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{BalanceUpdate, Balances, FoundTokens, TokenMeta};

const AT: &str = "2026-12-03T10:00:00Z";
const ALICE: &str = "0x00000000000000000000000000000000000A11CE";
const BOB: &str = "0x0000000000000000000000000000000000000B0B";
const CAROL: &str = "0x00000000000000000000000000000000000CA201";
const DAVE: &str = "0x0000000000000000000000000000000000000DA0";

fn wallet(fixture: &Fixture) -> String {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count: 1,
    };
    let (made, _) = fixture.call(|v| Ok(super::generate_with(v, &request)));
    made.expect("runs").expect("generates").remove(0).id
}

fn meta(token: &str, symbol: &str) -> TokenMeta {
    TokenMeta {
        chain_key: "evm:1".to_owned(),
        token: token.to_owned(),
        symbol: Some(symbol.to_owned()),
        decimals: 6,
        program: None,
    }
}

fn held(wallet_id: &str, asset: &str, raw: &str, decimals: u32) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet_id.to_owned(),
        chain_key: "evm:1".to_owned(),
        asset: asset.to_owned(),
        amount_raw: raw.to_owned(),
        decimals,
        keep_zero: true,
    }
}

/// ETH; ALICE left to the rule (no price, never sent: spam); BOB shown by the person; CAROL hidden by the person;
/// DAVE hidden at zero.
fn fill(fixture: &Fixture, id: &str) {
    let (done, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let found = FoundTokens::new(database.clone());
        let metas = [
            meta(ALICE, "ALICE"),
            meta(BOB, "BOB"),
            meta(CAROL, "CAROL"),
            meta(DAVE, "DAVE"),
        ];
        found.put_meta(&metas, AT).expect("describes");
        found.set_hidden("evm:1", BOB, Some(false)).expect("shows");
        found.set_hidden("evm:1", CAROL, Some(true)).expect("hides");
        let rows = [
            held(id, "ETH", "1000000000000000000", 18),
            held(id, ALICE, "5000000", 6),
            held(id, BOB, "7000000", 6),
            held(id, CAROL, "9000000", 6),
            held(id, DAVE, "0", 6),
        ];
        Ok(Balances::new(database).write(&rows, AT))
    });
    done.expect("runs").expect("writes");
}

#[test]
fn a_shown_found_token_is_marked_and_the_hidden_ones_are_listed_apart() {
    let fixture = opened();
    let id = wallet(&fixture);
    fill(&fixture, &id);
    let (panel, _) = fixture.call(|v| Ok(panel_with(v, &id)));
    let panel = panel.expect("runs").expect("reads");
    let shown: Vec<(&str, Option<&FoundMark>)> = panel
        .tokens
        .iter()
        .map(|t| (t.asset.as_str(), t.found.as_ref()))
        .collect();
    let bob = FoundMark {
        token: BOB.to_owned(),
        shown_by_you: true,
    };
    assert_eq!(shown, [("BOB", Some(&bob)), ("ETH", None)]);
    let hidden = |token: &str, asset: &str, raw: &str, by_you| HiddenToken {
        network: "evm:1".to_owned(),
        network_name: "Ethereum".to_owned(),
        token: token.to_owned(),
        asset: asset.to_owned(),
        amount: TokenAmount {
            raw: raw.to_owned(),
            decimals: 6,
        },
        by_you,
    };
    assert_eq!(
        panel.hidden,
        [
            hidden(ALICE, "ALICE", "5000000", false),
            hidden(CAROL, "CAROL", "9000000", true)
        ]
    );
}
