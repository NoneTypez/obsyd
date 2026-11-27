//! A bench for the batch (B01): an unlocked vault with four generated EVM wallets (real keys, so a run can hold them),
//! each holding 1 ETH on Ethereum; the first three have their own deposit address on Binance, the fourth has none;
//! a Binance main account that may withdraw and holds 2.5 ETH; ETH at $3 000. The stand-in node builds the
//! transaction of a transfer and has the real run book sign it, asks the run's gate before it "takes" a withdrawal,
//! and can be told to cancel the queue, to fall silent after a signature, or to swap the recipients of two wallets.
//! All addresses are fictional.

use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::Duration;

use super::super::node::WithdrawCall;
use super::super::testing::{ADDRESSES, account};
use super::super::{ExchangeTransferError as Error, TransferDirection};
use super::node::{BatchNode, Checked, Lookup, Outcome, Terms};
use super::queue::{BatchBook, Runner, cancel_with};
use super::{BatchLimits, BatchRequest, BatchState};
use crate::commands::VaultHandle;
use crate::commands::runs::CachedPricing;
use crate::commands::test_fixture::{Fixture, opened};
use crate::commands::transfer::{RunRef, SendError, TransferCall};
use crate::commands::wallets::{ChainKey, GenerateWallets, generate_with};
use crate::db::{
    AddressSource, BalanceUpdate, Balances, Binding, Database, DepositAddresses, ExchangeAsset,
    ExchangeBalances, NewAddress, PriceUpdate, Prices, iso_utc,
};
use crate::runs::GasPaid;
use crate::runs::{Claim, RunBook, SignRequest, TxKind};
use crate::signer::evm::tx::WireTx;
use crate::signer::exchange::{Decimal, ExchangeId, WithdrawSpec, takes_client_id};
use crate::vault::{Clock, SystemClock};

pub fn now() -> u64 {
    SystemClock.now_ms()
}

pub struct Bench {
    pub exchange: ExchangeId,
    pub fixture: Fixture,
    pub database: Database,
    pub runs: RunBook,
    pub batches: BatchBook,
    pub main: String,
    pub wallets: Vec<String>,
}

fn price(database: &Database, asset: &str, usd: &str) {
    let update = PriceUpdate {
        asset: asset.to_owned(),
        usd_raw: usd.to_owned(),
        usd_decimals: 0,
        change_24h_bp: None,
    };
    Prices::new(database.clone())
        .write(&[update], &iso_utc(now()))
        .expect("writes a price");
}

impl Bench {
    pub fn new() -> Self {
        Self::on(ExchangeId::Binance)
    }

    /// The same bench with its main account on `exchange`.
    pub fn on(exchange: ExchangeId) -> Self {
        let fixture = opened();
        let database = fixture
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("database");
        let request = GenerateWallets {
            chain: ChainKey::Evm,
            count: 4,
        };
        let wallets: Vec<String> = fixture
            .call(|v| Ok(generate_with(v, &request)))
            .0
            .expect("runs")
            .expect("generates")
            .into_iter()
            .map(|wallet| wallet.id)
            .collect();
        let main = account(&database, exchange.as_str(), None, "read,spot,withdraw");
        let bench = Self {
            exchange,
            fixture,
            database,
            runs: RunBook::default(),
            batches: BatchBook::default(),
            main,
            wallets,
        };
        bench.fill();
        bench
    }

