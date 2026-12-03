//! The «Audit» tab (L01, ADR 0094): each kind of the reference from the records the commands write, named by what
//! their ids stand for today; other records are not shown.

use super::audit::{
    AuditAction, AuditObject, AuditRequest, AuditResult, AuditSource, AuditWhy, PermitRun,
    audit_page,
};
use crate::db::test_support::{add_project, memory_database};
use crate::db::{ActivityLog, ChainSources, Database, NewRun, Runs};

fn write(database: &Database, records: &[(&str, &str, &str)]) {
    let log = ActivityLog::new(database.clone());
    for (category, action, details) in records {
        log.append(category, action, details).expect("writes");
    }
}

fn project_run(database: &Database) -> String {
    let id = crate::db::new_id();
    Runs::new(database.clone())
        .create(&NewRun {
            id: id.clone(),
            project_id: Some(add_project(database)),
            max_usd: ("300".to_owned(), 0),
            max_actions: 10,
            deadline: "2026-11-13T22:00:00Z".to_owned(),
            approved_at: "2026-11-13T16:00:00Z".to_owned(),
            wallet_ids: Vec::new(),
            allow: Vec::new(),
            retry_of: None,
            plugin: None,
        })
        .expect("creates");
    id
}

#[test]
fn a_permit_is_read_with_its_run_and_limit() {
    let database = memory_database();
    let run = project_run(&database);
    let permit = format!("run={run}; kind=project; limit=300; actions=10");
    write(
        &database,
        &[
            ("runs", "permit", &permit),
            ("runs", "permit", "kind=batch; limit=12.5"),
            (
                "exchanges",
                "order_permit",
                "exchange=gate; orders=2; limit=4",
            ),
            ("runs", "permit", "limit=800; actions=150"),
        ],
    );

    let page = audit_page(&database, &AuditRequest::default(), 50).expect("reads");

    let runs: Vec<(&PermitRun, Option<&str>)> = page
        .rows
        .iter()
        .map(|row| match &row.object {
            AuditObject::Permit { run, limit } => (run, limit.as_ref().map(|l| l.raw.as_str())),
            other => panic!("not a permit: {other:?}"),
        })
        .collect();
    assert!(
        page.rows
            .iter()
            .all(|row| row.action == AuditAction::Permit)
    );
    assert_eq!(runs[0], (&PermitRun::Unknown, Some("800")));
    assert_eq!(runs[1], (&PermitRun::Order, Some("4")));
    assert_eq!(runs[2], (&PermitRun::Batch, Some("125")));
    let project = PermitRun::Project {
        project: "Fictional project".to_owned(),
        plugin: None,
    };
    assert_eq!(runs[3], (&project, Some("300")));
}

/// A refused reveal, a record the tab does not show, two exports and two key checks.
const RECORDS: [(&str, &str, &str); 6] = [
    ("wallets", "reveal_denied", "wallet=gone; chain=evm"),
    ("profiles", "create", "profile=x"),
    (
        "export",
        "ok",
        "set=wallets; rows=3; columns=4; secret_columns=",
    ),
    (
        "export",
        "denied",
        "set=profiles; secret_columns=keys; reason=password",
    ),
    (
        "exchanges",
        "check",
        "exchange=okx; account=gone; result=invalid_key",
    ),
    ("exchanges", "check", "exchange=bybit; result=unreachable"),
];

#[test]
fn reveals_exports_and_key_checks_are_read_with_their_results() {
    let database = memory_database();
    write(&database, &RECORDS);

    let page = audit_page(&database, &AuditRequest::default(), 50).expect("reads");

    let seen: Vec<_> = page
        .rows
        .iter()
        .map(|r| (r.action, r.result, r.why))
        .collect();
    let refused = Some(AuditWhy::Unconfirmed);
    assert_eq!(
        seen,
        [
            (AuditAction::Connect, AuditResult::Failed, None),
            (
                AuditAction::Connect,
                AuditResult::Failed,
                Some(AuditWhy::KeyRefused)
            ),
            (AuditAction::Export, AuditResult::Denied, refused),
            (AuditAction::Export, AuditResult::Ok, None),
            (AuditAction::Reveal, AuditResult::Denied, refused),
        ]
    );
    assert_eq!(page.total, 5);
    let objects: Vec<&AuditObject> = page.rows.iter().map(|row| &row.object).collect();
    assert!(
        matches!(objects[1], AuditObject::Exchange { exchange, account: None } if exchange == "OKX")
    );
    assert!(matches!(objects[3], AuditObject::Export { set } if set == "wallets"));
    assert_eq!(objects[4], &AuditObject::WalletKey { wallet: None });
}

