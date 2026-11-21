//! A small RLP reader and writer for the local chain of the W07 tests (independent of the core's encoder).

pub enum Item {
    Bytes(Vec<u8>),
    List(Vec<Item>),
}

fn length_of(bytes: &[u8]) -> Option<usize> {
    bytes.iter().try_fold(0usize, |n, b| {
        n.checked_mul(256)?.checked_add(usize::from(*b))
    })
}

/// One RLP item at the start of `bytes` and how many bytes it took.
pub fn decode(bytes: &[u8]) -> Option<(Item, usize)> {
    let first = *bytes.first()?;
    let (head, size, list) = match first {
        0x00..=0x7f => return Some((Item::Bytes(vec![first]), 1)),
        0x80..=0xb7 => (1, usize::from(first - 0x80), false),
        0xb8..=0xbf => {
            let n = usize::from(first - 0xb7);
            (1 + n, length_of(bytes.get(1..=n)?)?, false)
        }
        0xc0..=0xf7 => (1, usize::from(first - 0xc0), true),
        _ => {
            let n = usize::from(first - 0xf7);
            (1 + n, length_of(bytes.get(1..=n)?)?, true)
        }
    };
    let body = bytes.get(head..head + size)?;
    if !list {
        return Some((Item::Bytes(body.to_vec()), head + size));
    }
    let mut items = Vec::new();
    let mut at = 0;
    while at < body.len() {
        let (item, used) = decode(&body[at..])?;
        items.push(item);
        at += used;
    }
    Some((Item::List(items), head + size))
}

fn encode_length(len: usize, short: u8, out: &mut Vec<u8>) {
    if len <= 55 {
        out.push(short + u8::try_from(len).unwrap_or(0));
    } else {
        let digits: Vec<u8> = len
            .to_be_bytes()
            .into_iter()
            .skip_while(|b| *b == 0)
            .collect();
        out.push(short + 55 + u8::try_from(digits.len()).unwrap_or(0));
        out.extend(digits);
    }
}

pub fn encode(item: &Item, out: &mut Vec<u8>) {
    match item {
        Item::Bytes(bytes) if bytes.len() == 1 && bytes[0] < 0x80 => out.push(bytes[0]),
        Item::Bytes(bytes) => {
            encode_length(bytes.len(), 0x80, out);
            out.extend(bytes);
        }
        Item::List(items) => {
            let mut body = Vec::new();
            for item in items {
                encode(item, &mut body);
            }
            encode_length(body.len(), 0xc0, out);
            out.extend(body);
        }
    }
}

pub fn bytes_of(item: &Item) -> Result<&[u8], String> {
    match item {
        Item::Bytes(bytes) => Ok(bytes),
        Item::List(_) => Err("a list where bytes belong".to_owned()),
    }
}

pub fn number(item: &Item) -> Result<u128, String> {
    let bytes = bytes_of(item)?;
    if bytes.len() > 16 {
        return Err("number too large for the test chain".to_owned());
    }
    Ok(bytes.iter().fold(0u128, |n, b| (n << 8) | u128::from(*b)))
}
