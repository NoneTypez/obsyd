//! A batch of wallets for the generation dialog (W03, ADR 0044): every chosen network in one transaction, progress
//! as counts only, a cancel that rolls the whole batch back.

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};

use super::generate::{GenerateBatch, generate_batch_with, generation_networks};
use super::{ChainKey, GeneratedCount, WalletError};
use crate::commands::test_fixture::{Fixture, opened};
use crate::db::Wallets;

fn batch(count: u32) -> GenerateBatch {
    GenerateBatch {
        chains: vec![ChainKey::Evm],
        count,
    }
}

fn stored(fixture: &Fixture) -> Vec<String> {
    let (list, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let list = list.expect("runs").expect("lists");
    list.into_iter().map(|w| w.address).collect()
}

#[test]
fn the_core_offers_the_networks_it_can_make_keys_for() {
    assert_eq!(
        generation_networks(),
        vec![
            ChainKey::Evm,
            ChainKey::Bitcoin,
            ChainKey::Solana,
            ChainKey::Cosmos,
            ChainKey::Ton,
            ChainKey::Sui
        ]
    );
}

#[test]
fn a_hundred_wallets_go_into_the_pool_each_with_its_own_address() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &batch(100), &cancel, &mut |_, _| ())));
    let report = report.expect("runs").expect("generates");
    assert_eq!(
        report.created,
        vec![GeneratedCount {
            chain: ChainKey::Evm,
            count: 100
        }]
    );
    let addresses = stored(&fixture);
    assert_eq!(addresses.len(), 100);
    assert_eq!(addresses.iter().collect::<HashSet<_>>().len(), 100);
}

#[test]
fn progress_rises_to_the_total_and_carries_counts_only() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let mut seen: Vec<(u32, u32)> = Vec::new();
    let (report, _) = fixture.call(|v| {
        Ok(generate_batch_with(
            v,
            &batch(250),
            &cancel,
            &mut |done, total| {
                seen.push((done, total));
            },
        ))
    });
    report.expect("runs").expect("generates");
    assert!(seen.iter().all(|&(_, total)| total == 250));
    assert!(seen.windows(2).all(|pair| pair[0].0 < pair[1].0));
    assert_eq!(seen.last(), Some(&(250, 250)));
    assert!(seen.len() <= 101, "at most every 1 %: {}", seen.len());
}

#[test]
fn a_cancel_midway_rolls_the_whole_batch_back() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let (report, _) = fixture.call(|v| {
        Ok(generate_batch_with(
            v,
            &batch(200),
            &cancel,
            &mut |done, _| {
                if done >= 50 {
                    cancel.store(true, Ordering::SeqCst);
                }
            },
        ))
    });
    assert_eq!(report.expect("runs"), Err(WalletError::Cancelled));
    assert!(stored(&fixture).is_empty());
}

#[test]
fn a_count_outside_one_to_a_thousand_or_no_network_is_refused() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let none = GenerateBatch {
        chains: Vec::new(),
        count: 5,
    };
    for request in [batch(0), batch(1001), none] {
        let (report, _) =
            fixture.call(|v| Ok(generate_batch_with(v, &request, &cancel, &mut |_, _| ())));
        assert_eq!(report.expect("runs"), Err(WalletError::CountOutOfRange));
    }
    assert!(stored(&fixture).is_empty());
}

#[test]
fn a_locked_vault_makes_nothing() {
    let fixture = opened();
    let (locked, _) = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    locked.expect("locks");
    let cancel = AtomicBool::new(false);
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &batch(3), &cancel, &mut |_, _| ())));
    assert_eq!(report.expect("runs"), Err(WalletError::Locked));
}

#[test]
fn bitcoin_wallets_get_p2wpkh_addresses_of_their_own_keys() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let request = GenerateBatch {
        chains: vec![ChainKey::Evm, ChainKey::Bitcoin],
        count: 3,
    };
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &request, &cancel, &mut |_, _| ())));
    let report = report.expect("runs").expect("generates");
    assert_eq!(
        report.created,
        vec![
            GeneratedCount {
                chain: ChainKey::Evm,
                count: 3
            },
            GeneratedCount {
                chain: ChainKey::Bitcoin,
                count: 3
            }
        ]
    );
    let (list, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let bitcoin: Vec<String> = list
        .expect("runs")
        .expect("lists")
        .into_iter()
        .filter(|w| w.chain_key == "bitcoin")
        .map(|w| w.address)
        .collect();
    assert_eq!(bitcoin.len(), 3);
    assert_eq!(bitcoin.iter().collect::<HashSet<_>>().len(), 3);
    assert!(
        bitcoin
            .iter()
            .all(|a| a.starts_with("bc1q") && a.len() == 42)
    );
}

