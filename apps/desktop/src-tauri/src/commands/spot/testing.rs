//! A bench for the spot flows: an unlocked vault with Binance accounts (a main one and a sub-account) and their
//! stored balances, and a stand-in exchange that asks the run's gate before it "places" an order — so a test fails
//! when the core would not sign what the flow sends.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use zeroize::Zeroizing;

use super::SpotError;
use super::math::parse;
use super::node::{MarketRules, SpotNode, SpotOrderCall};
use crate::commands::connect_exchange_with;
use crate::commands::exchanges::ConnectExchange;
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{
    Database, ExchangeAsset, ExchangeBalances, ExchangeKind, Exchanges, NewExchangeAccount,
};
use crate::runs::RunBook;
use crate::signer::exchange::{Decimal, OrderAmount, OrderKind, OrderSpec, Side};

pub const T0: u64 = 1_795_000_000_000;

pub struct Bench {
    pub vault: Fixture,
    pub database: Database,
    pub book: Arc<RunBook>,
    pub main: String,
    pub sub: String,
}

fn rules(min_qty: &str, step: &str, last: &str) -> MarketRules {
    let a = |text: &str| parse(text).expect("plain");
    MarketRules {
        min_qty: a(min_qty),
        qty_step: a(step),
        min_notional: a("5"),
        price_step: a("0.0001"),
        last: a(last),
    }
}

impl Bench {
    pub fn new() -> Self {
        let vault = opened();
        let request = ConnectExchange {
            exchange: "binance".to_owned(),
            label: "Main".to_owned(),
            api_key: "fictional-key".to_owned(),
            secret: Zeroizing::new("fictional-secret".to_owned()),
            passphrase: None,
        };
        let main = connect_exchange_with(&vault, request).0.expect("connects");
        let database = vault
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        let sub = Exchanges::new(database.clone())
            .add_account(NewExchangeAccount {
                exchange: "binance".to_owned(),
                kind: ExchangeKind::Sub,
                parent_id: Some(main.clone()),
                label: "Farm 014 deposit".to_owned(),
                external_id: Some("48211502".to_owned()),
                secret_id: None,
                permissions: String::new(),
            })
            .expect("adds a sub-account");
        let bench = Self {
            vault,
            database,
            book: Arc::new(RunBook::default()),
            main,
            sub,
        };
        bench.hold(
            &bench.main,
            &[
                ("ARB", "1000.55"),
                ("OP", "3"),
                ("USDT", "500"),
                ("DUST", "0.5"),
            ],
        );
        bench.hold(
            &bench.sub,
            &[("ARB", "500"), ("OP", "1840"), ("TIA", "612.4")],
        );
        bench
    }

    pub fn hold(&self, account: &str, assets: &[(&str, &str)]) {
        let assets: Vec<ExchangeAsset> = assets
            .iter()
            .map(|(symbol, free)| ExchangeAsset::parse(symbol, free, "0").expect("amount"))
            .collect();
        ExchangeBalances::new(self.database.clone())
            .replace(account, &assets, "2026-11-23T10:00:00Z")
            .expect("writes");
    }

    pub fn node(&self) -> Exchange {
        Exchange {
            book: Arc::clone(&self.book),
            database: self.database.clone(),
            rules: BTreeMap::from([
                ("ARBUSDT", rules("0.1", "0.1", "0.82")),
                ("OPUSDT", rules("0.01", "0.01", "1.95")),
                ("TIAUSDT", rules("0.01", "0.01", "5.12")),
                ("DUSTUSDT", rules("1", "1", "0.01")),
            ]),
            rejects: Vec::new(),
            placed: Mutex::new(Vec::new()),
            filled: true,
        }
    }
}

/// The stand-in exchange.
pub struct Exchange {
    book: Arc<RunBook>,
    database: Database,
    rules: BTreeMap<&'static str, MarketRules>,
    /// Symbols whose orders the exchange refuses.
    pub rejects: Vec<&'static str>,
    pub placed: Mutex<Vec<SpotOrderCall>>,
    pub filled: bool,
}

fn spec_of(call: &SpotOrderCall) -> OrderSpec {
    let amount = Decimal::parse(&call.amount).expect("amount");
    OrderSpec {
        symbol: call.symbol.clone(),
        side: if call.side == "buy" {
            Side::Buy
        } else {
            Side::Sell
        },
        kind: if call.kind == "limit" {
            OrderKind::Limit
        } else {
            OrderKind::Market
        },
        amount: if call.symbol == "ARB_USDT" && call.side == "buy" && call.kind == "market" {
            OrderAmount::Quote(amount)
        } else {
            OrderAmount::Base(amount)
        },
        price: call
            .price
            .as_deref()
            .map(|p| Decimal::parse(p).expect("price")),
    }
}

impl SpotNode for Exchange {
    fn market(
        &self,
        _: crate::signer::exchange::ExchangeId,
        symbol: &str,
    ) -> Result<MarketRules, SpotError> {
        self.rules.get(symbol).cloned().ok_or(SpotError::Rejected)
    }

    fn order(&self, call: &SpotOrderCall) -> Result<bool, SpotError> {
        self.book
            .admit_order(
                &self.database,
                &call.run,
                &call.account,
                call.exchange,
                &spec_of(call),
                T0,
            )
            .map_err(|_| SpotError::Refused)?;
        self.placed.lock().expect("placed").push(call.clone());
        if self.rejects.contains(&call.symbol.as_str()) {
            return Err(SpotError::Rejected);
        }
        Ok(self.filled)
    }
}
