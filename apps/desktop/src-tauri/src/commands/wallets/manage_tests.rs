//! Assigning and deleting wallets (W05, ADR 0046) on a real database: one transaction each, a broken rule changes
//! nothing, the log names counts and networks only.

use super::manage::{AssignWallets, assign_with, delete_with};
use super::{ChainKey, GenerateWallets, WalletError, generate_with};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::{
    ActivityLog, BalanceUpdate, Balances, NewProfile, Profiles, WalletDetail, Wallets,
};
use crate::vault::VaultError;

fn wallets(fixture: &Fixture, count: u32) -> Vec<String> {
    let request = GenerateWallets {
        chain: ChainKey::Evm,
        count,
    };
    let (made, _) = fixture.call(|v| Ok(generate_with(v, &request)));
    let made = made.expect("runs").expect("generates");
    made.into_iter().map(|w| w.id).collect()
}

fn profile(fixture: &Fixture, name: &str) -> String {
    let (id, _) = fixture.call(|v| {
        Ok(Profiles::new(v.store_mut().database()).create(NewProfile {
            label: name.to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        }))
    });
    id.expect("runs").expect("creates")
}

fn owner(fixture: &Fixture, wallet: &str) -> Option<String> {
    let (found, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).get(wallet)));
    found.expect("runs").expect("reads").profile_id
}

fn assign(fixture: &Fixture, ids: &[&String], to: Option<&String>) -> Result<(), WalletError> {
    let request = AssignWallets {
        wallet_ids: ids.iter().map(|id| (*id).clone()).collect(),
        profile_id: to.cloned(),
    };
    fixture
        .call(|v| Ok(assign_with(v, &request)))
        .0
        .expect("runs")
}

fn remove(fixture: &Fixture, ids: &[&String]) -> Result<(), WalletError> {
    let ids: Vec<String> = ids.iter().map(|id| (*id).clone()).collect();
    fixture.call(|v| Ok(delete_with(v, &ids))).0.expect("runs")
}

fn log(fixture: &Fixture) -> Vec<String> {
    let (entries, _) = fixture.call(|v| Ok(ActivityLog::new(v.store_mut().database()).recent(20)));
    let entries = entries.expect("runs").expect("reads");
    entries
        .into_iter()
        .map(|e| format!("{} {} {}", e.category, e.action, e.details))
        .collect()
}

#[test]
fn wallets_go_to_a_profile_and_back_to_the_pool() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let farm = profile(&fixture, "Farm 101");
    assign(&fixture, &[&ids[0]], Some(&farm)).expect("assigns");
    assert_eq!(owner(&fixture, &ids[0]), Some(farm));
    assign(&fixture, &[&ids[0]], None).expect("returns to the pool");
    assert_eq!(owner(&fixture, &ids[0]), None);
    let log = log(&fixture);
    assert_eq!(log[0], "wallets assign count=1; to=pool");
    assert_eq!(log[1], "wallets assign count=1; to=profile");
}

#[test]
fn a_second_wallet_of_a_network_is_refused_and_nothing_changes() {
    let fixture = opened();
    let ids = wallets(&fixture, 3);
    let (farm, other) = (profile(&fixture, "Farm 101"), profile(&fixture, "Farm 102"));
    assign(&fixture, &[&ids[0]], Some(&farm)).expect("assigns");
    let taken = assign(&fixture, &[&ids[1]], Some(&farm));
    assert_eq!(taken, Err(WalletError::ProfileChainTaken));
    assert_eq!(owner(&fixture, &ids[1]), None);
    // two wallets of one network in one request: the first is not kept either
    let both = assign(&fixture, &[&ids[1], &ids[2]], Some(&other));
    assert_eq!(both, Err(WalletError::ProfileChainTaken));
    assert_eq!(owner(&fixture, &ids[1]), None);
    assert_eq!(
        log(&fixture).len(),
        2,
        "generation and the first assignment only"
    );
}

#[test]
fn an_unknown_profile_or_wallet_is_refused_and_nothing_changes() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let ghost = "00000000-0000-4000-8000-00000000dead".to_owned();
    let farm = profile(&fixture, "Farm 101");
    assert_eq!(
        assign(&fixture, &[&ids[0]], Some(&ghost)),
        Err(WalletError::UnknownProfile)
    );
    assert_eq!(
        assign(&fixture, &[&ids[0], &ghost], Some(&farm)),
        Err(WalletError::UnknownWallet)
    );
    assert_eq!(owner(&fixture, &ids[0]), None);
}

