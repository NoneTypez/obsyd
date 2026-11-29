//! A stand for the core side of a plugin's `ctx` calls (PL07): a real vault and database in a scratch folder, a
//! profile with an EVM wallet (the fictional key of `message_vectors.json`, repeated byte `11`), a plugin run of that
//! wallet whose target is in flight, held in the pins as a runner of this process holds it.

use serde_json::{Value, json};

use super::{CallError, CallScope, plugin_call_with};
use crate::commands::plugins::{Held, PluginPins};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{
    Database, NewAccount, NewProfile, NewWallet, ProfileAccounts, Profiles, WalletOrigin, Wallets,
};
use crate::limits::LimitInput;
use crate::runs::{Permit, RunBook, TrialBook, TrialWallet, Word};
use crate::vault::{Clock, EvmKey, SecretBytes, SecretKind, SystemClock};

pub const KEY: &str = "0x1111111111111111111111111111111111111111111111111111111111111111";
pub const ADDRESS: &str = "0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A";
pub const TOKEN: &str = "fictional-discord-token-5b9e";

pub struct Stand {
    pub fixture: Fixture,
    pub book: RunBook,
    pub trials: TrialBook,
    pub pins: PluginPins,
    pub profile: Option<String>,
    pub wallet: String,
    pub run: String,
    pub item: String,
    /// The origin of a stub exchange the core names with the main account.
    pub exchange_url: Option<String>,
}

fn profile(database: &Database) -> String {
    Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 014".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("a profile")
}

fn evm_wallet(fixture: &Fixture, database: &Database, owner: Option<String>) -> String {
    let secret = fixture
        .call(|v| v.put_evm_key(EvmKey::parse(KEY).expect("a key")))
        .0
        .expect("stores");
    Wallets::new(database.clone())
        .insert(NewWallet {
            profile_id: owner,
            chain_key: "evm".to_owned(),
            address: ADDRESS.to_owned(),
            secret_id: secret,
            origin: WalletOrigin::Imported,
            label: "Farm 014 · EVM".to_owned(),
        })
        .expect("a wallet")
}

impl Stand {
    /// A profile's EVM wallet as the target.
    pub fn new() -> Self {
        Self::of(true)
    }

    /// A wallet of the pool as the target.
    pub fn pool() -> Self {
        Self::of(false)
    }

    fn of(in_profile: bool) -> Self {
        let fixture = opened();
        let database = fixture
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("db");
        let owner = in_profile.then(|| profile(&database));
        let wallet = evm_wallet(&fixture, &database, owner.clone());
        let (book, pins) = (RunBook::default(), PluginPins::default());
        let permit = Permit {
            plugin: None,
            project_id: None,
            limits: LimitInput::defaults(),
            wallet_ids: vec![wallet.clone()],
            allow: Vec::new(),
        };
        let now = SystemClock.now_ms();
        let run = fixture
            .call(|v| Ok(book.approve(v, &database, &permit, now)))
            .0
            .expect("vault")
            .expect("approves");
        let item = book.items_of(&run)[0].id.clone();
        book.start_item(&database, (&run, &item), &Word::of("run"), now)
            .expect("starts");
        pins.hold(
            &run,
            Held {
                key: "farm".into(),
                hash: "0".repeat(64),
                steps: vec![],
            },
        );
        Self {
            fixture,
            book,
            trials: TrialBook::default(),
            pins,
            profile: owner,
            wallet,
            run,
            item,
            exchange_url: None,
        }
    }

    pub fn database(&self) -> Database {
        self.fixture
            .call(|v| Ok(v.store_mut().database()))
            .0
            .expect("db")
    }

    /// An account of the target's profile; with `token` its record holds it.
    pub fn account(&self, kind: &str, login: &str, token: Option<&str>) {
        self.account_of(kind, login, token, SecretKind::ServiceApiKey);
    }

    /// An account of the target's profile that keeps a password (PL03).
    pub fn password_account(&self, kind: &str, login: &str, password: Option<&str>) {
        self.account_of(kind, login, password, SecretKind::AccountPassword);
    }

    fn account_of(&self, kind: &str, login: &str, secret: Option<&str>, record: SecretKind) {
        let secret = secret.map(|text| {
            let bytes = SecretBytes::new(text.as_bytes().to_vec());
            self.fixture
                .call(|v| v.put(record, bytes))
                .0
                .expect("stores")
        });
        ProfileAccounts::new(self.database())
            .add(NewAccount {
                profile_id: self.profile.clone().expect("a profile target"),
                kind: kind.to_owned(),
                login: login.to_owned(),
                secret_id: secret,
            })
            .expect("adds");
    }

    /// `runId` and `itemId` of the target plus `fields`.
    pub fn params(&self, fields: Value) -> Value {
        let mut params = json!({ "runId": self.run, "itemId": self.item });
        if let (Some(target), Some(extra)) = (params.as_object_mut(), fields.as_object()) {
            target.extend(extra.clone());
        }
        params
    }

    pub fn call(&self, method: &str, fields: Value) -> Result<Value, CallError> {
        let scope = CallScope {
            vault: &self.fixture,
            book: &self.book,
            trials: &self.trials,
            pins: &self.pins,
            now_ms: SystemClock.now_ms(),
            exchange_url: self.exchange_url.as_deref(),
        };
        plugin_call_with(&scope, method, self.params(fields))
    }
}

impl Stand {
    /// The profile's EVM wallet as the target in flight of a trial (RN03b) in place of the run's.
    pub fn trial() -> Self {
        let mut stand = Self::new();
        let wallet = TrialWallet {
            wallet_id: stand.wallet.clone(),
            address: ADDRESS.to_owned(),
        };
        let trial = stand.trials.open(&[], &[wallet]).expect("opens");
        let item = stand.trials.start_next(&trial).expect("a target").id;
        stand.pins.hold(
            &trial,
            Held {
                key: "farm".into(),
                hash: "0".repeat(64),
                steps: vec![],
            },
        );
        stand.run = trial;
        stand.item = item;
        stand
    }

    /// Another EVM wallet, in the pool: never the target.
    pub fn pool_wallet(stand: &Stand) -> String {
        let database = stand.database();
        Wallets::new(database.clone())
            .insert(NewWallet {
                profile_id: None,
                chain_key: "evm".to_owned(),
                address: "0x4444444444444444444444444444444444444444".to_owned(),
                secret_id: crate::db::test_support::add_secret_of(&database, 1),
                origin: WalletOrigin::Imported,
                label: "Pool".to_owned(),
            })
            .expect("a wallet")
    }
}
