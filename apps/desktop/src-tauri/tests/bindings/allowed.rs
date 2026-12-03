//! The words the bindings may not use (`BANNED`) and the exact places where they may (`ALLOWED`).

pub const BANNED: [&str; 5] = ["private", "seed", "mnemonic", "secret", "password"];

/// The explicit exceptions (K01, ADR 0023 item 4 and 0024; K03 adds two error names, ADR 0027; T00f adds one, ADR 0028). four commands return a secret (`reveal_secret`, `reveal_wallet_key`, `create_vault`, `recover_vault`: ADR 0030, 0031 and 0046); the master password goes in as a parameter of three commands and the backup password (which becomes the master password) of a fourth, `restoreBackup` (ADR 0032), and the master password again of a fifth, `exportData`, with the word (ADR 0033), and of a sixth, `revealWalletKey` (ADR 0046); the new one after a recovery is `newPassword` (and in the call objects); the error
/// names tell what went wrong. The API secret of an exchange goes in as `apiSecret` of the requests of
/// `connectExchange`, `addExchangeSubaccount` and `replaceExchangeKeys` (E02, E03, ADR 0060 and 0061;
/// `tests/bindings_exchanges.rs` keeps it there). `ProfileDeletion` counts the passwords a profile deletion takes
/// (`passwords: number`, P02, ADR 0069): a number, never a value. A profile account's `secret` is input only (P04,
/// ADR 0071; `tests/bindings_accounts.rs`). The password of a proxy is input only, as `password` of the draft of
/// `checkNewProxy` (P05, ADR 0072; `tests/bindings_proxies.rs`). The API key of a source's service is shown by
/// `revealSourceKey(network, password)` (S02, ADR 0097). The master password is changed by
/// `changePassword(currentPassword, newPassword)` and a new recovery key is issued by `issueRecoveryKey(password)`
/// (S04, ADR 0100). The settings' backup takes the master password in `exportBackupFile(password)` and the
/// backup's password with the typed word in `replaceFromBackup(password, word)` (S05, ADR 0101).
/// Everything else that carries a banned word is a failure.
pub const ALLOWED: [&str; 31] = [
    "changePassword",
    "change_password",
    "currentPassword",
    "{ currentPassword, newPassword }",
    "password?: string | null",
    "password: string | null",
    "InvalidPassword",
    "apiSecret: string",
    "secret?: string | null",
    "secret: string | null",
    "revealAccountSecret",
    "reveal_account_secret",
    "{ accountId, password }",
    "passwords: number",
    "revealSecret",
    "reveal_secret",
    "RevealedSecret",
    "password: string",
    "newPassword",
    "{ password }",
    "{ id, password }",
    "{ walletId, password }",
    "{ network, password }",
    "{ request, password, word }",
    "{ password, word }",
    "WrongPassword",
    "UnknownSecret",
    "PasswordTooShort",
    "PasswordNeedsLettersAndDigits",
    "WrongBackupPassword",
    "WrongSecretKind",
];
