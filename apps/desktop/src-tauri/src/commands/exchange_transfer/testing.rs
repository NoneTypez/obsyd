//! A bench for the transfer flows: an unlocked vault with Binance accounts (a main one whose key may withdraw
//! and a sub-account whose key may not), their stored balances, wallets with balances and deposit addresses,
//! and a stand-in exchange that asks the run's gate before it "takes" a withdrawal — so a test fails when the
//! core would not sign what the flow sends. All addresses are fictional.

use std::sync::Mutex;

use super::node::{WithdrawCall, WithdrawNode};
use super::{ExchangeTransferError, TransferDirection, TransferScope};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::test_support::add_secret;
use crate::db::{
    AddressSource, BalanceUpdate, Balances, Binding, Database, DepositAddresses, ExchangeAsset,
    ExchangeBalances, ExchangeKind, Exchanges, NewAddress, NewExchangeAccount, NewWallet,
    WalletOrigin, Wallets,
};
use crate::runs::RunBook;
use crate::signer::exchange::{Decimal, ExchangeId, WithdrawSpec};

pub const T0: u64 = 1_795_000_000_000;
pub const ETHEREUM: &str = "evm:1";
pub const ARBITRUM: &str = "evm:42161";

/// EIP-55 addresses of the standard's own examples.
pub const ADDRESSES: [&str; 3] = [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
];
pub const SOLANA: &str = "E0603FictionaLSoLanaAddressXXXXXXXXXXXXXXXXX";

pub struct Bench {
    pub fixture: Fixture,
    pub database: Database,
    pub book: RunBook,
    pub main: String,
    pub sub: String,
    /// Three EVM wallets: the first two have a deposit address on Binance, the third has none.
    pub wallets: [String; 3],
    /// A Solana wallet with a deposit address on Binance.
    pub sol: String,
}

pub fn account(database: &Database, exchange: &str, parent: Option<&str>, rights: &str) -> String {
    Exchanges::new(database.clone())
        .add_account(NewExchangeAccount {
            exchange: exchange.to_owned(),
            kind: if parent.is_some() {
                ExchangeKind::Sub
            } else {
                ExchangeKind::Main
            },
            parent_id: parent.map(str::to_owned),
            label: if parent.is_some() {
                "Farm 014 deposit"
            } else {
                "Main account"
            }
            .to_owned(),
            external_id: parent.map(|_| "48211502".to_owned()),
            secret_id: Some(add_secret(database)),
            permissions: rights.to_owned(),
        })
        .expect("adds an account")
}

fn wallet(database: &Database, chain: &str, address: &str, label: &str) -> String {
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: chain.to_owned(),
            address: address.to_owned(),
            secret_id: add_secret(database),
            origin: WalletOrigin::Generated,
            label: label.to_owned(),
        })
        .expect("adds a wallet")
}

/// `amount` in base units of `decimals`.
pub fn units(amount: &str, decimals: u32) -> String {
    let (whole, fraction) = amount.split_once('.').unwrap_or((amount, ""));
    let padding = "0".repeat(decimals as usize - fraction.len());
    let digits = format!("{whole}{fraction}{padding}");
    let digits = digits.trim_start_matches('0');
    if digits.is_empty() { "0" } else { digits }.to_owned()
}

impl Bench {
    pub fn new() -> Self {
        let fixture = opened();
        let database = fixture
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        let main = account(&database, "binance", None, "read,spot,withdraw");
        let sub = account(&database, "binance", Some(&main), "read,spot");
        let wallets = [0, 1, 2].map(|at| {
            let label = format!("Farm 00{} · EVM", at + 1);
            wallet(&database, "evm", ADDRESSES[at], &label)
        });
        let sol = wallet(&database, "solana", SOLANA, "Farm 001 · Solana");
        let bench = Self {
            fixture,
            database,
            book: RunBook::default(),
            main,
            sub,
            wallets,
            sol,
        };
        bench.fill();
        bench
    }

