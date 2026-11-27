//! PL02 criterion 6 (from PL06, ADR 0081, 0082): the control example of PL06 is installed while the sidecar runs and
//! carried out by the runner with the real `ctx`. Its request goes to the fictional `api.example.org` through the
//! SOCKS5 proxy of the target's profile — with the proxy's password from the vault — its claim is a contract call the
//! core checks against the run's contract list, signs and counts, the local chain takes it, and both steps of the
//! manifest are lines of the run log.

mod common;

use common::plugin::{PluginBench, fixture, plugin_bench};
use common::plugin_site::site;
use common::proxy::socks5_to;
use obsyd_core::db::{
    AllowKind, Allowed, NewProfile, NewProxy, Profiles, Proxies, RunStatus, Runs, Wallets,
};
use obsyd_core::vault::SecretBytes;

const DROP: &str = "0x000000000000000000000000000000000000e0a1";
const PROXY_LOGIN: &str = "user14";
const PROXY_PASSWORD: &str = "harbor-lamp-42";

/// Puts the bench's wallet into a profile behind a SOCKS5 proxy with a login and a password in the vault.
fn profile_behind(bench: &PluginBench, proxy_port: u16) {
    let password = SecretBytes::new(PROXY_PASSWORD.as_bytes().to_vec());
    let secret = bench
        .bench
        .vault
        .call(|v| v.put_proxy_password(password))
        .0
        .expect("stores the password");
    let database = bench.database();
    let proxy = Proxies::new(database.clone())
        .add(NewProxy {
            scheme: "socks5".to_owned(),
            host: "127.0.0.1".to_owned(),
            port: proxy_port,
            login: Some(PROXY_LOGIN.to_owned()),
            secret_id: Some(secret),
        })
        .expect("a proxy");
    let profile = Profiles::new(database.clone())
        .create(NewProfile {
            label: "Farm 001".to_owned(),
            group_id: None,
            proxy_id: Some(proxy),
            notes: String::new(),
        })
        .expect("a profile");
    Wallets::new(database)
        .assign(&bench.bench.wallet, Some(&profile))
        .expect("assigns");
}

#[test]
fn the_example_installs_while_the_sidecar_runs_and_the_runner_carries_out_both_steps() {
    let bench = plugin_bench(true);
    let page = site(r#"{"eligible":true}"#);
    let (proxy_port, seen) = socks5_to(PROXY_LOGIN, PROXY_PASSWORD, Some(page.port));
    profile_behind(&bench, proxy_port);
    bench.bench.chain.allow_calls(DROP);
    let installed = bench.install(&fixture("example"), None).expect("installs");
    bench.enable(&installed);
    let allow = vec![Allowed {
        kind: AllowKind::Contract,
        chain_key: "evm:1".to_owned(),
        address: DROP.to_owned(),
    }];
    let run = bench.allow_run(&installed, std::slice::from_ref(&bench.bench.wallet), allow);
    bench.run(&run).expect("runs");
    let steps = bench.steps(&run);
    let done: Vec<&str> = steps
        .iter()
        .filter(|(_, key)| key == "itemDone")
        .map(|(step, _)| step.as_str())
        .collect();
    assert_eq!(
        done,
        ["eligibility", "claim"],
        "two steps in the run log: {steps:?}"
    );
    assert!(
        steps.iter().any(|(_, key)| key == "signed"),
        "the claim is an action of the run"
    );
    let events = Runs::new(bench.database()).events(&run).expect("reads");
    assert!(
        events
            .iter()
            .any(|event| event.message.contains("kind=call"))
    );
    assert_eq!(
        Runs::new(bench.database())
            .get(&run)
            .expect("the run")
            .status,
        RunStatus::Done
    );
    let taken = bench.bench.chain.taken();
    assert_eq!(taken.len(), 1, "the chain took the claim");
    assert_eq!(taken[0].from, bench.bench.address.to_lowercase());
    let paths = page.paths.lock().expect("the paths").clone();
    assert_eq!(
        paths,
        [format!("/drop/eligibility?address={}", bench.bench.address)]
    );
    let told = seen.lock().expect("the proxy").clone();
    assert_eq!(told, [(PROXY_LOGIN.to_owned(), PROXY_PASSWORD.to_owned())]);
}
