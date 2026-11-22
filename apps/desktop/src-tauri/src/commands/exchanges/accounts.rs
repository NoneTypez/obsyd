//! The accounts the signer signs for: the database of the application (E01). An account with an exchange the core
//! does not know, or without a vault record, is not signed for.

use crate::db::{Database, Exchanges};
use crate::signer::exchange::{AccountKeys, CredentialSource, ExchangeId};

pub struct DbAccounts(Exchanges);

impl DbAccounts {
    pub fn new(database: Database) -> Self {
        Self(Exchanges::new(database))
    }
}

impl CredentialSource for DbAccounts {
    fn keys(&self, account: &str) -> Option<AccountKeys> {
        let (exchange, secret) = self.0.signing_account(account).ok()??;
        Some(AccountKeys {
            exchange: ExchangeId::parse(&exchange)?,
            secret: secret?,
        })
    }
}