    /// The balances and the deposit addresses of the bench.
    fn fill(&self) {
        self.account_holds(
            &self.main,
            &[("USDC", "705.6"), ("ETH", "2.5"), ("DOGE", "5")],
        );
        self.account_holds(&self.sub, &[("USDC", "50")]);
        let [first, second, third] = &self.wallets;
        self.wallet_holds(first, ETHEREUM, "ETH", "1.5", 18);
        self.wallet_holds(first, ARBITRUM, "ETH", "0.4", 18);
        self.wallet_holds(first, ETHEREUM, "USDC", "300", 6);
        self.wallet_holds(second, ETHEREUM, "ETH", "0.001", 18);
        self.wallet_holds(third, ETHEREUM, "ETH", "2", 18);
        self.address(
            first,
            &self.sub,
            ETHEREUM,
            "0x00000000000000000000000000000000000E0501",
        );
        self.address(
            first,
            &self.sub,
            ARBITRUM,
            "0x00000000000000000000000000000000000E0502",
        );
        self.address(
            second,
            &self.main,
            ETHEREUM,
            "0x00000000000000000000000000000000000E0503",
        );
        self.address(
            &self.sol,
            &self.main,
            "solana",
            "E0504FictionaLDepositAddressXXXXXXXXXXXXXXXX",
        );
    }

    pub fn account_holds(&self, account: &str, assets: &[(&str, &str)]) {
        let assets: Vec<ExchangeAsset> = assets
            .iter()
            .map(|(symbol, free)| ExchangeAsset::parse(symbol, free, "0").expect("amount"))
            .collect();
        ExchangeBalances::new(self.database.clone())
            .replace(account, &assets, "2026-11-23T10:00:00Z")
            .expect("writes");
    }

    pub fn wallet_holds(
        &self,
        wallet: &str,
        network: &str,
        asset: &str,
        amount: &str,
        decimals: u32,
    ) {
        let update = BalanceUpdate {
            wallet_id: wallet.to_owned(),
            chain_key: network.to_owned(),
            asset: asset.to_owned(),
            amount_raw: units(amount, decimals),
            decimals,
            keep_zero: true,
        };
        Balances::new(self.database.clone())
            .write(&[update], "2026-11-23T10:00:00Z")
            .expect("writes a balance");
    }

    pub fn address(&self, wallet: &str, account: &str, network: &str, address: &str) {
        let binding = Binding {
            wallet_id: wallet.to_owned(),
            account_id: account.to_owned(),
            network: network.to_owned(),
        };
        let address = NewAddress {
            address: address.to_owned(),
            memo: None,
            source: AddressSource::Manual,
        };
        DepositAddresses::new(self.database.clone())
            .set(&binding, &address)
            .expect("sets an address");
    }

    /// Connects another exchange: a main account whose key may withdraw.
    pub fn connect(&self, exchange: &str) -> String {
        account(&self.database, exchange, None, "read,spot,withdraw")
    }

    pub fn scope(&self, direction: TransferDirection, wallets: Option<&[&str]>) -> TransferScope {
        TransferScope {
            direction,
            exchange: "binance".to_owned(),
            wallet_ids: wallets.map(|ids| ids.iter().map(|id| (*id).to_owned()).collect()),
            account_id: None,
        }
    }

    pub fn node(&self) -> Exchange<'_> {
        Exchange {
            bench: self,
            answer: Ok("7213fea8".to_owned()),
            pays_to: None,
            asked: Mutex::new(Vec::new()),
        }
    }
}

/// The stand-in exchange and sidecar: it names the network as Binance does and asks the gate of the run.
pub struct Exchange<'a> {
    bench: &'a Bench,
    /// What the exchange says once the core has signed.
    pub answer: Result<String, ExchangeTransferError>,
    /// A sidecar that writes another address into the request.
    pub pays_to: Option<&'static str>,
    pub asked: Mutex<Vec<WithdrawCall>>,
}

fn binance_name(network: &str) -> &'static str {
    match network {
        "ERC20" => "ETH",
        "ARBONE" => "ARBITRUM",
        "SOL" => "SOL",
        _ => "UNKNOWN",
    }
}

impl WithdrawNode for Exchange<'_> {
    fn withdraw(&self, call: &WithdrawCall) -> Result<String, ExchangeTransferError> {
        self.asked.lock().expect("asked").push(call.clone());
        let spec = WithdrawSpec {
            coin: call.coin.clone(),
            chain: binance_name(call.network).to_owned(),
            address: self
                .pays_to
                .map_or_else(|| call.address.clone(), str::to_owned),
            amount: Decimal::parse(&call.amount).expect("amount"),
            client_id: Some(call.client_id.clone()),
        };
        self.bench
            .book
            .admit_withdrawal(
                &self.bench.database,
                &call.run,
                &call.account,
                ExchangeId::Binance,
                &spec,
                T0,
            )
            .map_err(|_| ExchangeTransferError::Refused)?;
        self.answer.clone()
    }
}
