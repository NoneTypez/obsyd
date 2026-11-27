// `ctx.chain.evm` on the host (PL02, ADR 0082): reads through the data sources of OBSYD the core named for this run
// (an own RPC or the public node, `evm:<chain id>` → URL). A network the core did not name is `missing`; any failure
// of the node is `network`. Amounts are exact decimal digits.
import type { ReceiptStatus } from "@obsyd/plugin-sdk";
import { erc20Abi, type Hex, isAddress } from "viem";
import { client } from "../../evm-send.ts";
import { fieldsOf, Refused, refuse } from "./refusal.ts";

const HEX = /^0x([0-9a-fA-F]{2})*$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const MAX_CHAIN_ID = 2 ** 53 - 1;

export type Rpc = Readonly<Record<string, string>>;

/** The chain id of a call and the RPC the core gave for its network. */
export function nodeOf(fields: Record<string, unknown>, rpc: Rpc) {
  const chainId = fields.chainId;
  const valid = typeof chainId === "number" && Number.isInteger(chainId);
  if (!valid || (chainId as number) < 1 || (chainId as number) > MAX_CHAIN_ID) refuse("invalid");
  const url = rpc[`evm:${chainId}`];
  if (url === undefined) refuse("missing");
  return { chainId: chainId as number, node: client(url as string) };
}

export function addressOf(value: unknown): Hex {
  if (typeof value !== "string" || !isAddress(value)) refuse("invalid");
  return value as Hex;
}

export function hexOf(value: unknown, max = 128 * 1024): Hex {
  if (typeof value !== "string" || !HEX.test(value) || value.length > max) refuse("invalid");
  return value as Hex;
}

async function fromNode<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof Refused) throw error;
    throw new Refused("network");
  }
}

async function call(fields: Record<string, unknown>, rpc: Rpc): Promise<Hex> {
  const { node } = nodeOf(fields, rpc);
  const to = addressOf(fields.to);
  const data = hexOf(fields.data);
  const reply = await fromNode(() => node.call({ to, data }));
  return reply.data ?? "0x";
}

async function balance(fields: Record<string, unknown>, rpc: Rpc): Promise<string> {
  const { node } = nodeOf(fields, rpc);
  const address = addressOf(fields.address);
  if (fields.token === undefined) {
    return (await fromNode(() => node.getBalance({ address }))).toString();
  }
  const token = addressOf(fields.token);
  const units = await fromNode(() =>
    node.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [address],
    }),
  );
  return units.toString();
}

async function receipt(fields: Record<string, unknown>, rpc: Rpc): Promise<ReceiptStatus> {
  const { node } = nodeOf(fields, rpc);
  const hash = fields.hash;
  if (typeof hash !== "string" || !HASH.test(hash)) return refuse("invalid");
  try {
    const found = await node.getTransactionReceipt({ hash: hash as Hex });
    return found.status === "success" ? "confirmed" : "reverted";
  } catch (error) {
    if ((error as { name?: string }).name === "TransactionReceiptNotFoundError") return "pending";
    throw new Refused("network");
  }
}

const READS = { call, balance, receipt } as const;

/** `chain.evm.<name>` of the plugin's channel. */
export function chainRead(name: string, params: unknown, rpc: Rpc): Promise<unknown> {
  const read = Object.hasOwn(READS, name) ? READS[name as keyof typeof READS] : undefined;
  if (read === undefined) return Promise.reject(new Refused("invalid"));
  return read(fieldsOf(params), rpc);
}
