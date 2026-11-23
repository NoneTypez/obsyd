//! How the typed amount of a transfer is understood (E06): the wallets that take part, the ones left out and
//! why, the total, and — for a withdrawal — the right of the key and what the account has, before anything is
//! sent (criterion 1).

use super::amount::text;
use super::testing::Bench;
use super::*;
use crate::commands::wallets::TokenAmount;

fn request(
    bench: &Bench,
    direction: TransferDirection,
    token: &str,
    amount: &str,
) -> TransferPlanRequest {
    let scope = bench.scope(direction, None);
    TransferPlanRequest {
        direction,
        exchange: scope.exchange,
        wallet_ids: None,
        account_id: None,
        token: token.to_owned(),
        amount: amount.to_owned(),
        roll: 1,
    }
}

fn plan(bench: &Bench, request: &TransferPlanRequest) -> TransferPlan {
    plan_with(&bench.fixture, request).0.expect("a plan")
}

fn shown(amount: &TokenAmount) -> String {
    text(&(amount.raw.clone(), amount.decimals))
}

#[test]
fn an_exact_deposit_counts_who_can_pay_who_cannot_and_who_has_no_address() {
    let bench = Bench::new();
    let all: Vec<&str> = bench.wallets.iter().map(String::as_str).collect();
    let mut request = request(&bench, TransferDirection::Deposit, "ETH@evm:1", "0.5");
    request.wallet_ids = Some(all.iter().map(|id| (*id).to_owned()).collect());
    let plan = plan(&bench, &request);
    assert_eq!(plan.kind, AmountKind::Exact);
    assert_eq!(plan.from.as_ref().map(shown), Some("0.5".to_owned()));
    // The first holds 1.5 ETH, the second 0.001 (short), the third 2 ETH but no deposit address on Binance.
    assert_eq!((plan.ready, plan.short, plan.no_address), (1, 1, 1));
    assert_eq!(shown(&plan.total), "0.5");
    assert!(plan.valid && !plan.over);
}

#[test]
fn the_whole_balance_of_a_native_coin_keeps_the_gas_reserve() {
    let bench = Bench::new();
    let mut request = request(&bench, TransferDirection::Deposit, "ETH@evm:1", "all");
    request.wallet_ids = Some(vec![bench.wallets[0].clone()]);
    let plan = plan(&bench, &request);
    assert_eq!(plan.kind, AmountKind::All);
    assert_eq!(plan.reserve.as_ref().map(shown), Some("0.002".to_owned()));
    assert_eq!(shown(&plan.total), "1.498");
    // A token is not gas: nothing is kept.
    request.token = "USDC@evm:1".to_owned();
    let plan = plan_with(&bench.fixture, &request).0.expect("a plan");
    assert_eq!((plan.reserve, shown(&plan.total)), (None, "300".to_owned()));
}

#[test]
fn an_address_in_another_network_is_not_an_address_for_this_one() {
    let bench = Bench::new();
    // The second wallet has its address on Ethereum only.
    let mut request = request(&bench, TransferDirection::Deposit, "ETH@evm:42161", "0.1");
    request.wallet_ids = Some(bench.wallets[..2].to_vec());
    let plan = plan(&bench, &request);
    assert_eq!((plan.ready, plan.short, plan.no_address), (1, 0, 1));
    assert_eq!(shown(&plan.total), "0.1");
}

#[test]
fn a_deposit_nobody_can_pay_is_not_valid() {
    let bench = Bench::new();
    let plan = plan(
        &bench,
        &request(&bench, TransferDirection::Deposit, "ETH@evm:1", "50"),
    );
    assert_eq!(plan.ready, 0);
    assert!(!plan.valid);
}

#[test]
fn a_withdrawal_gives_each_recipient_of_the_network_its_amount() {
    let bench = Bench::new();
    let plan = plan(
        &bench,
        &request(&bench, TransferDirection::Withdraw, "USDC@evm:1", "100"),
    );
    // Two EVM wallets take USDC on Ethereum; the Solana wallet is of another network.
    assert_eq!((plan.ready, plan.other_network, plan.short), (2, 1, 0));
    assert_eq!(shown(&plan.total), "200");
    assert_eq!(plan.available.as_ref().map(shown), Some("705.6".to_owned()));
    assert!(plan.valid && !plan.over);
}

#[test]
fn a_withdrawal_above_what_the_account_has_is_over() {
    let bench = Bench::new();
    let plan = plan(
        &bench,
        &request(&bench, TransferDirection::Withdraw, "USDC@evm:1", "400"),
    );
    assert_eq!(shown(&plan.total), "800");
    assert!(plan.over && !plan.valid);
    // A percent is of the account's balance, for each recipient.
    let plan = plan_with(
        &bench.fixture,
        &request(&bench, TransferDirection::Withdraw, "USDC@evm:1", "40%"),
    )
    .0
    .expect("a plan");
    assert_eq!(plan.kind, AmountKind::Percent);
    assert_eq!(shown(&plan.total), "564.48");
    assert!(plan.valid);
}

#[test]
fn a_range_is_random_per_wallet_and_the_same_for_the_same_roll() {
    let bench = Bench::new();
    let mut request = request(
        &bench,
        TransferDirection::Withdraw,
        "USDC@evm:1",
        "100 - 300",
    );
    let first = plan(&bench, &request);
    assert_eq!(first.kind, AmountKind::Range);
    assert_eq!(first.to.as_ref().map(shown), Some("300".to_owned()));
    assert_eq!(plan(&bench, &request), first);
    request.roll = 2;
    assert_ne!(plan(&bench, &request).total, first.total);
}

#[test]
fn a_key_without_the_withdrawal_right_is_an_error_before_anything_is_sent() {
    let bench = Bench::new();
    let mut request = request(&bench, TransferDirection::Withdraw, "USDC@evm:1", "10");
    request.account_id = Some(bench.sub.clone());
    assert_eq!(
        plan_with(&bench.fixture, &request).0,
        Err(ExchangeTransferError::NoWithdrawRight)
    );
}

#[test]
fn a_typed_amount_that_is_not_one_says_why() {
    let bench = Bench::new();
    let cases = [
        ("", ExchangeTransferError::AmountEmpty),
        ("abc", ExchangeTransferError::AmountSyntax),
        ("5 - 10%", ExchangeTransferError::AmountMixed),
        ("5 - 5", ExchangeTransferError::AmountOrder),
        ("101%", ExchangeTransferError::AmountPercent),
        ("0", ExchangeTransferError::AmountZero),
        ("0.1234567", ExchangeTransferError::AmountDecimals),
    ];
    for (amount, expected) in cases {
        let request = request(&bench, TransferDirection::Withdraw, "USDC@evm:1", amount);
        assert_eq!(
            plan_with(&bench.fixture, &request).0,
            Err(expected),
            "{amount:?}"
        );
    }
    let unknown = request(&bench, TransferDirection::Withdraw, "DOGE@evm:1", "1");
    assert_eq!(
        plan_with(&bench.fixture, &unknown).0,
        Err(ExchangeTransferError::UnknownToken)
    );
}
