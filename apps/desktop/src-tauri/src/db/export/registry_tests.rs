//! The registry follows the frozen reference (`prototype/exportdata.js`, ADR 0033): the same data sets, the same
//! columns in the same order, the same secret columns, and every name has a label in the string catalog.

use std::collections::BTreeSet;

use super::registry::{ALL_SETS, Gate, PENDING_COLUMNS, PENDING_SETS, set_def};

/// Copied from the reference: `*` marks a secret column (gated by the password and the word).
const REFERENCE: [(&str, &str); 17] = [
    (
        "wallets",
        "address network label profile balances value_usd updated private_key*",
    ),
    (
        "profiles",
        "name group notes wallets balances proxy proxy_login proxy_password* accounts account_secrets* private_keys* progress value_usd",
    ),
    (
        "balances",
        "wallet network token amount price_usd value_usd",
    ),
    (
        "transactions",
        "wallet network hash direction token amount fee status time",
    ),
    (
        "exchanges",
        "exchange account kind uid permissions status value_usd api_key* api_secret* passphrase*",
    ),
    (
        "exchange_balances",
        "exchange account token free locked value_usd",
    ),
    (
        "exchange_addresses",
        "wallet exchange account network address memo source",
    ),
    (
        "projects",
        "name networks status tasks profiles done notes updated",
    ),
    (
        "project_tasks",
        "project task plugin order done_profiles profiles",
    ),
    (
        "project_volume",
        "project profile transactions volume_usd fees_usd",
    ),
    (
        "runs",
        "run project plugin version status targets done failed max_usd max_actions spent_usd started finished",
    ),
    ("run_events", "time run level step message item attempt"),
    ("audit", "time action object result"),
    ("plugins", "name version hash enabled requests used_in"),
    ("settings", "area name value service_api_key*"),
    ("prices", "token price_usd change_24h updated"),
    ("snapshots", "time network value_usd"),
];

fn catalog() -> serde_json::Value {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/core/i18n/strings.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("the catalog is readable"))
        .expect("the catalog is JSON")
}

#[test]
fn the_data_sets_and_their_columns_are_those_of_the_reference() {
    let ours: Vec<(String, String)> = ALL_SETS
        .iter()
        .map(|set| {
            let def = set_def(*set);
            let columns: Vec<String> = def
                .columns
                .iter()
                .map(|c| {
                    format!(
                        "{}{}",
                        c.key,
                        if matches!(c.gate, Gate::Secret(_)) {
                            "*"
                        } else {
                            ""
                        }
                    )
                })
                .collect();
            (def.id.to_owned(), columns.join(" "))
        })
        .collect();
    let reference: Vec<(String, String)> = REFERENCE
        .iter()
        .map(|(id, cols)| ((*id).to_owned(), (*cols).to_owned()))
        .collect();
    assert_eq!(ours, reference);
}

#[test]
fn every_set_and_column_has_a_label_in_both_languages() {
    let catalog = catalog();
    for set in ALL_SETS {
        let def = set_def(set);
        let mut keys = vec![
            format!("ex2.ds.{}", def.id),
            format!("ex2.ds.{}.note", def.id),
        ];
        keys.extend(def.columns.iter().map(|c| format!("ex2.col.{}", c.key)));
        for key in keys {
            for lang in ["en", "ru"] {
                assert!(catalog[lang][&key].is_string(), "{lang} lacks {key}");
            }
        }
    }
}

#[test]
fn the_set_ids_are_unique_and_serialize_as_their_catalog_names() {
    let ids: BTreeSet<&str> = ALL_SETS.iter().map(|s| set_def(*s).id).collect();
    assert_eq!(ids.len(), ALL_SETS.len());
    for set in ALL_SETS {
        assert_eq!(
            serde_json::to_string(&set).expect("serializes"),
            format!("\"{}\"", set_def(set).id)
        );
    }
}

/// The columns and sets that have no source in the database yet, each with the task that brings it.
#[test]
fn the_columns_without_a_source_yet_are_exactly_these() {
    let columns: Vec<String> = PENDING_COLUMNS
        .iter()
        .map(|(set, key, task)| format!("{set}.{key}:{task}"))
        .collect();
    assert_eq!(
        columns,
        [
            "exchanges.status:E04",
            "exchanges.value_usd:E04",
            "exchanges.api_key:E01",
            "exchange_addresses.source:E05",
            "plugins.requests:PL01",
        ]
    );
    let sets: Vec<String> = PENDING_SETS
        .iter()
        .map(|(set, task)| format!("{set}:{task}"))
        .collect();
    assert_eq!(sets, ["exchange_balances:E04", "project_volume:J03"]);
}
