//! The cells of the wallets file as the reference writes them (W08, ADR 0050): the network as its family label,
//! the balances under the name of each network (the defaults in the reference order, then own networks), the
//! native coin first; a key the core does not know stays under the key itself, at the end.

use super::shape::{Networks, balances_cell, family_label};

fn networks() -> Networks {
    Networks::new(vec![
        ("evm:1".to_owned(), "Ethereum".to_owned(), "ETH".to_owned()),
        ("evm:56".to_owned(), "BSC".to_owned(), "BNB".to_owned()),
        (
            "evm:42161".to_owned(),
            "Arbitrum".to_owned(),
            "ETH".to_owned(),
        ),
        (
            "evm:31337".to_owned(),
            "Fictional Local".to_owned(),
            "FICT".to_owned(),
        ),
    ])
}

#[test]
fn a_family_reads_as_the_reference_labels_it() {
    assert_eq!(family_label("evm"), "EVM");
    assert_eq!(family_label("bitcoin"), "BTC");
    assert_eq!(family_label("cosmos"), "ATOM");
    assert_eq!(family_label("something"), "something");
}

#[test]
fn balances_go_under_each_network_name_in_the_source_order_native_first() {
    let raw = "evm:1 ETH 1.5\nevm:1 USDC 2060\nevm:31337 FICT 3\nevm:42161 ARB 1980.2\n\
               evm:42161 ETH 0.25\nevm:42161 USDC 12\nevm:999 FOO 7";
    assert_eq!(
        balances_cell(raw, &networks()),
        "Ethereum\nETH 1.5\nUSDC 2060\nArbitrum\nETH 0.25\nARB 1980.2\nUSDC 12\n\
         Fictional Local\nFICT 3\nevm:999\nFOO 7"
    );
}

#[test]
fn an_empty_cell_stays_empty() {
    assert_eq!(balances_cell("", &networks()), "");
}
