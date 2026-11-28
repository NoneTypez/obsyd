//! A bench for the runs tests: a real vault and SQLCipher database in a scratch folder, a manual clock, wallets
//! with the fictional keys of `signer/evm/tx_vectors.json`, one project and fixed prices.

use std::collections::BTreeMap;

use serde_json::Value;

use super::{Claim, Permit, Pricing, RunBook, SignRequest, TrialBook, TxKind};
use crate::db::test_support::TempDir;
use crate::db::{
    AllowKind, Allowed, Database, NewWallet, Paths, SqliteStore, WalletOrigin, Wallets,
};
use crate::limits::{LimitInput, Usd};
use crate::signer::evm::EvmAddress;
use crate::signer::evm::tx::WireTx;
use crate::vault::{EvmKey, KdfParams, KdfPolicy, ManualClock, PasswordInput, SecretId, Vault};

pub const PASSWORD: &str = "fictional-pass-1234";
pub const START_MS: u64 = 1_795_000_000_000;
pub const RECIPIENT: &str = "0x1111111111111111111111111111111111111111";
pub const TOKEN: &str = "0x2222222222222222222222222222222222222222";
pub const SPENDER: &str = "0x3333333333333333333333333333333333333333";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

pub type BenchVault = Vault<SqliteStore, ManualClock>;

/// ETH at $3 000 on Ethereum, Arbitrum and Optimism; BNB has no price.
pub struct FixedPricing(BTreeMap<&'static str, &'static str>);

impl Default for FixedPricing {
    fn default() -> Self {
        Self(BTreeMap::from([
            ("evm:1", "3000"),
            ("evm:42161", "3000"),
            ("evm:10", "3000"),
        ]))
    }
}

impl Pricing for FixedPricing {
    fn native_usd(&self, network: &str) -> Option<Usd> {
        self.0.get(network).and_then(|price| Usd::parse(price))
    }
}

/// One vector of `tx_vectors.json`: its key, its transaction and the bytes viem signed.
#[derive(Clone)]
pub struct Vector {
    pub key: String,
    pub tx: WireTx,
    pub raw: String,
}

pub fn vector(name: &str) -> Vector {
    let file: Value = serde_json::from_str(include_str!("../signer/evm/tx_vectors.json"))
        .expect("the vectors parse");
    let found = file["vectors"]
        .as_array()
        .expect("vectors")
        .iter()
        .find(|vector| vector["name"] == name)
        .expect("the vector exists")
        .clone();
    Vector {
        key: found["key"].as_str().expect("a key").to_owned(),
        tx: serde_json::from_value(found["tx"].clone()).expect("a tx"),
        raw: found["raw"].as_str().expect("raw").to_owned(),
    }
}

pub struct Bench {
    pub vault: BenchVault,
    pub clock: ManualClock,
    pub database: Database,
    pub book: RunBook,
    pub trials: TrialBook,
    pub pricing: FixedPricing,
    pub project: String,
    /// The wallet of each vector by its name.
    pub wallets: BTreeMap<&'static str, String>,
    _dir: TempDir,
}

pub const NAMES: [&str; 5] = [
    "native-ethereum",
    "native-zero-nonce-zero-tip",
    "native-large-value",
    "token-transfer-arbitrum",
    "token-approve-optimism",
];

impl Bench {
    pub fn new() -> Self {
        let dir = TempDir::new();
        let clock = ManualClock::new(START_MS);
        let store = SqliteStore::new(Paths::in_dir(dir.path()));
        let mut vault = Vault::new(store, clock.clone(), KdfPolicy::new(CHEAP, CHEAP));
        vault
            .create(&PasswordInput::new(PASSWORD.to_owned()))
            .expect("creates");
        let database = vault.store_mut().database();
        let project = crate::db::test_support::add_project(&database);
        let mut wallets = BTreeMap::new();
        for (at, name) in NAMES.into_iter().enumerate() {
            let secret = vault
                .put_evm_key(EvmKey::parse(&vector(name).key).expect("a key"))
                .expect("stores");
            wallets.insert(name, add_wallet(&database, secret, at));
        }
        Self {
            vault,
            clock,
            database,
            book: RunBook::default(),
            trials: TrialBook::default(),
            pricing: FixedPricing::default(),
            project,
            wallets,
            _dir: dir,
        }
    }

    pub fn wallet(&self, name: &str) -> String {
        self.wallets[name].clone()
    }

    pub fn now(&self) -> u64 {
        use crate::vault::Clock;
        self.clock.now_ms()
    }

    /// A permit of the defaults for the wallets of `names`, every made-up address allowed on every network.
    pub fn permit(&self, names: &[&str]) -> Permit {
        Permit {
            plugin: None,
            project_id: Some(self.project.clone()),
            limits: LimitInput::defaults(),
            wallet_ids: names.iter().map(|name| self.wallet(name)).collect(),
            allow: allow_all(),
        }
    }

    pub fn approve(&mut self, permit: &Permit) -> String {
        let now = self.now();
        self.book
            .approve(&mut self.vault, &self.database, permit, now)
            .expect("approves")
    }

    pub fn sign(&self, request: &SignRequest) -> Result<super::SignedTx, super::RunError> {
        self.book
            .sign(&self.database, &self.pricing, request, self.now())
    }

    pub fn unlock(&mut self) {
        self.vault
            .unlock(&PasswordInput::new(PASSWORD.to_owned()))
            .expect("unlocks");
    }
}

pub fn allow_all() -> Vec<Allowed> {
    let mut allow = Vec::new();
    for network in ["evm:1", "evm:56", "evm:8453", "evm:42161", "evm:10"] {
        allow.push(allowed(AllowKind::Recipient, network, RECIPIENT));
        allow.push(allowed(AllowKind::Contract, network, TOKEN));
        allow.push(allowed(AllowKind::Contract, network, SPENDER));
    }
    allow
}

pub fn allowed(kind: AllowKind, network: &str, address: &str) -> Allowed {
    Allowed {
        kind,
        chain_key: network.to_owned(),
        address: address.to_owned(),
    }
}

/// The request the sidecar sends for a vector, with the claim that matches it.
pub fn request(bench: &Bench, run_id: &str, name: &str) -> SignRequest {
    let tx = vector(name).tx;
    let network = format!("evm:{}", tx.chain_id);
    let (kind, claim) = match name {
        "token-transfer-arbitrum" => (TxKind::Token, claim(RECIPIENT, "25000000", Some(TOKEN))),
        "token-approve-optimism" => (TxKind::Approve, claim(SPENDER, MAX_U256, Some(TOKEN))),
        _ => (TxKind::Native, claim(RECIPIENT, &tx.value, None)),
    };
    SignRequest {
        run_id: run_id.to_owned(),
        wallet_id: bench.wallet(name),
        network,
        kind,
        tx,
        claim,
    }
}

pub const MAX_U256: &str =
    "115792089237316195423570985008687907853269984665640564039457584007913129639935";

pub fn claim(recipient: &str, amount: &str, contract: Option<&str>) -> Claim {
    Claim {
        recipient: recipient.to_owned(),
        amount: amount.to_owned(),
        contract: contract.map(str::to_owned),
    }
}

fn add_wallet(database: &Database, secret_id: SecretId, at: usize) -> String {
    let address = EvmAddress::from_bytes([u8::try_from(at + 0xa0).unwrap_or(0); 20]);
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: None,
            chain_key: "evm".to_owned(),
            address: address.to_string(),
            secret_id,
            origin: WalletOrigin::Imported,
            label: String::new(),
        })
        .expect("adds a wallet")
}
