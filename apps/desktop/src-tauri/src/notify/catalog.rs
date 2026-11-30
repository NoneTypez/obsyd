//! The words of a notification and of a journal file come from the string catalog of the interface (`strings.json`,
//! the frozen copy of the reference), built into the core: no second copy of a text. Only the keys they use are kept
//! (a notification since RN05, the run events and audit records of an export since L02).

use std::collections::HashMap;
use std::sync::OnceLock;

use super::Lang;
use super::plural::{count_text, form};

const CATALOG: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../src/core/i18n/strings.json"
));

/// The beginnings of the keys a notification or a journal file may use.
const KEPT: [&str; 13] = [
    "rn.toast.",
    "rn.status.",
    "rn.b.doneErr.",
    "lg.none",
    "rn.ev.",
    "rn.err.",
    "lg.aud.",
    "pr.acc.kind.",
    "ex2.ds.",
    "wl.send.title",
    "wl.batch.title",
    "ex.ord.title",
    "lg.system",
];

struct Words {
    en: HashMap<String, String>,
    ru: HashMap<String, String>,
}

fn kept(table: &serde_json::Value) -> HashMap<String, String> {
    table
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(key, _)| KEPT.iter().any(|start| key.starts_with(start)))
        .filter_map(|(key, value)| Some((key.clone(), value.as_str()?.to_owned())))
        .collect()
}

fn words() -> &'static Words {
    static WORDS: OnceLock<Words> = OnceLock::new();
    WORDS.get_or_init(|| {
        let catalog: serde_json::Value = serde_json::from_str(CATALOG).unwrap_or_default();
        Words {
            en: kept(&catalog["en"]),
            ru: kept(&catalog["ru"]),
        }
    })
}

fn table(lang: Lang) -> &'static HashMap<String, String> {
    let words = words();
    match lang {
        Lang::En => &words.en,
        Lang::Ru => &words.ru,
    }
}

fn fill(template: &str, vars: &[(&str, &str)]) -> String {
    vars.iter()
        .fold(template.to_owned(), |text, (name, value)| {
            text.replace(&format!("{{{name}}}"), value)
        })
}

/// The text of `key` with its `{name}` places filled; the key itself when the catalog has no such text.
pub fn text(lang: Lang, key: &str, vars: &[(&str, &str)]) -> String {
    table(lang)
        .get(key)
        .map_or_else(|| key.to_owned(), |template| fill(template, vars))
}

/// `key.one|few|many|other` by the count (`other` when the form is missing), `{count}` written as the window
/// writes it.
pub fn plural(lang: Lang, key: &str, n: u64, vars: &[(&str, &str)]) -> String {
    let wanted = format!("{key}.{}", form(lang, n));
    let key = if table(lang).contains_key(&wanted) {
        wanted
    } else {
        format!("{key}.other")
    };
    let count = count_text(lang, n);
    let mut all = vec![("count", count.as_str())];
    all.extend_from_slice(vars);
    text(lang, &key, &all)
}
