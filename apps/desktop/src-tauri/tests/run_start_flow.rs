//! RN03 (ADR 0087): a run started the way «Start run» starts it — the plan of the project's profiles, the typed
//! number, the plugin's current version pinned and the contracts of its manifest as the only allow list — is
//! carried out by the runner with the real sidecar: the control example claims through the profile's proxy and the
//! chain takes exactly that one call. Without the typed number nothing is written.

mod common;

use common::plugin::{fixture, plugin_bench};
use common::plugin_profile::{PROXY_LOGIN, PROXY_PASSWORD};
use common::plugin_site::site;
use common::proxy::socks5_to;
use obsyd_core::commands::{
    RunLimitsInput, RunRequest, StartRun, StartRunError, TargetsOn, plan_with, start_with,
};
use obsyd_core::db::{NewProject, Projects, RunStatus, Runs};
use obsyd_core::vault::{Clock, SystemClock};

const DROP: &str = "0x000000000000000000000000000000000000e0a1";

#[test]
fn a_started_run_claims_through_the_manifest_contract_only() {
    let bench = plugin_bench(true);
    let page = site(r#"{"eligible":true}"#);
    let (proxy_port, _) = socks5_to(PROXY_LOGIN, PROXY_PASSWORD, Some(page.port));
    bench.profile_behind(proxy_port);
    bench.bench.chain.allow_calls(DROP);
    let installed = bench.install(&fixture("example"), None).expect("installs");
    bench.enable(&installed);
    let database = bench.database();
    let project = Projects::new(database.clone())
        .create(NewProject {
            name: "Example Drop".to_owned(),
            description: String::new(),
            status: "claim".to_owned(),
            chains: vec!["evm".to_owned()],
        })
        .expect("a project");
    let request = RunRequest {
        project_id: project,
        plugin_id: installed.plugin_id.clone(),
        on: TargetsOn::Profiles,
        group_id: None,
        count: 50,
    };
    let plan = plan_with(&database, &request).expect("plans");
    assert_eq!(plan.steps, ["eligibility", "claim"]);
    assert_eq!(plan.targets.len(), 1);
    let start = |typed| {
        let run = StartRun {
            request: request.clone(),
            limits: RunLimitsInput {
                max_usd: Some("800".to_owned()),
                max_actions: Some(150),
                hours: Some(6),
            },
            typed,
        };
        bench
            .bench
            .vault
            .call(|v| {
                Ok(start_with(
                    v,
                    &bench.bench.book,
                    &database,
                    &run,
                    SystemClock.now_ms(),
                ))
            })
            .0
            .expect("the vault")
    };
    assert_eq!(start(50), Err(StartRunError::WrongCount));
    let run = start(1).expect("starts");

    bench.run(&run).expect("runs");

    let record = Runs::new(database).get(&run).expect("the run");
    assert_eq!(record.status, RunStatus::Done);
    assert_eq!(
        bench.bench.chain.taken().len(),
        1,
        "the chain took the claim"
    );
}
