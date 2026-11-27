//! EIP-1559 transactions (RN01a, ADR 0051) against vectors of unmodified viem (`tx_vectors.json`,
//! `node packages/sidecar/test/make-evm-tx-vectors.ts`): the unsigned bytes, the hash to sign, the token calls.

use serde::Deserialize;

use super::EvmAddress;
use super::tx::{Eip1559Tx, TokenCall, TxRefusal, Uint, WireTx, decode_token_call, keccak};

#[derive(Deserialize)]
pub(crate) struct Vector {
    pub name: String,
    pub key: String,
    pub tx: WireTx,
    pub unsigned: String,
    pub hash: String,
    pub raw: String,
    #[serde(rename = "txHash")]
    pub tx_hash: String,
}

#[derive(Deserialize)]
struct File {
    vectors: Vec<Vector>,
}

pub(crate) fn vectors() -> Vec<Vector> {
    let file: File =
        serde_json::from_str(include_str!("tx_vectors.json")).expect("the vectors parse");
    file.vectors
}

pub(crate) fn hex(bytes: &[u8]) -> String {
    let digits: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("0x{digits}")
}

fn vector(name: &str) -> Vector {
    vectors()
        .into_iter()
        .find(|vector| vector.name == name)
        .expect("the vector exists")
}

fn address(text: &str) -> EvmAddress {
    EvmAddress::parse(text).expect("an address")
}

#[test]
fn every_vector_gives_the_unsigned_bytes_and_the_hash_of_viem() {
    for vector in vectors() {
        let tx = Eip1559Tx::from_wire(&vector.tx).expect(&vector.name);
        assert_eq!(hex(&tx.unsigned()), vector.unsigned, "{}", vector.name);
        assert_eq!(hex(&tx.signing_hash()), vector.hash, "{}", vector.name);
        assert_eq!(hex(&keccak(&tx.unsigned())), vector.hash, "{}", vector.name);
    }
}

#[test]
fn the_wire_numbers_are_read_exactly() {
    let tx = Eip1559Tx::from_wire(&vector("native-large-value").tx).expect("parses");
    assert_eq!(tx.chain_id, 56);
    assert_eq!(tx.nonce, 1024);
    assert_eq!(tx.value.to_decimal(), "123456789000000000000000");
    assert_eq!(tx.to, address("0x1111111111111111111111111111111111111111"));
    assert!(tx.data.is_empty());
}

#[test]
fn a_token_transfer_and_an_approve_are_decoded_from_the_data() {
    let transfer = Eip1559Tx::from_wire(&vector("token-transfer-arbitrum").tx).expect("parses");
    assert_eq!(
        decode_token_call(&transfer.data),
        Some(TokenCall::Transfer {
            to: address("0x1111111111111111111111111111111111111111"),
            amount: Uint::from_decimal("25000000").expect("a number"),
        })
    );
    let approve = Eip1559Tx::from_wire(&vector("token-approve-optimism").tx).expect("parses");
    let max = "115792089237316195423570985008687907853269984665640564039457584007913129639935";
    assert_eq!(
        decode_token_call(&approve.data),
        Some(TokenCall::Approve {
            spender: address("0x3333333333333333333333333333333333333333"),
            amount: Uint::from_decimal(max).expect("2^256 - 1"),
        })
    );
}

#[test]
fn other_data_is_no_token_call() {
    let transfer = Eip1559Tx::from_wire(&vector("token-transfer-arbitrum").tx).expect("parses");
    let mut data = transfer.data.clone();
    assert_eq!(decode_token_call(&data[..data.len() - 1]), None);
    data.push(0);
    assert_eq!(decode_token_call(&data), None);
    let mut other = transfer.data.clone();
    other[0] ^= 0xff;
    assert_eq!(decode_token_call(&other), None);
    let mut dirty = transfer.data.clone();
    dirty[4] = 1;
    assert_eq!(
        decode_token_call(&dirty),
        None,
        "an address with a dirty high word"
    );
    assert_eq!(decode_token_call(&[]), None);
}

type Change = Box<dyn Fn(&mut WireTx)>;

#[test]
fn malformed_wire_transactions_are_refused() {
    let good = vector("native-ethereum").tx;
    let cases: Vec<Change> = vec![
        Box::new(|tx| tx.value = "-1".to_owned()),
        Box::new(|tx| tx.value = "1e3".to_owned()),
        Box::new(|tx| tx.value = String::new()),
        Box::new(|tx| tx.value = "1".repeat(80)),
        Box::new(|tx| tx.gas = "0x5208".to_owned()),
        Box::new(|tx| tx.to = "0x1234".to_owned()),
        Box::new(|tx| tx.data = "0xabc".to_owned()),
        Box::new(|tx| tx.data = "abcd".to_owned()),
        Box::new(|tx| tx.max_fee_per_gas = "12.5".to_owned()),
    ];
    for change in cases {
        let mut tx = good.clone();
        change(&mut tx);
        assert_eq!(Eip1559Tx::from_wire(&tx).err(), Some(TxRefusal::Malformed));
    }
}

#[test]
fn numbers_round_trip_through_their_minimal_bytes() {
    for text in ["0", "1", "127", "128", "255", "256", "1000000000000000000"] {
        let number = Uint::from_decimal(text).expect("a number");
        assert_eq!(number.to_decimal(), text);
    }
    assert_eq!(
        Uint::from_decimal("0").expect("zero").as_bytes(),
        &[] as &[u8]
    );
    assert_eq!(Uint::from_decimal("256").expect("256").as_bytes(), &[1, 0]);
    assert_eq!(Uint::from_decimal("007").expect("seven").to_decimal(), "7");
    let too_big = "115792089237316195423570985008687907853269984665640564039457584007913129639936";
    assert_eq!(Uint::from_decimal(too_big), None, "2^256 does not fit");
}

#[test]
fn the_vectors_hash_their_raw_bytes_to_the_transaction_hash() {
    for vector in vectors() {
        let raw = decode_hex(&vector.raw);
        assert_eq!(hex(&keccak(&raw)), vector.tx_hash, "{}", vector.name);
        assert!(vector.key.starts_with("0x"));
    }
}

pub(super) fn decode_hex(text: &str) -> Vec<u8> {
    let body = text.strip_prefix("0x").expect("0x");
    (0..body.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(&body[at..at + 2], 16).expect("hex"))
        .collect()
}