#[test]
fn deleting_takes_the_wallets_their_balances_and_their_keys() {
    let fixture = opened();
    let ids = wallets(&fixture, 3);
    let (written, _) = fixture.call(|v| {
        let rows: Vec<BalanceUpdate> = ids.iter().map(|id| eth(id)).collect();
        Ok(Balances::new(v.store_mut().database()).write(&rows, "2026-11-20T10:00:00Z"))
    });
    written.expect("runs").expect("writes");
    let secret = secret_of(&fixture, &ids[0]);

    remove(&fixture, &[&ids[0], &ids[1]]).expect("deletes");
    let (left, _) = fixture.call(|v| {
        let database = v.store_mut().database();
        let detail = WalletDetail::new(database.clone());
        let assets = detail.assets(&ids[0]).expect("reads").len();
        let kept = detail.assets(&ids[2]).expect("reads").len();
        let count = Wallets::new(database).list().expect("lists").len();
        Ok((assets, kept, count, v.evm_public_key(secret)))
    });
    let (assets, kept, count, key) = left.expect("runs");
    assert_eq!((assets, kept, count), (0, 1, 1));
    assert_eq!(key.err(), Some(VaultError::UnknownSecret));
    assert_eq!(log(&fixture)[0], "wallets delete count=2; chains=evm");
}

#[test]
fn an_unknown_wallet_stops_the_whole_deletion() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let secret = secret_of(&fixture, &ids[0]);
    let ghost = "00000000-0000-4000-8000-00000000dead".to_owned();
    assert_eq!(
        remove(&fixture, &[&ids[0], &ghost]),
        Err(WalletError::UnknownWallet)
    );
    assert_eq!(owner(&fixture, &ids[0]), None, "the wallet is still there");
    let (key, _) = fixture.call(|v| Ok(v.evm_public_key(secret)));
    assert!(key.expect("runs").is_ok(), "its key is still there");
}

#[test]
fn a_locked_vault_neither_assigns_nor_deletes() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let _ = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(assign(&fixture, &[&ids[0]], None), Err(WalletError::Locked));
    assert_eq!(remove(&fixture, &[&ids[0]]), Err(WalletError::Locked));
}

fn eth(wallet: &str) -> BalanceUpdate {
    BalanceUpdate {
        wallet_id: wallet.to_owned(),
        chain_key: "evm:1".to_owned(),
        asset: "ETH".to_owned(),
        amount_raw: "1".to_owned(),
        decimals: 18,
        keep_zero: true,
    }
}

fn secret_of(fixture: &Fixture, wallet: &str) -> crate::vault::SecretId {
    let (found, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).get(wallet)));
    found.expect("runs").expect("reads").secret_id
}

#[test]
fn the_list_names_the_profile_of_an_assigned_wallet_by_id_and_name() {
    let fixture = opened();
    let ids = wallets(&fixture, 1);
    let farm = profile(&fixture, "Farm 101");
    assign(&fixture, &[&ids[0]], Some(&farm)).expect("assigns");
    let (rows, _) = fixture.call(|v| Ok(super::list_with(v)));
    let row = rows.expect("runs").expect("lists").remove(0);
    assert_eq!(row.profile_id.as_deref(), Some(farm.as_str()));
    assert_eq!(row.profile.as_deref(), Some("Farm 101"));
}

/// Q59 (3), RN01a: a wallet of a running run keeps its key until the run ends; its finished runs do not hold it.
#[test]
fn a_wallet_of_a_running_run_is_not_deleted() {
    use crate::db::{NewRun, Runs, new_id, test_support::add_project};
    let fixture = opened();
    let ids = wallets(&fixture, 2);
    let (database, _) = fixture.call(|v| Ok(v.store_mut().database()));
    let database = database.expect("runs");
    let run = NewRun {
        plugin: None,
        id: new_id(),
        project_id: Some(add_project(&database)),
        max_usd: ("800".to_owned(), 0),
        max_actions: 150,
        deadline: "2026-11-22T00:00:00Z".to_owned(),
        approved_at: "2026-11-21T18:00:00Z".to_owned(),
        wallet_ids: vec![ids[0].clone()],
        allow: Vec::new(),
        retry_of: None,
    };
    let runs = Runs::new(database);
    runs.create(&run).expect("writes the run");
    assert_eq!(
        remove(&fixture, &[&ids[1], &ids[0]]),
        Err(WalletError::InActiveRun)
    );
    assert_eq!(owner(&fixture, &ids[1]), None, "nothing was deleted");
    runs.interrupt_running("2026-11-21T19:00:00Z", &[])
        .expect("ends the run");
    assert_eq!(remove(&fixture, &[&ids[0]]), Ok(()));
}
