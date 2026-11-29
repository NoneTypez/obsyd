//! Where an account trades: one of the eight exchanges the core signs for itself (E01), or an own exchange through
//! the adapter installed under `key` (E09, ADR 0091), named `adapter:<key>` in `exchange_accounts.exchange`.

use crate::signer::exchange::ExchangeId;

const PREFIX: &str = "adapter:";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Venue {
    Builtin(ExchangeId),
    /// The whole stored name, `adapter:<key>`.
    Adapter(String),
}

fn is_key(key: &str) -> bool {
    let mut chars = key.chars();
    let first = chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit());
    first
        && key.len() <= 64
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

impl From<ExchangeId> for Venue {
    fn from(id: ExchangeId) -> Self {
        Self::Builtin(id)
    }
}

impl Venue {
    pub fn parse(text: &str) -> Option<Self> {
        if let Some(id) = ExchangeId::parse(text) {
            return Some(Self::Builtin(id));
        }
        let key = text.strip_prefix(PREFIX)?;
        is_key(key).then(|| Self::Adapter(text.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        match self {
            Self::Builtin(id) => id.as_str(),
            Self::Adapter(name) => name,
        }
    }

    /// The key of the adapter's plugin.
    pub fn adapter_key(&self) -> Option<&str> {
        match self {
            Self::Builtin(_) => None,
            Self::Adapter(name) => name.strip_prefix(PREFIX),
        }
    }

    /// OKX and KuCoin have a passphrase; an adapter has none in v1.
    pub fn needs_passphrase(&self) -> bool {
        matches!(self, Self::Builtin(ExchangeId::Okx | ExchangeId::Kucoin))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_an_exchange_of_the_core_or_an_adapter() {
        assert_eq!(Venue::parse("okx"), Some(Venue::Builtin(ExchangeId::Okx)));
        let own = Venue::parse("adapter:acme-ex").expect("an adapter");
        assert_eq!(own.as_str(), "adapter:acme-ex");
        assert_eq!(own.adapter_key(), Some("acme-ex"));
        assert!(!own.needs_passphrase());
        for bad in [
            "acme",
            "adapter:",
            "adapter:Acme",
            "adapter:-x",
            "adapter:a b",
        ] {
            assert_eq!(Venue::parse(bad), None, "{bad}");
        }
    }
}