    fn fill(&self) {
        price(&self.database, "ETH", "3000");
        let updates: Vec<BalanceUpdate> = self
            .wallets
            .iter()
            .map(|wallet| BalanceUpdate {
                wallet_id: wallet.clone(),
                chain_key: "evm:1".to_owned(),
                asset: "ETH".to_owned(),
                amount_raw: "1000000000000000000".to_owned(),
                decimals: 18,
                keep_zero: true,
            })
            .collect();
        Balances::new(self.database.clone())
            .write(&updates, &iso_utc(now()))
            .expect("writes balances");
        for (wallet, address) in self.wallets.iter().zip(ADDRESSES) {
            let binding = Binding {
                wallet_id: wallet.clone(),
                account_id: self.main.clone(),
                network: "evm:1".to_owned(),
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
        let eth = ExchangeAsset::parse("ETH", "2.5", "0").expect("an amount");
        ExchangeBalances::new(self.database.clone())
            .replace(&self.main, &[eth], "2026-11-23T10:00:00Z")
            .expect("writes");
    }

    pub fn vault(&self) -> &VaultHandle {
        &self.fixture
    }

    /// A batch of `direction` of ETH on Ethereum from (or to) the first `count` wallets.
    pub fn request(
        &self,
        direction: TransferDirection,
        count: usize,
        amount: &str,
    ) -> BatchRequest {
        BatchRequest {
            direction,
            exchange: self.exchange.as_str().to_owned(),
            wallet_ids: Some(self.wallets[..count].to_vec()),
            account_id: None,
            token: "ETH@evm:1".to_owned(),
            amount: amount.to_owned(),
            roll: 1,
            limits: BatchLimits {
                max_usd: "5000".to_owned(),
                max_operations: 20,
            },
        }
    }

    pub fn runner<'a>(
        &'a self,
        node: &'a dyn BatchNode,
        progress: &'a dyn Fn(&BatchState),
    ) -> Runner<'a> {
        Runner {
            vault: &self.fixture,
            runs: &self.runs,
            node,
            batches: &self.batches,
            now: &now,
            progress,
            confirm_rounds: 2,
            pause: Duration::ZERO,
        }
    }

    pub fn node(&self) -> Node<'_> {
        Node {
            bench: self,
            low_gas: Vec::new(),
            refuse: Vec::new(),
            cancel_after: None,
            silent_after_sign: Vec::new(),
            swap: None,
            withdraw_silent: Mutex::new(Vec::new()),
            sends: Mutex::new(Vec::new()),
            withdrawals: Mutex::new(Vec::new()),
            history: Mutex::new(BTreeMap::new()),
        }
    }
}

/// The stand-in sidecar, networks and exchange of the batch tests.
pub struct Node<'a> {
    bench: &'a Bench,
    /// Wallets (by address) whose native balance cannot pay the gas.
    pub low_gas: Vec<String>,
    /// Wallets (by address) whose transfer the node refuses.
    pub refuse: Vec<String>,
    /// Cancels the queue once this many transfers or withdrawals went.
    pub cancel_after: Option<usize>,
    /// Wallets whose transfer is signed and then gets no answer.
    pub silent_after_sign: Vec<String>,
    /// Sends the transfer of the first wallet (by id) to the recipient of the second.
    pub swap: Option<(String, String)>,
    /// Wallets (by address) whose next withdrawal gets no answer, once: (the exchange took it, address).
    pub withdraw_silent: Mutex<Vec<(bool, String)>>,
    /// (wallet id, recipient) of every transfer that was signed.
    pub sends: Mutex<Vec<(String, String)>>,
    /// Every withdrawal asked.
    pub withdrawals: Mutex<Vec<WithdrawCall>>,
    /// The withdrawals the exchange took, by the core's id of the request.
    pub history: Mutex<BTreeMap<String, String>>,
}

fn wire(call: &TransferCall, chain_id: u64, recipient: &str) -> WireTx {
    WireTx {
        chain_id,
        nonce: 0,
        max_priority_fee_per_gas: "1000000000".to_owned(),
        max_fee_per_gas: "20000000000".to_owned(),
        gas: "21000".to_owned(),
        to: recipient.to_owned(),
        value: call.amount.clone(),
        data: "0x".to_owned(),
    }
}

impl Node<'_> {
    fn went(&self) {
        let went =
            self.sends.lock().expect("sends").len() + self.withdrawals.lock().expect("w").len();
        if self.cancel_after == Some(went) {
            cancel_with(&self.bench.batches).expect("a queue runs");
        }
    }

    /// The recipient the sidecar writes: the call's, or another wallet's when told to swap.
    fn recipient(&self, call: &TransferCall, wallet: &str) -> String {
        match &self.swap {
            Some((from, to)) if from == wallet => {
                let at = self
                    .bench
                    .wallets
                    .iter()
                    .position(|w| w == to)
                    .expect("a wallet");
                ADDRESSES[at].to_owned()
            }
            _ => call.recipient.clone(),
        }
    }
}