#[test]
fn the_audit_goes_on_before_the_oldest_record_shown() {
    let database = memory_database();
    write(
        &database,
        &[
            ("export", "ok", "set=wallets"),
            ("export", "ok", "set=profiles"),
            ("export", "ok", "set=projects"),
        ],
    );

    let first = audit_page(&database, &AuditRequest::default(), 2).expect("reads");
    let rest = AuditRequest {
        before: first.oldest,
    };
    let rest = audit_page(&database, &rest, 2).expect("reads");

    assert!(first.more);
    assert!(!rest.more);
    assert_eq!(
        rest.rows[0].object,
        AuditObject::Export {
            set: "wallets".to_owned()
        }
    );
}

#[test]
fn a_permit_of_the_book_names_its_run_and_its_limit() {
    let mut bench = crate::runs::testing::Bench::new();
    let names = ["native-ethereum"];
    bench.approve(&bench.permit(&names));
    let mut lone = bench.permit(&names);
    lone.project_id = None;
    bench.approve(&lone);

    let page = audit_page(&bench.database, &AuditRequest::default(), 10).expect("reads");

    let runs: Vec<&AuditObject> = page.rows.iter().map(|row| &row.object).collect();
    assert!(matches!(
        runs[0],
        AuditObject::Permit {
            run: PermitRun::Transfer,
            ..
        }
    ));
    assert!(matches!(
        runs[1],
        AuditObject::Permit { run: PermitRun::Project { project, plugin: None }, limit: Some(l) }
            if project == "Fictional project" && l.raw == "800"
    ));
}

#[test]
fn a_backup_export_is_read_as_an_export_of_the_named_file_and_a_restore_stays_unshown() {
    let database = memory_database();
    write(
        &database,
        &[
            (
                "vault",
                "backup_export",
                "name=obsyd-backup-2026-11-13; kb=842",
            ),
            (
                "vault",
                "backup_restore",
                "profiles=1; wallets=0; exchanges=0",
            ),
        ],
    );
    let page = audit_page(&database, &AuditRequest::default(), 50).expect("reads");
    assert_eq!(page.total, 1);
    let row = &page.rows[0];
    assert_eq!(
        (row.action, row.result, row.why),
        (AuditAction::Export, AuditResult::Ok, None)
    );
    assert_eq!(
        row.object,
        AuditObject::Backup {
            name: "obsyd-backup-2026-11-13".to_owned()
        }
    );
}

#[test]
fn a_shown_source_key_is_read_with_its_network_and_service_of_today() {
    let database = memory_database();
    ChainSources::new(database.clone())
        .insert("evm:1", "https://eth-mainnet.g.alchemy.com/v2")
        .expect("stores");
    write(
        &database,
        &[
            ("settings", "reveal_denied", "network=evm:1; key=yes"),
            ("settings", "reveal_key", "network=evm:1; key=yes"),
            ("settings", "reveal_key", "network=solana; key=yes"),
            ("settings", "reveal_key", "network=evm:424242; key=yes"),
            ("settings", "source_save", "network=evm:1; key=yes"),
        ],
    );

    let page = audit_page(&database, &AuditRequest::default(), 50).expect("reads");

    let shown = |source: Option<(&str, Option<&str>)>| {
        let source = source.map(|(network, service)| AuditSource {
            network: network.to_owned(),
            service: service.map(str::to_owned),
        });
        (AuditResult::Ok, None, AuditObject::SourceKey { source })
    };
    let seen: Vec<_> = page
        .rows
        .iter()
        .map(|r| (r.result, r.why, r.object.clone()))
        .collect();
    let alchemy = Some(("Ethereum", Some("Alchemy")));
    let refused = (
        AuditResult::Denied,
        Some(AuditWhy::Unconfirmed),
        shown(alchemy).2,
    );
    assert_eq!(
        seen,
        [
            shown(None),
            shown(Some(("Solana", None))),
            shown(alchemy),
            refused
        ]
    );
    assert!(page.rows.iter().all(|r| r.action == AuditAction::Reveal));
    assert_eq!(page.total, 4);
}
