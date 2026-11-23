//! The smart amount (E06, W09 criterion 1): the cases of the prototype's `tools/p2/amount.test.mjs`, with the
//! amounts the prototype's `amount.js` gives (computed once from it), here in exact decimals.

use super::amount::{
    ALL_WORDS, AmountError, Draw, Fit, Kind, Parsed, amount_for, fit, parse, random, text,
};

fn p(input: &str) -> Parsed {
    parse(input, 8).unwrap_or_else(|error| panic!("{input:?}: {error:?}"))
}

fn err(input: &str, max_decimals: u32) -> AmountError {
    match parse(input, max_decimals) {
        Ok(parsed) => panic!("{input:?} must fail, got {:?}", parsed.kind),
        Err(error) => error,
    }
}

fn amount(value: &str) -> (String, u32) {
    crate::db::decimal::parse_decimal_text(value).expect("a decimal")
}

fn of(
    input: &str,
    balance: &str,
    reserve: &str,
    seed: u32,
    key: &str,
    max_decimals: u32,
) -> String {
    let parsed = parse(input, max_decimals).expect("parses");
    let reserve = amount(reserve);
    let draw = Draw {
        seed,
        key,
        max_decimals,
        reserve: &reserve,
    };
    text(&amount_for(&parsed, &amount(balance), &draw))
}

#[test]
fn every_accepted_form() {
    let exact = p("0.5");
    assert_eq!(
        (
            exact.kind,
            text(&exact.from),
            exact.to.is_none(),
            exact.decimals
        ),
        (Kind::Exact, "0.5".to_owned(), true, 1)
    );
    assert_eq!(
        text(&p("0,5").from),
        "0.5",
        "a comma is a decimal separator"
    );
    assert_eq!(p("  12  ").kind, Kind::Exact, "spaces around are free");
    assert_eq!(p("25%").kind, Kind::Percent);
    assert_eq!(text(&p("25 %").from), "25", "a space before % is free");
    assert_eq!(p("100%").kind, Kind::Percent, "100% is allowed");
}

#[test]
fn every_accepted_range_and_word() {
    let range = p("0.002 - 0.15");
    assert_eq!(
        (
            range.kind,
            text(&range.from),
            range.to.as_ref().map(text),
            range.decimals
        ),
        (Kind::Range, "0.002".to_owned(), Some("0.15".to_owned()), 3)
    );
    for dashes in ["0.002-0.15", "0.002\u{2013}0.15", "0.002 \u{2014} 0.15"] {
        assert_eq!(p(dashes).kind, Kind::Range, "{dashes}");
    }
    assert_eq!(
        p("0,002 - 0,15").to.as_ref().map(text),
        Some("0.15".to_owned())
    );
    let percents = p("10% - 30%");
    assert_eq!(
        (
            percents.kind,
            text(&percents.from),
            percents.to.as_ref().map(text)
        ),
        (Kind::RangePercent, "10".to_owned(), Some("30".to_owned()))
    );
    for word in [
        "all",
        "ALL",
        "max",
        "\u{432}\u{441}\u{451}",
        "\u{412}\u{421}\u{415}",
    ] {
        assert_eq!(p(word).kind, Kind::All, "{word} means all");
    }
}

#[test]
fn every_error_with_its_code() {
    for empty in ["", "   "] {
        assert_eq!(err(empty, 8), AmountError::Empty);
    }
    let syntax = [
        "abc",
        "1..2",
        "1 2",
        "0.5 eth",
        "-5",
        "1-",
        "1 - 2 - 3",
        "%",
        "5%%",
        ".5",
        "1.",
        "10-30%x",
    ];
    for input in syntax {
        assert_eq!(err(input, 8), AmountError::Syntax, "{input}");
    }
    for input in ["5 - 10%", "5% - 10", "10-30%"] {
        assert_eq!(err(input, 8), AmountError::Mixed, "{input}");
    }
    for input in ["0.15 - 0.002", "5 - 5", "30% - 10%"] {
        assert_eq!(err(input, 8), AmountError::Order, "{input}");
    }
    for input in ["101%", "10% - 150%"] {
        assert_eq!(err(input, 8), AmountError::Percent, "{input}");
    }
    for input in ["0", "0%", "0 - 5", "0.000"] {
        assert_eq!(err(input, 8), AmountError::Zero, "{input}");
    }
    assert_eq!(err("0.123456789", 8), AmountError::Decimals);
    assert_eq!(err("1 - 2.123", 2), AmountError::Decimals);
    assert_eq!(
        p("0.12345678").kind,
        Kind::Exact,
        "exactly the token precision"
    );
}

#[test]
fn what_a_wallet_gets() {
    let cases = [
        ("0.5", "3", "0", "0.5"),
        ("25%", "4", "0", "1"),
        ("33%", "1", "0", "0.33"),
        ("all", "3.25", "0.002", "3.248"),
        ("all", "0.001", "0.002", "0"),
        ("12.5%", "0.123456789", "0", "0.015432"),
        ("100%", "7.7777777", "0", "7.777777"),
        ("all", "5", "0", "5"),
    ];
    for (input, balance, reserve, expected) in cases {
        assert_eq!(
            of(input, balance, reserve, 1, "", 8),
            expected,
            "{input} of {balance}"
        );
    }
    // A balance in base units of 18 decimals stays exact.
    assert_eq!(of("50%", "1.000000000000000001", "0", 1, "", 8), "0.5");
}

