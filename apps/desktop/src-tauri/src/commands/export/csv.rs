//! The CSV writer of the export (ADR 0033): RFC 4180, UTF-8 with a BOM for Excel, CRLF between rows.
//! The file may hold secrets, so the buffer is wiped when it is dropped and never leaves a copy behind when it grows.

use zeroize::Zeroizing;

const BOM: &[u8] = b"\xEF\xBB\xBF";
const FIRST_CAPACITY: usize = 4096;

/// One cell. `Text` comes from data and is guarded against spreadsheet formulas; `Raw` goes out as is: numbers of
/// the core's own formatter (amounts, counts, percents) and secrets, which must stay exact.
pub enum Cell<'a> {
    Text(&'a str),
    Raw(&'a str),
}

pub struct CsvWriter {
    buffer: Zeroizing<Vec<u8>>,
}

impl Default for CsvWriter {
    fn default() -> Self {
        Self::new()
    }
}

impl CsvWriter {
    pub fn new() -> Self {
        let mut writer = Self {
            buffer: Zeroizing::new(Vec::with_capacity(FIRST_CAPACITY)),
        };
        writer.push(BOM);
        writer
    }

    pub fn row(&mut self, cells: &[Cell<'_>]) {
        for (index, cell) in cells.iter().enumerate() {
            if index > 0 {
                self.push(b",");
            }
            match cell {
                Cell::Text(text) => self.field(text, starts_like_formula(text)),
                Cell::Raw(text) => self.field(text, false),
            }
        }
        self.push(b"\r\n");
    }

    pub fn finish(self) -> Zeroizing<Vec<u8>> {
        self.buffer
    }

    fn field(&mut self, text: &str, guard: bool) {
        let quote = text.contains(['"', ',', '\r', '\n']);
        if quote {
            self.push(b"\"");
        }
        if guard {
            self.push(b"'");
        }
        for (index, part) in text.split('"').enumerate() {
            if index > 0 {
                self.push(b"\"\"");
            }
            self.push(part.as_bytes());
        }
        if quote {
            self.push(b"\"");
        }
    }

    /// Appends without letting `Vec` reallocate: a larger buffer is made by hand and the old one is wiped on drop.
    fn push(&mut self, bytes: &[u8]) {
        let needed = self.buffer.len() + bytes.len();
        if needed > self.buffer.capacity() {
            let mut larger =
                Zeroizing::new(Vec::with_capacity(needed.max(self.buffer.capacity() * 2)));
            larger.extend_from_slice(&self.buffer);
            self.buffer = larger;
        }
        self.buffer.extend_from_slice(bytes);
    }
}

/// A cell that Excel would run as a formula (OWASP "CSV injection").
fn starts_like_formula(text: &str) -> bool {
    text.starts_with(['=', '+', '-', '@', '\t', '\r'])
}
