//! The CSV writer (ADR 0033): RFC 4180 quoting, a BOM for Excel, CRLF between rows, the formula guard.

use super::csv::{Cell, CsvWriter};

fn written(rows: &[&[Cell<'_>]]) -> String {
    let mut writer = CsvWriter::new();
    for row in rows {
        writer.row(row);
    }
    String::from_utf8(writer.finish().to_vec()).expect("the file is UTF-8")
}

#[test]
fn the_file_starts_with_the_utf8_bom_once() {
    let text = written(&[&[Cell::Text("a")], &[Cell::Text("b")]]);
    assert!(text.starts_with('\u{feff}'));
    assert_eq!(text.matches('\u{feff}').count(), 1);
}

#[test]
fn rows_end_with_crlf_and_plain_cells_stay_bare() {
    let text = written(&[
        &[Cell::Text("address"), Cell::Text("network")],
        &[Cell::Text("0xabc"), Cell::Text("base")],
    ]);
    assert_eq!(text, "\u{feff}address,network\r\n0xabc,base\r\n");
}

#[test]
fn a_cell_with_a_comma_a_quote_or_a_line_break_is_quoted() {
    let text = written(&[&[
        Cell::Text("a,b"),
        Cell::Text("say \"hi\""),
        Cell::Text("line one\nline two"),
        Cell::Text("cr\rhere"),
    ]]);
    assert_eq!(
        text,
        "\u{feff}\"a,b\",\"say \"\"hi\"\"\",\"line one\nline two\",\"cr\rhere\"\r\n"
    );
}

#[test]
fn an_empty_cell_is_empty() {
    assert_eq!(
        written(&[&[Cell::Text(""), Cell::Raw("")]]),
        "\u{feff},\r\n"
    );
}

#[test]
fn text_that_starts_like_a_formula_gets_a_leading_apostrophe() {
    for (cell, expected) in [
        ("=HYPERLINK(1)", "'=HYPERLINK(1)"),
        ("+1", "'+1"),
        ("-cmd", "'-cmd"),
        ("@SUM", "'@SUM"),
        ("\tx", "'\tx"),
    ] {
        assert_eq!(
            written(&[&[Cell::Text(cell)]]),
            format!("\u{feff}{expected}\r\n"),
            "{cell}"
        );
    }
}

#[test]
fn a_guarded_cell_is_still_quoted_when_it_needs_it() {
    assert_eq!(written(&[&[Cell::Text("=a,b")]]), "\u{feff}\"'=a,b\"\r\n");
    assert_eq!(written(&[&[Cell::Text("\rx")]]), "\u{feff}\"'\rx\"\r\n");
}

#[test]
fn raw_cells_are_never_guarded() {
    assert_eq!(
        written(&[&[Cell::Raw("-1.25"), Cell::Raw("0.5")]]),
        "\u{feff}-1.25,0.5\r\n"
    );
}

#[test]
fn non_ascii_text_is_written_as_utf8() {
    assert_eq!(written(&[&[Cell::Text("Кошелёк")]]), "\u{feff}Кошелёк\r\n");
}
