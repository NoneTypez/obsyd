//! The plural form and the written count of a number, as `Intl.PluralRules` and `Intl.NumberFormat` give them for
//! `en-US` and `ru-RU` (the window's `plural`): counts are whole numbers, so Russian needs no `other`.

use super::Lang;

/// `one`, `few`, `many` or `other` for a whole number.
pub(super) fn form(lang: Lang, n: u64) -> &'static str {
    match lang {
        Lang::En if n == 1 => "one",
        Lang::En => "other",
        Lang::Ru => {
            let (last, tens) = (n % 10, n % 100);
            if last == 1 && tens != 11 {
                "one"
            } else if (2..=4).contains(&last) && !(12..=14).contains(&tens) {
                "few"
            } else {
                "many"
            }
        }
    }
}

/// The count with groups of three digits: `1,000` in English, `1 000` (no-break space) in Russian.
pub(super) fn count_text(lang: Lang, n: u64) -> String {
    let digits = n.to_string();
    let mark = match lang {
        Lang::En => ',',
        Lang::Ru => '\u{a0}',
    };
    let mut text = String::with_capacity(digits.len() + digits.len() / 3);
    for (at, digit) in digits.chars().enumerate() {
        if at > 0 && (digits.len() - at).is_multiple_of(3) {
            text.push(mark);
        }
        text.push(digit);
    }
    text
}
