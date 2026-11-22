//! The data of the default networks (N08, ADR 0040): every default network has a short token list and a priced
//! native coin, and one asset has one price — the coin of its first listing — whatever network holds it.

use std::collections::HashSet;

use super::priced_assets;
use crate::commands::{DEFAULT_SOURCES, tokens_of};
use crate::signer::evm::EvmAddress;

const ETH: &str = "coingecko:ethereum";
const USDC_ETHEREUM: &str = "ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

fn symbols(network_key: &str) -> Vec<&'static str> {
    tokens_of(network_key)
        .iter()
        .map(|t| t.symbol.as_str())
        .collect()
}

fn coin_of(network_key: &str, asset: &str) -> &'static str {
    &priced_assets()
        .iter()
        .find(|a| a.chain_key == network_key && a.asset == asset)
        .unwrap_or_else(|| panic!("{asset} on {network_key} has a price"))
        .coin
}

#[test]
fn every_default_network_reads_a_short_list_of_large_tokens() {
    let lists = [
        (
            "evm:56",
            vec!["USDT", "USDC", "WBNB", "ETH", "BTCB", "Cake", "DAI"],
        ),
        (
            "evm:42161",
            vec!["USDC", "USDT", "WETH", "WBTC", "DAI", "ARB", "LINK"],
        ),
        (
            "evm:10",
            vec!["USDC", "USDT", "WETH", "WBTC", "DAI", "OP", "LINK"],
        ),
        (
            "evm:8453",
            vec!["USDC", "USDT", "WETH", "cbBTC", "DAI", "AERO"],
        ),
    ];
    for (network, expected) in lists {
        assert_eq!(symbols(network), expected, "{network}");
    }
    for source in DEFAULT_SOURCES {
        let key = format!("evm:{}", source.chain_id);
        let tokens = tokens_of(&key);
        let unique: HashSet<&str> = tokens.iter().map(|t| t.symbol.as_str()).collect();
        assert_eq!(unique.len(), tokens.len(), "one row per asset on {key}");
        assert!(
            !unique.contains(source.symbol),
            "the native coin is no token"
        );
        for token in tokens {
            let parsed = EvmAddress::parse(&token.address).expect("an address");
            assert_eq!(parsed.to_string(), token.address, "EIP-55 on {key}");
            assert!(token.decimals == 6 || token.decimals == 8 || token.decimals == 18);
        }
    }
}

#[test]
fn every_default_network_prices_its_native_coin_and_every_listed_token() {
    for source in DEFAULT_SOURCES {
        let key = format!("evm:{}", source.chain_id);
        coin_of(&key, source.symbol);
        for token in tokens_of(&key) {
            coin_of(&key, &token.symbol);
        }
    }
    assert_eq!(coin_of("evm:56", "BNB"), "coingecko:binancecoin");
    for network in ["evm:42161", "evm:10", "evm:8453"] {
        assert_eq!(coin_of(network, "ETH"), ETH, "{network}");
    }
}

#[test]
fn an_asset_held_on_several_networks_has_the_price_of_its_first_listing() {
    for network in ["evm:56", "evm:42161", "evm:10", "evm:8453"] {
        assert_eq!(coin_of(network, "USDC"), USDC_ETHEREUM, "{network}");
    }
    assert_eq!(
        coin_of("evm:56", "ETH"),
        ETH,
        "Binance-Peg ETH is priced as ETH"
    );
    assert_eq!(
        coin_of("evm:42161", "ARB"),
        "arbitrum:0x912CE59144191C1204E64559FE8253a0e49E6548"
    );
    assert_eq!(
        coin_of("evm:10", "OP"),
        "optimism:0x4200000000000000000000000000000000000042"
    );
    let assets = priced_assets();
    for asset in assets {
        let first = assets
            .iter()
            .find(|a| a.asset == asset.asset)
            .expect("itself");
        assert_eq!(
            asset.coin, first.coin,
            "{} on {}",
            asset.asset, asset.chain_key
        );
    }
    let coins: HashSet<&str> = assets.iter().map(|a| a.coin.as_str()).collect();
    let names: HashSet<&str> = assets.iter().map(|a| a.asset.as_str()).collect();
    assert_eq!(coins.len(), names.len(), "one coin per asset");
    assert_eq!(names.len(), 24);
    assert_eq!(assets.len(), 51, "every (network, asset) pair is valued");
}

#[test]
fn solana_prices_its_coin_and_its_spl_list_by_their_first_listing() {
    assert_eq!(coin_of("solana", "SOL"), "coingecko:solana");
    assert_eq!(symbols("solana"), ["USDC", "USDT"]);
    assert_eq!(coin_of("solana", "USDC"), USDC_ETHEREUM);
    for token in tokens_of("solana") {
        let address = crate::signer::solana::SolanaAddress::parse(&token.address).expect("a mint");
        assert_eq!(address.to_string(), token.address);
        assert_eq!(token.decimals, 6);
    }
}

#[test]
fn bitcoin_is_priced_as_the_bitcoin_coin_and_has_no_tokens() {
    assert_eq!(coin_of("bitcoin", "BTC"), "coingecko:bitcoin");
    assert!(tokens_of("bitcoin").is_empty());
}

#[test]
fn ton_prices_its_coin_and_its_jetton_list_by_their_first_listing() {
    assert_eq!(coin_of("ton", "TON"), "coingecko:the-open-network");
    assert_eq!(symbols("ton"), ["USDT"]);
    assert_eq!(coin_of("ton", "USDT"), coin_of("evm:1", "USDT"));
    for token in tokens_of("ton") {
        let master = crate::signer::ton::TonAddress::parse(&token.address).expect("a master");
        assert_eq!(master.bounceable(), token.address, "written bounceable");
    }
}

#[test]
fn the_cosmos_hub_is_priced_as_the_cosmos_coin_and_has_no_tokens() {
    assert_eq!(coin_of("cosmos", "ATOM"), "coingecko:cosmos");
    assert!(tokens_of("cosmos").is_empty());
}

#[test]
fn sui_prices_its_coin_and_its_coin_list_by_their_first_listing() {
    assert_eq!(coin_of("sui", "SUI"), "coingecko:sui");
    assert_eq!(symbols("sui"), ["USDC"]);
    assert_eq!(coin_of("sui", "USDC"), coin_of("evm:1", "USDC"));
    for token in tokens_of("sui") {
        let (package, _) = token.address.split_once("::").expect("a coin type");
        let address = crate::signer::sui::SuiAddress::parse(package).expect("a package");
        assert_eq!(address.to_string(), package, "the long form");
    }
}
