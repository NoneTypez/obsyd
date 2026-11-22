// `cosmos.*` of the sidecar (N06, ADR 0057) against the public REST node the core reads the Cosmos Hub from by default
// (cosmos-rest.publicnode.com without a key). It asks the public network, so it runs only by hand:
// `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/cosmos-data.live.test.ts`.
// The wallet is the first account of the public test mnemonic of `signer/cosmos/vectors.json`, nobody's (its feeds are
// empty). A real page of transactions passes through the parser from the spent feed of whoever signed a transaction in one of the
// latest blocks who signed few transactions before: the address is read at run time and never written down. (A module account's feed is too long for the
// node to sort: it answers 500 after 30 s.)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cosmosDataHandlers } from "./cosmos-data.ts";

const API = "https://cosmos-rest.publicnode.com";
const VECTORS = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/signer/cosmos/vectors.json", import.meta.url),
    "utf8",
  ),
) as { mnemonic: Array<{ address: string }> };
const WALLET = VECTORS.mnemonic[0]?.address ?? "";
const handlers = cosmosDataHandlers();

/** The most transactions an account may have signed to be read here: a relayer's feed (tens of thousands) takes the
 * public node 3 to 30 s a page, a person's well under one. */
const QUIET = 2000;

type Event = { type: string; attributes: Array<{ key: string; value: string }> };

/** The signer of a transaction (its `acc_seq` is `address/sequence`) when it has signed few transactions. */
function quietSigner(events: Event[]): string | undefined {
  const seq = events.find((e) => e.type === "tx")?.attributes.find((a) => a.key === "acc_seq");
  const [address, sequence] = (seq?.value ?? "").split("/");
  return address?.length === 45 && Number(sequence) < QUIET ? address : undefined;
}

/** An account that signed a transaction in one of the latest blocks and few before it. */
async function recentSigner(): Promise<string> {
  const latest = (await (
    await fetch(`${API}/cosmos/base/tendermint/v1beta1/blocks/latest`)
  ).json()) as { block: { header: { height: string } } };
  for (let back = 1; back <= 60; back++) {
    const height = Number(latest.block.header.height) - back;
    const search = new URLSearchParams({ query: `tx.height=${height}` });
    const page = (await (await fetch(`${API}/cosmos/tx/v1beta1/txs?${search}`)).json()) as {
      tx_responses?: Array<{ events: Event[] }>;
    };
    const signer = (page.tx_responses ?? []).map((tx) => quietSigner(tx.events)).find(Boolean);
    if (signer) return signer;
  }
  throw new Error("no quiet signer in the latest 60 blocks");
}

const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe.runIf(process.env.OBSYD_LIVE === "1")("cosmos.* on the public node", () => {
  it("is the Cosmos Hub", async () => {
    await expect(call("cosmos.network", { apiUrl: API })).resolves.toEqual({
      network: "cosmoshub-4",
    });
  });

  it("gives the uatom of the test wallet as digits", async () => {
    const answer = (await call("cosmos.balances", { apiUrl: API, addresses: [WALLET] })) as {
      uatom: string[];
    };
    expect(answer.uatom).toHaveLength(1);
    expect(answer.uatom[0]).toMatch(/^\d+$/);
  });

  it("sums a real page of the spent feed of a recent signer", async () => {
    const payer = await recentSigner();
    const answer = (await call("cosmos.history", {
      apiUrl: API,
      address: payer,
      feed: "spent",
      page: 1,
    })) as { items: Array<{ atom: string; fee: string | null }>; next: number | null };
    expect(answer.items.length).toBeGreaterThan(0);
    expect(answer.items.some((item) => item.fee !== null)).toBe(true);
  }, 60_000);

  it.each(["spent", "received"])(
    "reads a page of the %s feed",
    async (feed) => {
      const answer = (await call("cosmos.history", {
        apiUrl: API,
        address: WALLET,
        feed,
        page: 1,
      })) as { items: Array<{ hash: string; atom: string }>; next: number | null };
      for (const item of answer.items) {
        expect(item.hash).toMatch(/^[0-9a-f]{64}$/);
        expect(item.atom).toMatch(/^-?\d+$/);
      }
      console.error(`${feed}: ${answer.items.length} transactions, next ${answer.next}`);
    },
    60_000,
  );
});
