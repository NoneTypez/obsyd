// The recorded Esplora answers for N03 (ADR 0054), in the shape mempool.space gave on 2026-11-21: an address page,
// the first page of its transactions (one in the mempool and 25 confirmed) and the next confirmed page. The core's
// integration tests serve the same files. Run: `node packages/sidecar/test/make-btc-data-fixtures.ts`. Addresses are
// public test vectors (BIP-173, BIP-84), every amount, txid and time is fictional.
import { writeFileSync } from "node:fs";

export const WALLET = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
export const OTHER = "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu";
const DIR = new URL("./fixtures/btc-data/", import.meta.url);
const START = 1_795_000_000;

const txid = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
const output = (address: string | null, value: number) => ({
  scriptpubkey: "0014",
  scriptpubkey_address: address,
  scriptpubkey_type: address ? "v0_p2wpkh" : "op_return",
  value,
});
const input = (n: number, prevout: ReturnType<typeof output> | null) => ({
  txid: txid(200 + n),
  vout: 0,
  prevout,
  scriptsig: "",
  is_coinbase: prevout === null,
  sequence: 4294967293,
});
const status = (n: number | null) =>
  n === null
    ? { confirmed: false }
    : {
        confirmed: true,
        block_height: 976_000 - n,
        block_hash: txid(100 + n),
        block_time: START - n * 600,
      };

function tx(n: number, confirmed: boolean, vin: unknown[], vout: unknown[], fee: number) {
  return {
    txid: txid(n),
    version: 2,
    locktime: 0,
    vin,
    vout,
    size: 222,
    weight: 561,
    fee,
    status: status(confirmed ? n : null),
  };
}

/** Received from another wallet: 10 000 sat plus n. */
const incoming = (n: number, confirmed = true) =>
  tx(
    n,
    confirmed,
    [input(n, output(OTHER, 60_000))],
    [output(WALLET, 10_000 + n), output(OTHER, 49_000 - n)],
    1_000,
  );

const firstPage = [incoming(1, false), ...Array.from({ length: 25 }, (_, at) => incoming(2 + at))];

const chainPage = [
  // Sent 69 000 to another wallet, 30 000 back as change, 1 000 fee.
  tx(
    40,
    true,
    [input(40, output(WALLET, 100_000))],
    [output(OTHER, 69_000), output(WALLET, 30_000)],
    1_000,
  ),
  // To itself: 50 000 in, 49 000 out, 1 000 fee.
  tx(41, true, [input(41, output(WALLET, 50_000))], [output(WALLET, 49_000)], 1_000),
  // A coinbase paying the wallet (no prevout), with an OP_RETURN output.
  tx(42, true, [input(42, null)], [output(WALLET, 312_500_000), output(null, 0)], 0),
];

const address = {
  address: WALLET,
  chain_stats: {
    funded_txo_count: 4,
    funded_txo_sum: 150_000,
    spent_txo_count: 2,
    spent_txo_sum: 100_000,
    tx_count: 5,
  },
  mempool_stats: {
    funded_txo_count: 1,
    funded_txo_sum: 20_000,
    spent_txo_count: 0,
    spent_txo_sum: 0,
    tx_count: 1,
  },
};

const write = (name: string, value: unknown) =>
  writeFileSync(new URL(name, DIR), `${JSON.stringify(value, null, 2)}\n`);

if (import.meta.main) {
  write("esplora-address.json", address);
  write("esplora-txs-1.json", firstPage);
  write("esplora-txs-chain-2.json", chainPage);
  write("README.json", {
    about:
      "Recorded in the format of the Esplora API (mempool.space, 2026-11-21); every amount, txid and time is fictional. Addresses are public test vectors (BIP-173 key 1, BIP-84), nobody's wallets. Written by test/make-btc-data-fixtures.ts.",
    wallet: WALLET,
    other: OTHER,
    tip: 976940,
    files: {
      address: "esplora-address.json",
      transactions: ["esplora-txs-1.json", "esplora-txs-chain-2.json"],
    },
    nextAfter: txid(26),
  });
}
