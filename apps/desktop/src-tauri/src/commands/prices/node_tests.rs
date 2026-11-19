//! The sidecar's `prices.current` reply as the core reads it (D01, ADR 0039).

use serde_json::json;

use super::Quote;
use super::node::prices_reply;
use crate::commands::NodeError;

fn coins() -> Vec<String> {
    vec![
        "coingecko:ethereum".to_owned(),
        "ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48".to_owned(),
    ]
}

#[test]
fn asked_coins_come_back_as_text_and_others_are_dropped() {
    let reply = json!({ "prices": {
        "coingecko:ethereum": { "price": "1806.21098", "change24h": "0.65" },
        "coingecko:bitcoin": { "price": "1", "change24h": null }
    }});
    assert_eq!(
        prices_reply(&reply, &coins()),
        Ok(vec![(
            "coingecko:ethereum".to_owned(),
            Quote {
                price: "1806.21098".to_owned(),
                change_24h: Some("0.65".to_owned())
            }
        )])
    );
}

#[test]
fn a_reply_of_another_shape_is_a_network_failure() {
    for reply in [
        json!({}),
        json!({ "prices": [] }),
        json!({ "prices": { "coingecko:ethereum": { "price": 1806.2 } } }),
        json!({ "prices": { "coingecko:ethereum": { "price": "1", "change24h": 0.5 } } }),
    ] {
        assert_eq!(
            prices_reply(&reply, &coins()),
            Err(NodeError::Network),
            "{reply}"
        );
    }
}
