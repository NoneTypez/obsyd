//! The words of a journal line and of an audit record, as the screen writes them (`core/run-words.ts` `logText`,
//! `modules/log/audit/audit-view.ts`), for the CSV files of the journal (L02, ADR 0095): the catalog's words in the
//! window's language, money in the reference's dollars. `words_vectors.json` keeps the two writers in step.

use super::audit::AuditSource;
use super::{AuditAction, AuditObject, AuditWallet, PermitRun};
use crate::commands::runs::LogVar;
use crate::notify::{Lang, count_text, text};

/// The values a line writes as exact dollars (`max` is the limit of a stop at the limit).
const MONEY: [&str; 3] = ["limit", "spent", "max"];

/// An address longer than this is cut to its first six and last four characters (`core/format.ts`).
const SHORT_ENOUGH: usize = 13;

/// The catalog key of an error word (`rn.err.*`); a node that went silent reads as the RPC node.
fn error_key(word: &str) -> Option<&'static str> {
    Some(match word {
        "rpc" | "network" | "timeout" | "unreachable" | "dropped" => "rn.err.rpc",
        "gas" => "rn.err.gas",
        "captcha" => "rn.err.captcha",
        "nonce" => "rn.err.nonce",
        "eligible" => "rn.err.eligible",
        "proxy" => "rn.err.proxy",
        "long" => "rn.err.long",
        _ => return None,
    })
}

fn pow10(n: u32) -> u128 {
    10_u128.saturating_pow(n)
}

/// Dollars as the reference shows them (`$412`, `412 $`), with cents only when the amount has them; half a cent
/// rounds up, as `formatUsdRaw` does.
pub fn usd_short(lang: Lang, raw: &str, decimals: u32) -> String {
    let value: u128 = raw.parse().unwrap_or_default();
    let cents = if decimals <= 2 {
        value.saturating_mul(pow10(2 - decimals))
    } else {
        let unit = pow10(decimals - 2);
        value.saturating_add(unit / 2) / unit
    };
    let mut number = count_text(lang, u64::try_from(cents / 100).unwrap_or(u64::MAX));
    if cents % 100 != 0 {
        number.push(if lang == Lang::En { '.' } else { ',' });
        number.push_str(&format!("{:02}", cents % 100));
    }
    match lang {
        Lang::En => format!("${number}"),
        Lang::Ru => format!("{number}\u{a0}$"),
    }
}

/// Exact decimal dollars as the core writes them in a line (`412.5`).
fn usd_of_text(lang: Lang, value: &str) -> String {
    let (whole, fraction) = value.split_once('.').unwrap_or((value, ""));
    let decimals = u32::try_from(fraction.len()).unwrap_or_default();
    usd_short(lang, &format!("{whole}{fraction}"), decimals)
}

/// Puts `name` once, the later value replacing an earlier one (as the window's object of values does).
fn put(vars: &mut Vec<(String, String)>, name: &str, value: String) {
    vars.retain(|(key, _)| key != name);
    vars.push((name.to_owned(), value));
}

/// A line of a run's log in the catalog's words (`rn.ev.*`): money in dollars, an error word in its words, the
/// target's name as `{profile}`. `limitReached` names the spend limit by its amount.
pub fn line_text(lang: Lang, event: &str, vars: &[LogVar], target: Option<&str>) -> String {
    let mut filled: Vec<(String, String)> = Vec::new();
    for LogVar { name, value } in vars {
        if event == "limitReached" && name == "limit" {
            continue;
        }
        if MONEY.contains(&name.as_str()) {
            let key = if name == "max" {
                "limit"
            } else {
                name.as_str()
            };
            put(&mut filled, key, usd_of_text(lang, value));
        } else if name == "err" {
            let words = error_key(value).map(|key| text(lang, key, &[]));
            put(&mut filled, "err", words.unwrap_or_default());
        } else {
            put(&mut filled, name, value.clone());
        }
    }
    if let Some(target) = target {
        put(&mut filled, "profile", target.to_owned());
    }
    let pairs: Vec<(&str, &str)> = filled
        .iter()
        .map(|(name, value)| (name.as_str(), value.as_str()))
        .collect();
    text(lang, &format!("rn.ev.{event}"), &pairs)
        .trim()
        .to_owned()
}

