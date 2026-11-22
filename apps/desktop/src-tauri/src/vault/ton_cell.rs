//! TON cells, only as far as a wallet address needs them (N05, ADR 0056). A TON address is the hash of the wallet's
//! StateInit cell: its code (the W5R1 contract, known by hash and depth) and its data (the public key among fixed
//! fields). The hash of an ordinary cell is SHA-256 of its representation: two descriptor bytes, the data bits padded
//! with a 1 and zeros to whole bytes, then each child's depth (2 bytes) and each child's hash. `sha2` stays in the
//! vault (T00f), so this public computation lives here.

use sha2::{Digest, Sha256};

/// The W5R1 wallet code: the hash and depth of the code cell of `@ton/ton` `WalletContractV5R1` (the hash toncenter
/// reports as `code_hash` of every W5R1 wallet).
const W5R1_CODE_HASH: [u8; 32] = [
    0x20, 0x83, 0x4b, 0x7b, 0x72, 0xb1, 0x12, 0x14, 0x7e, 0x1b, 0x2f, 0xb4, 0x57, 0xb8, 0x4e, 0x74,
    0xd1, 0xa3, 0x0f, 0x04, 0xf7, 0x37, 0xd4, 0xf6, 0x2a, 0x66, 0x8e, 0x95, 0x52, 0xd2, 0xb7, 0x2f,
];
const W5R1_CODE_DEPTH: u16 = 6;
/// The W5R1 wallet id on mainnet for workchain 0, subwallet 0: the network id −239 XOR the client context 0x8000_0000.
const W5R1_WALLET_ID: u32 = 0x7FFF_FF11;

/// The hash and depth of a cell already hashed: what a parent cell needs of its child.
#[derive(Clone, Copy)]
struct Child {
    hash: [u8; 32],
    depth: u16,
}

/// The bits of one ordinary cell (at most 1023) and its children.
struct Cell {
    bytes: Vec<u8>,
    bits: usize,
    children: Vec<Child>,
}

impl Cell {
    fn new() -> Self {
        Self {
            bytes: Vec::new(),
            bits: 0,
            children: Vec::new(),
        }
    }

    fn bit(&mut self, on: bool) -> &mut Self {
        if self.bits.is_multiple_of(8) {
            self.bytes.push(0);
        }
        if on {
            let last = self.bytes.len() - 1;
            self.bytes[last] |= 0x80 >> (self.bits % 8);
        }
        self.bits += 1;
        self
    }

    fn bytes(&mut self, bytes: &[u8]) -> &mut Self {
        for byte in bytes {
            for at in 0..8 {
                self.bit(byte & (0x80 >> at) != 0);
            }
        }
        self
    }

    fn child(&mut self, child: Child) -> &mut Self {
        self.children.push(child);
        self
    }

    /// The representation hash and the depth of the cell.
    fn hashed(&self) -> Child {
        let mut data = self.bytes.clone();
        if !self.bits.is_multiple_of(8) {
            let last = data.len() - 1;
            data[last] |= 0x80 >> (self.bits % 8);
        }
        let mut digest = Sha256::new();
        // Both fit a byte: at most 4 children and 1023 bits (`bits / 8 + ceil(bits / 8)` ≤ 255).
        digest.update([
            self.children.len() as u8,
            (self.bits / 8 + self.bits.div_ceil(8)) as u8,
        ]);
        digest.update(&data);
        for child in &self.children {
            digest.update(child.depth.to_be_bytes());
        }
        for child in &self.children {
            digest.update(child.hash);
        }
        let depth = self.children.iter().map(|c| c.depth + 1).max().unwrap_or(0);
        Child {
            hash: digest.finalize().into(),
            depth,
        }
    }
}

/// The account hash of the W5R1 wallet of a public key: the hash of its StateInit cell.
pub(crate) fn w5r1_account_hash(public_key: &[u8; 32]) -> [u8; 32] {
    let data = Cell::new()
        .bit(true) // signatures allowed
        .bytes(&0u32.to_be_bytes()) // seqno
        .bytes(&W5R1_WALLET_ID.to_be_bytes())
        .bytes(public_key)
        .bit(false) // no extensions
        .hashed();
    let code = Child {
        hash: W5R1_CODE_HASH,
        depth: W5R1_CODE_DEPTH,
    };
    // No split depth, not special, code and data present, no library.
    let state = Cell::new()
        .bit(false)
        .bit(false)
        .bit(true)
        .bit(true)
        .bit(false)
        .child(code)
        .child(data)
        .hashed();
    state.hash
}

#[cfg(test)]
pub(crate) fn empty_cell_hash() -> [u8; 32] {
    Cell::new().hashed().hash
}
