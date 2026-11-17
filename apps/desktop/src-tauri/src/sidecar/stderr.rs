//! The stderr of the sidecar, kept in memory (X01, ADR 0029): the last lines, each cut to a size, never on disk.
//! The sidecar never gets a secret, so none can show up here; `log` notifications land here too.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read};
use std::sync::{Mutex, PoisonError};

#[derive(Default)]
pub struct StderrLog(Mutex<VecDeque<String>>);

impl StderrLog {
    pub const MAX_LINES: usize = 200;
    pub const MAX_LINE_BYTES: usize = 1024;

    pub fn push(&self, line: &str) {
        let mut end = line.len().min(Self::MAX_LINE_BYTES);
        while !line.is_char_boundary(end) {
            end -= 1;
        }
        let mut lines = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if lines.len() == Self::MAX_LINES {
            lines.pop_front();
        }
        lines.push_back(line[..end].to_owned());
    }

    /// The kept lines, oldest first.
    pub fn tail(&self) -> Vec<String> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .iter()
            .cloned()
            .collect()
    }

    /// Reads `stream` line by line until it ends (runs on its own thread).
    pub fn drain(&self, stream: impl Read) {
        let mut reader = BufReader::new(stream);
        let mut line = Vec::new();
        loop {
            line.clear();
            match reader.read_until(b'\n', &mut line) {
                Ok(0) | Err(_) => return,
                Ok(_) => {
                    let text = String::from_utf8_lossy(&line);
                    self.push(text.trim_end_matches(['\r', '\n']));
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_lines_cut_to_size_on_a_character_boundary() {
        let log = StderrLog::default();
        for index in 0..(StderrLog::MAX_LINES + 5) {
            log.push(&format!("{index}"));
        }
        let tail = log.tail();
        assert_eq!(tail.len(), StderrLog::MAX_LINES);
        assert_eq!(tail[0], "5");
        log.push(&"ж".repeat(StderrLog::MAX_LINE_BYTES));
        let last = log.tail().pop().expect("line");
        assert!(last.len() <= StderrLog::MAX_LINE_BYTES && last.chars().all(|c| c == 'ж'));
    }

    #[test]
    fn drains_a_stream_line_by_line() {
        let log = StderrLog::default();
        log.drain(&b"one\r\ntwo\nthree"[..]);
        assert_eq!(log.tail(), ["one", "two", "three"]);
    }
}