/// The kind of a record (`lg.aud.act.*`); a new master password reads «Password change».
pub fn action_text(lang: Lang, action: AuditAction) -> String {
    let key = match action {
        AuditAction::Reveal => "reveal",
        AuditAction::Export => "export",
        AuditAction::Permit => "permit",
        AuditAction::Connect => "connect",
        AuditAction::Rekey => "password",
    };
    text(lang, &format!("lg.aud.act.{key}"), &[])
}

/// The label of a family of networks (`ui/brand/chains.ts`).
fn chain_label(chain: &str) -> String {
    match chain {
        "evm" => "EVM".to_owned(),
        "bitcoin" => "BTC".to_owned(),
        "solana" => "SOL".to_owned(),
        "cosmos" => "ATOM".to_owned(),
        "ton" => "TON".to_owned(),
        "sui" => "SUI".to_owned(),
        other => other.to_uppercase(),
    }
}

fn short_address(address: &str) -> String {
    let chars: Vec<char> = address.chars().collect();
    if chars.len() <= SHORT_ENOUGH {
        return address.to_owned();
    }
    let head: String = chars[..6].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}…{tail}")
}

fn wallet_name(wallet: &AuditWallet) -> String {
    let owner = match (wallet.profile.as_deref(), wallet.label.as_str()) {
        (Some(profile), _) if !profile.is_empty() => profile.to_owned(),
        (_, label) if !label.is_empty() => label.to_owned(),
        _ => short_address(&wallet.address),
    };
    format!("{owner} · {}", chain_label(&wallet.chain))
}

fn run_name(lang: Lang, run: &PermitRun) -> String {
    let key = match run {
        PermitRun::Project {
            project,
            plugin: Some(plugin),
        } => return format!("{project} · {plugin}"),
        PermitRun::Project { project, .. } => return project.clone(),
        PermitRun::Transfer => "wl.send.title",
        PermitRun::Batch | PermitRun::Withdraw => "wl.batch.title",
        PermitRun::Order => "ex.ord.title",
        PermitRun::Unknown => "lg.none",
    };
    text(lang, key, &[])
}

fn export_text(lang: Lang, set: &str) -> String {
    match set {
        "wallets" => text(lang, "lg.aud.obj.wallets", &[]),
        "run_events" => text(lang, "lg.aud.obj.logRuns", &[]),
        other => {
            let name = text(lang, &format!("ex2.ds.{other}"), &[]);
            text(lang, "lg.aud.obj.set", &[("name", &name)])
        }
    }
}

/// A network's source by its service and network («Alchemy · Ethereum»), or the network alone.
fn source_name(source: &AuditSource) -> String {
    match &source.service {
        Some(service) => format!("{service} · {}", source.network),
        None => source.network.clone(),
    }
}

/// What a record is about, named by what its ids stand for today; what is gone reads «—».
pub fn object_text(lang: Lang, object: &AuditObject) -> String {
    let none = text(lang, "lg.none", &[]);
    match object {
        AuditObject::WalletKey { wallet } => {
            let name = wallet.as_ref().map_or_else(|| none.clone(), wallet_name);
            text(lang, "lg.aud.obj.walletKey", &[("name", &name)])
        }
        AuditObject::Account { account } => {
            let name = account.as_ref().map_or_else(
                || none.clone(),
                |account| {
                    let service = if account.service == "other" {
                        "misc"
                    } else {
                        &account.service
                    };
                    let service = text(lang, &format!("pr.acc.kind.{service}"), &[]);
                    format!("{} · {service}", account.profile)
                },
            );
            text(lang, "lg.aud.obj.accountSecret", &[("name", &name)])
        }
        AuditObject::SourceKey { source } => {
            let name = source.as_ref().map_or_else(|| none.clone(), source_name);
            text(lang, "lg.aud.obj.sourceKey", &[("name", &name)])
        }
        AuditObject::Export { set } => export_text(lang, set),
        AuditObject::Backup { name } => text(lang, "lg.aud.obj.backup", &[("name", name)]),
        AuditObject::Exchange { exchange, account } => {
            let name = account.as_ref().map_or_else(
                || exchange.clone(),
                |account| format!("{exchange} · {account}"),
            );
            text(lang, "lg.aud.obj.exchange", &[("name", &name)])
        }
        AuditObject::Permit { run, limit } => {
            let limit = limit
                .as_ref()
                .map_or(none, |usd| usd_short(lang, &usd.raw, usd.decimals));
            let run = run_name(lang, run);
            text(
                lang,
                "lg.aud.obj.permit",
                &[("run", &run), ("limit", &limit)],
            )
        }
        AuditObject::Vault => text(lang, "lg.aud.obj.vault", &[]),
    }
}
