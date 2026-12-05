//! Z03: the searcher of the end-to-end security tests. A secret is known by every form it can be written in — its
//! text, the hex of its bytes (any case), base58, base64 (standard and URL) and the bech32 data characters at any
//! bit offset — and by its raw bytes; a place is any text or bytes the application wrote. A piece of 16 characters
//! of any form (the whole form when shorter), compared without case, or 12 raw bytes in a row, is a finding. Pieces
//! a secret shares with a public text it travels beside (an API key beside its secret) are not.

use std::collections::{BTreeSet, HashSet};
use std::fmt::Debug;
use std::fs;
use std::path::Path;

use obsyd_core::vault::base58;
use serde::Serialize;

/// The length of a piece of text that is searched for.
pub const PIECE: usize = 16;
/// The length of a run of raw bytes that is searched for.
const RAW: usize = 12;
const HEX: &[u8] = b"0123456789abcdef";
const BASE64: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_URL: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BECH32: &[u8] = b"qpzry9x8gf2tvdw0s3jn54khce6mua7l";

/// A secret by its forms; `name` says which one it is in a failure.
#[derive(Clone)]
pub struct Secret {
    pub name: String,
    forms: Vec<String>,
    raw: Vec<Vec<u8>>,
    public: Vec<String>,
}

/// `bytes` read `width` bits at a time from `shift` zero bits on, each group a character of `alphabet`; a group
/// that holds a bit from outside the bytes (the first after a shift, the last unless the bits end on a group) is
/// left out, so the characters are those of any text that carries the bytes at that offset.
fn groups(bytes: &[u8], width: u32, shift: u32, alphabet: &[u8]) -> String {
    let bits: Vec<u8> = std::iter::repeat_n(0, shift as usize)
        .chain(
            bytes
                .iter()
                .flat_map(|b| (0..8).rev().map(move |i| (b >> i) & 1)),
        )
        .collect();
    let whole = bits.chunks_exact(width as usize);
    let text: String = whole
        .map(|group| alphabet[group.iter().fold(0usize, |n, b| n * 2 + *b as usize)] as char)
        .collect();
    if shift > 0 {
        text[1..].to_owned()
    } else {
        text
    }
}

fn byte_forms(bytes: &[u8]) -> Vec<String> {
    let mut forms = vec![groups(bytes, 4, 0, HEX), base58::encode(bytes).to_string()];
    for shift in [0, 2, 4] {
        forms.push(groups(bytes, 6, shift, BASE64));
        forms.push(groups(bytes, 6, shift, BASE64_URL));
    }
    forms.extend((0..5).map(|shift| groups(bytes, 5, shift, BECH32)));
    forms
}

impl Secret {
    /// A secret written as text (a password, an API secret, a token): the text, and its bytes in every form.
    pub fn text(name: &str, text: &str) -> Self {
        let mut forms = vec![text.to_owned()];
        forms.extend(byte_forms(text.as_bytes()));
        Self {
            name: name.to_owned(),
            forms,
            raw: Vec::new(),
            public: Vec::new(),
        }
    }

    /// A secret of bytes (a private key): its bytes in every form and raw, and the texts it is written as.
    pub fn bytes(name: &str, bytes: &[u8], written: &[&str]) -> Self {
        let mut forms: Vec<String> = written.iter().map(|text| (*text).to_owned()).collect();
        forms.extend(byte_forms(bytes));
        Self {
            name: name.to_owned(),
            forms,
            raw: vec![bytes.to_vec()],
            public: Vec::new(),
        }
    }

    /// The same secret, its pieces that are also pieces of `public` left out.
    pub fn beside(mut self, public: &[&str]) -> Self {
        self.public
            .extend(public.iter().map(|text| text.to_lowercase()));
        self
    }

    fn pieces(&self) -> HashSet<Vec<u8>> {
        let mut pieces = HashSet::new();
        for form in &self.forms {
            let form = form.to_lowercase();
            let size = PIECE.min(form.len());
            for piece in form.as_bytes().windows(size.max(1)) {
                if !self
                    .public
                    .iter()
                    .any(|p| p.as_bytes().windows(size).any(|w| w == piece))
                {
                    pieces.insert(piece.to_vec());
                }
            }
        }
        pieces
    }

    fn raw_runs(&self) -> HashSet<Vec<u8>> {
        self.raw
            .iter()
            .flat_map(|bytes| {
                bytes
                    .windows(RAW.min(bytes.len()).max(1))
                    .map(<[u8]>::to_vec)
            })
            .collect()
    }
}

/// Whether any window of `hay` is one of `needles` (all needles of one length per call).
fn holds(hay: &[u8], needles: &HashSet<Vec<u8>>) -> bool {
    let lengths: BTreeSet<usize> = needles.iter().map(Vec::len).collect();
    lengths
        .into_iter()
        .any(|size| hay.windows(size).any(|window| needles.contains(window)))
}

/// Every place the application wrote to, by name.
#[derive(Default)]
pub struct Haystack {
    places: Vec<(String, Vec<u8>)>,
}

impl Haystack {
    pub fn add(&mut self, place: &str, bytes: Vec<u8>) {
        self.places.push((place.to_owned(), bytes));
    }

    pub fn add_text(&mut self, place: &str, text: &str) {
        self.add(place, text.as_bytes().to_vec());
    }

    pub fn add_json(&mut self, place: &str, value: &impl Serialize) {
        let text = serde_json::to_string(value).expect("serializes");
        self.add_text(place, &text);
    }

    pub fn add_debug(&mut self, place: &str, value: &impl Debug) {
        self.add_text(place, &format!("{value:?}"));
    }

    /// Every file under `dir`, named `<place>/<path inside dir>`.
    pub fn add_files(&mut self, place: &str, dir: &Path) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        let mut entries: Vec<_> = entries.flatten().collect();
        entries.sort_by_key(fs::DirEntry::file_name);
        for entry in entries {
            let name = format!("{place}/{}", entry.file_name().to_string_lossy());
            let path = entry.path();
            if path.is_dir() {
                self.add_files(&name, &path);
            } else if let Ok(bytes) = fs::read(&path) {
                self.add(&name, bytes);
            }
        }
    }

    pub fn len(&self) -> usize {
        self.places.len()
    }

    /// The names of the places that hold `secret` in any form, in the order they were added.
    pub fn places_of(&self, secret: &Secret) -> Vec<String> {
        let (pieces, raw) = (secret.pieces(), secret.raw_runs());
        self.places
            .iter()
            .filter(|(_, bytes)| {
                holds(&bytes.to_ascii_lowercase(), &pieces)
                    || (!raw.is_empty() && holds(bytes, &raw))
            })
            .map(|(place, _)| place.clone())
            .collect()
    }
}