impl BatchNode for Node<'_> {
    fn check(&self, call: &TransferCall, _: u64) -> Result<Checked, Error> {
        if self.refuse.contains(&call.from) {
            return Ok(Checked::Refused);
        }
        let balance = if self.low_gas.contains(&call.from) {
            "1"
        } else {
            "1000000000000000000"
        };
        Ok(Checked::Fits {
            gas: "21000".to_owned(),
            max_fee_per_gas: "20000000000".to_owned(),
            balance: balance.to_owned(),
        })
    }

    fn send(&self, call: &TransferCall, run: &RunRef) -> Result<String, SendError> {
        let chain_id = run
            .network
            .trim_start_matches("evm:")
            .parse()
            .expect("a chain id");
        let recipient = self.recipient(call, &run.wallet_id);
        let request = SignRequest {
            run_id: run.run_id.clone(),
            wallet_id: run.wallet_id.clone(),
            network: run.network.clone(),
            kind: TxKind::Native,
            tx: wire(call, chain_id, &recipient),
            claim: Claim {
                recipient: recipient.clone(),
                amount: call.amount.clone(),
                contract: None,
            },
        };
        let pricing = CachedPricing::new(self.bench.database.clone(), now());
        let signed = self
            .bench
            .runs
            .sign(&self.bench.database, &pricing, &request, now())
            .map_err(|_| SendError::Refused)?;
        self.sends
            .lock()
            .expect("sends")
            .push((run.wallet_id.clone(), recipient));
        self.went();
        if self.silent_after_sign.contains(&run.wallet_id) {
            return Err(SendError::Network);
        }
        Ok(signed.hash)
    }

    fn receipt(&self, _: &str, _: &str) -> Result<(Outcome, Option<GasPaid>), Error> {
        Ok((Outcome::Confirmed, None))
    }

    fn terms(&self, _: ExchangeId, _: &str, _: &str, _: &str) -> Result<Option<Terms>, Error> {
        Ok(Some(Terms {
            fee: ("1".to_owned(), 4),
            min: ("1".to_owned(), 3),
            step: Some(("1".to_owned(), 8)),
            enabled: true,
        }))
    }

    fn withdraw(&self, call: &WithdrawCall) -> Result<String, Error> {
        let spec = WithdrawSpec {
            coin: call.coin.clone(),
            chain: "ETH".to_owned(),
            address: call.address.clone(),
            amount: Decimal::parse(&call.amount).expect("an amount"),
            client_id: takes_client_id(self.bench.exchange).then(|| call.client_id.clone()),
        };
        let silent = {
            let mut silent = self.withdraw_silent.lock().expect("s");
            let at = silent
                .iter()
                .position(|(_, address)| *address == call.address);
            at.map(|at| silent.remove(at).0)
        };
        if silent == Some(false) {
            self.withdrawals.lock().expect("w").push(call.clone());
            return Err(Error::Unreachable);
        }
        self.bench
            .runs
            .admit_withdrawal(
                &self.bench.database,
                &call.run,
                &call.account,
                self.bench.exchange,
                &spec,
                now(),
            )
            .map_err(|_| Error::Refused)?;
        self.withdrawals.lock().expect("w").push(call.clone());
        let id = format!("x{}", call.client_id);
        self.history
            .lock()
            .expect("h")
            .insert(call.client_id.clone(), id.clone());
        self.went();
        if silent.is_some() {
            return Err(Error::Unreachable);
        }
        Ok(id)
    }

    fn lookup(&self, lookup: &Lookup) -> Result<Option<(String, Outcome)>, Error> {
        let history = self.history.lock().expect("h");
        Ok(history
            .get(&lookup.client_id)
            .map(|id| (id.clone(), Outcome::Confirmed)))
    }
}
