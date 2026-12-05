//! Wallets of the vault (N01, ADR 0036): generation into the pool and the import of key lines. Only addresses and
//! public data come back; a key line is never repeated in a report, a log or an error.

mod flow;
mod generate;
mod import;
mod list;
mod manage;
mod panel;
mod panel_found;
mod reveal;
mod token_add;
mod token_hide;

pub use flow::{MAX_COUNT as MAX_GENERATE, generate_with, import_evm_lines_with};
pub use generate::{
    GenerateBatch, GenerationCancel, GenerationProgress, GenerationReport, cancel_generation,
    generate_wallets, list_generation_networks,
};
pub use import::{
    ImportCancel, ImportProgress, ImportSummary, KeyFileInfo, PickedKeyFile, cancel_import,
    delete_key_file, forget_key_file, import_key_file, import_text_with, pick_key_file,
};
pub use list::{UsdAmount, WalletRow, list_wallets, list_with};
pub use manage::{AssignWallets, assign_wallets, delete_wallets};
pub use panel::{TokenAmount, wallet_panel};
pub use reveal::{reveal_key_with, reveal_wallet_key};
pub use token_add::{AddedToken, TokenByContract, add_token_with, add_wallet_token};
pub use token_hide::{TokenVisibility, set_token_hidden, set_token_hidden_with};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::vault::VaultError;

/// The networks a wallet can belong to. N01 brings EVM, N03 Bitcoin, N04 Solana, N05 TON, N06 Cosmos, N07 Sui.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ChainKey {
    Evm,
    Bitcoin,
    Solana,
    Cosmos,
    Ton,
    Sui,
}

impl ChainKey {
    /// Every network the core holds keys for, in the order of the reference.
    pub const ALL: [Self; 6] = [
        Self::Evm,
        Self::Bitcoin,
        Self::Solana,
        Self::Cosmos,
        Self::Ton,
        Self::Sui,
    ];

    /// `wallets.chain_key` of the network.
    pub fn stored(self) -> &'static str {
        match self {
            Self::Evm => crate::signer::evm::CHAIN_KEY,
            Self::Bitcoin => crate::signer::bitcoin::CHAIN_KEY,
            Self::Solana => crate::signer::solana::CHAIN_KEY,
            Self::Cosmos => crate::signer::cosmos::CHAIN_KEY,
            Self::Ton => crate::signer::ton::CHAIN_KEY,
            Self::Sui => crate::signer::sui::CHAIN_KEY,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GenerateWallets {
    pub chain: ChainKey,
    pub count: u32,
}

/// A wallet that was just made: public data only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CreatedWallet {
    pub id: String,
    pub chain_key: ChainKey,
    pub address: String,
}

/// How many wallets of one network a batch made.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedCount {
    pub chain: ChainKey,
    pub count: u32,
}

/// Why one import line was not taken. The line itself is never kept.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum LineRefusal {
    Format,
    OutOfRange,
    Duplicate,
    /// A line in the form of a key that fits no network's form.
    Network,
    /// A key the core does not take: of the Bitcoin test network, or a Sui key of a scheme other than Ed25519 (Q71).
    Unsupported,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RefusedLine {
    /// From 1, as an editor counts.
    pub line: u32,
    pub reason: LineRefusal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub accepted: Vec<CreatedWallet>,
    pub refused: Vec<RefusedLine>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum WalletError {
    Locked,
    /// No wallet with this id.
    UnknownWallet,
    /// No profile with this id.
    UnknownProfile,
    /// The profile already has a wallet of this network: a profile holds one wallet per network (W05).
    ProfileChainTaken,
    /// «Show key» with a wrong master password.
    WrongPassword,
    /// Generation takes 1 to 1000 wallets per network and at least one network.
    CountOutOfRange,
    /// «Cancel» stopped the batch; nothing of it was stored.
    Cancelled,
    /// No key file is chosen (or no import ran before a delete), or it cannot be read or is over 1 MiB.
    FileUnreadable,
    /// A running run uses the wallet; it can go once the run has ended (Q59, RN01a).
    InActiveRun,
    /// No found token of this network has this name (N09).
    UnknownToken,
    /// «Add token by contract» (W11): no EVM network the core reads has this key.
    UnknownNetwork,
    /// The text is not a contract address (`0x` and 40 hexadecimal digits).
    NotAContract,
    /// The contract did not tell its decimals: it is not a token.
    NotAToken,
    /// The token is in the network's own list: every wallet reads it already.
    TokenListed,
    /// The wallet keeps `MAX_FOUND_PER_WALLET` found tokens in the network already.
    TokenLimit,
    /// The node of the network did not answer.
    NetworkUnavailable,
    Storage,
}

/// A wallet key on the screen (W05, ADR 0046): `id` matches the `RevealExpired` event that hides it.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RevealedKey {
    pub id: u32,
    pub value: String,
    pub hide_after_ms: u32,
}

impl std::fmt::Debug for RevealedKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RevealedKey")
            .field("id", &self.id)
            .field("value", &"<redacted>")
            .field("hide_after_ms", &self.hide_after_ms)
            .finish()
    }
}

impl From<VaultError> for WalletError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            VaultError::WrongPassword => Self::WrongPassword,
            _ => Self::Storage,
        }
    }
}

#[cfg(test)]
mod generate_tests;
#[cfg(test)]
mod list_tests;
#[cfg(test)]
mod manage_tests;
#[cfg(test)]
mod panel_found_tests;
#[cfg(test)]
mod panel_tests;
#[cfg(test)]
mod reveal_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod token_add_tests;
#[cfg(test)]
mod token_hide_tests;