#[test]
fn solana_wallets_get_base58_addresses_of_their_own_keys() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let request = GenerateBatch {
        chains: vec![ChainKey::Solana],
        count: 3,
    };
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &request, &cancel, &mut |_, _| ())));
    let report = report.expect("runs").expect("generates");
    assert_eq!(
        report.created,
        vec![GeneratedCount {
            chain: ChainKey::Solana,
            count: 3
        }]
    );
    let (list, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let solana: Vec<String> = list
        .expect("runs")
        .expect("lists")
        .into_iter()
        .filter(|w| w.chain_key == "solana")
        .map(|w| w.address)
        .collect();
    assert_eq!(solana.iter().collect::<HashSet<_>>().len(), 3);
    for address in &solana {
        let parsed = crate::signer::solana::SolanaAddress::parse(address).expect("an address");
        assert_eq!(&parsed.to_string(), address);
    }
}

#[test]
fn ton_wallets_get_the_non_bounceable_addresses_of_their_w5r1_contracts() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let request = GenerateBatch {
        chains: vec![ChainKey::Ton],
        count: 3,
    };
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &request, &cancel, &mut |_, _| ())));
    let report = report.expect("runs").expect("generates");
    assert_eq!(
        report.created,
        vec![GeneratedCount {
            chain: ChainKey::Ton,
            count: 3
        }]
    );
    let (list, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let ton: Vec<String> = list
        .expect("runs")
        .expect("lists")
        .into_iter()
        .filter(|w| w.chain_key == "ton")
        .map(|w| w.address)
        .collect();
    assert_eq!(ton.iter().collect::<HashSet<_>>().len(), 3);
    for address in &ton {
        let parsed = crate::signer::ton::TonAddress::parse(address).expect("an address");
        assert_eq!(&parsed.to_string(), address);
        assert!(address.starts_with("UQ"), "{address}");
    }
}

#[test]
fn cosmos_wallets_get_account_addresses_of_their_own_keys() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let request = GenerateBatch {
        chains: vec![ChainKey::Cosmos],
        count: 3,
    };
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &request, &cancel, &mut |_, _| ())));
    let report = report.expect("runs").expect("generates");
    assert_eq!(
        report.created,
        vec![GeneratedCount {
            chain: ChainKey::Cosmos,
            count: 3
        }]
    );
    let (list, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let cosmos: Vec<String> = list
        .expect("runs")
        .expect("lists")
        .into_iter()
        .filter(|w| w.chain_key == "cosmos")
        .map(|w| w.address)
        .collect();
    assert_eq!(cosmos.iter().collect::<HashSet<_>>().len(), 3);
    for address in &cosmos {
        let parsed = crate::signer::cosmos::CosmosAddress::parse(address).expect("an address");
        assert_eq!(&parsed.to_string(), address);
    }
}

#[test]
fn sui_wallets_get_addresses_of_their_own_keys() {
    let fixture = opened();
    let cancel = AtomicBool::new(false);
    let request = GenerateBatch {
        chains: vec![ChainKey::Sui],
        count: 3,
    };
    let (report, _) =
        fixture.call(|v| Ok(generate_batch_with(v, &request, &cancel, &mut |_, _| ())));
    let report = report.expect("runs").expect("generates");
    assert_eq!(
        report.created,
        vec![GeneratedCount {
            chain: ChainKey::Sui,
            count: 3
        }]
    );
    let (list, _) = fixture.call(|v| Ok(Wallets::new(v.store_mut().database()).list()));
    let sui: Vec<String> = list
        .expect("runs")
        .expect("lists")
        .into_iter()
        .filter(|w| w.chain_key == "sui")
        .map(|w| w.address)
        .collect();
    assert_eq!(sui.iter().collect::<HashSet<_>>().len(), 3);
    for address in &sui {
        let parsed = crate::signer::sui::SuiAddress::parse(address).expect("an address");
        assert_eq!(&parsed.to_string(), address);
    }
}