#[test]
fn the_draw_is_the_one_of_the_prototype() {
    let draws: [(u32, &str, u32); 6] = [
        (1, "a", 102_022_008),
        (1, "b", 1_921_448_110),
        (3, "w1", 2_696_179),
        (0, "", 3_939_079_871),
        (7, "0b9f3a52-6f0e-4d0c-9a53-1c2d3e4f5a6b", 1_943_469_504),
        (4_294_967_295, "w0", 1_582_017_769),
    ];
    for (seed, key, expected) in draws {
        assert_eq!(random(seed, key), expected, "{seed}:{key}");
    }
}

#[test]
fn a_range_gives_each_wallet_its_own_amount_inside_it() {
    let cases = [
        ("0.002 - 0.15", "5", 3, "w1", 8, "0.002"),
        ("0.002 - 0.15", "5", 3, "w2", 8, "0.03"),
        ("1 - 2", "9", 3, "w1", 8, "1.001"),
        ("10% - 30%", "5", 3, "w1", 8, "0.500627"),
        ("10% - 30%", "5", 3, "w7", 8, "0.68617"),
        ("100 - 400", "705.6", 1, "w0", 6, "252.866"),
        ("0.5 - 1.25", "3", 2, "k", 2, "1.2"),
        ("1 - 2.123", "9", 5, "z", 6, "1.157"),
    ];
    for (input, balance, seed, key, decimals, expected) in cases {
        assert_eq!(
            of(input, balance, "0", seed, key, decimals),
            expected,
            "{input} for {key}"
        );
    }
    let (low, high) = (amount("0.002"), amount("0.15"));
    let mut seen = std::collections::BTreeSet::new();
    for at in 0..200 {
        let value = of("0.002 - 0.15", "5", "0", 3, &format!("w{at}"), 8);
        let exact = amount(&value);
        let inside = crate::db::decimal::compare_decimals((&exact.0, exact.1), (&low.0, low.1))
            .is_ge()
            && crate::db::decimal::compare_decimals((&exact.0, exact.1), (&high.0, high.1)).is_le();
        assert!(inside, "{value} stays inside");
        assert!(exact.1 <= 3, "{value} has the finest decimals typed (3)");
        seen.insert(value);
    }
    assert!(seen.len() > 60, "wallets get mostly different amounts");
    assert_eq!(
        of("0.002 - 0.15", "5", "0", 1, "w5", 8),
        of("0.002 - 0.15", "5", "0", 1, "w5", 8),
        "the same seed gives the same amount"
    );
    assert_ne!(
        of("0.002 - 0.15", "5", "0", 1, "w5", 8),
        of("0.002 - 0.15", "5", "0", 2, "w5", 8),
        "another seed gives another"
    );
}

fn fit_of(input: &str, balance: &str, reserve: &str) -> Fit {
    let parsed = p(input);
    let (balance, reserve) = (amount(balance), amount(reserve));
    let draw = Draw {
        seed: 1,
        key: "a",
        max_decimals: 8,
        reserve: &reserve,
    };
    let value = amount_for(&parsed, &balance, &draw);
    fit(&parsed, &value, &balance, &reserve)
}

#[test]
fn a_source_that_cannot_cover_the_amount_is_low_and_nothing_is_zero() {
    assert_eq!(fit_of("5", "10", "0"), Fit::Ok);
    assert_eq!(fit_of("5", "3", "0"), Fit::Low);
    assert_eq!(fit_of("5", "5", "0"), Fit::Ok);
    assert_eq!(
        fit_of("5", "5", "0.002"),
        Fit::Low,
        "a native coin needs the gas reserve on top"
    );
    assert_eq!(
        fit_of("all", "5", "0.002"),
        Fit::Ok,
        "all fits by construction"
    );
    assert_eq!(
        fit_of("all", "0", "0"),
        Fit::Zero,
        "nothing to send is zero"
    );
    assert_eq!(fit_of("all", "0.001", "0.002"), Fit::Zero);
    assert_eq!(
        fit_of("0.0000001%", "1", "0"),
        Fit::Zero,
        "rounds to nothing"
    );
}

#[test]
fn the_words_for_all_are_those_of_the_catalog() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/core/i18n/strings.json");
    let file = std::fs::read_to_string(path).expect("the catalog file");
    let catalog: serde_json::Value = serde_json::from_str(&file).expect("the catalog");
    let mut words: Vec<&str> = ["en", "ru"]
        .into_iter()
        .flat_map(|lang| {
            catalog[lang]["tx.amount.words"]
                .as_str()
                .expect("the words")
                .split('|')
        })
        .collect();
    words.sort_unstable();
    words.dedup();
    let mut ours = ALL_WORDS.to_vec();
    ours.sort_unstable();
    assert_eq!(ours, words);
}
