import { ErrorCode, RpcFailure } from "../rpc.ts";

// Exact decimal text of exchange amounts (money is never a float): validated, normalized, subtracted with
// BigInt. A value that is not plain decimal text means the answer is not what the exchange documents.
const DECIMAL = /^\d+(\.\d+)?$/;

function refused(): never {
  throw new RpcFailure(ErrorCode.ExchangeRefused);
}

/** `"0.00100000"` → `"0.001"`, `"007"` → `"7"`, `"0.0"` → `"0"`; anything but decimal text is refused. */
export function decimal(value: unknown): string {
  if (typeof value !== "string" || !DECIMAL.test(value)) refused();
  const [whole = "0", fraction = ""] = value.split(".");
  const integer = whole.replace(/^0+(?=\d)/, "");
  const rest = fraction.replace(/0+$/, "");
  return rest === "" ? integer : `${integer}.${rest}`;
}

function scaled(text: string, scale: number): bigint {
  const [whole = "0", fraction = ""] = text.split(".");
  return BigInt(whole + fraction.padEnd(scale, "0"));
}

function scaleOf(text: string): number {
  return text.split(".")[1]?.length ?? 0;
}

function unscaled(value: bigint, scale: number): string {
  const digits = value.toString().padStart(scale + 1, "0");
  if (scale === 0) return decimal(digits);
  return decimal(`${digits.slice(0, -scale)}.${digits.slice(-scale)}`);
}

/** `a - b` exactly; a negative result is refused (a part larger than its whole). */
export function subtract(a: unknown, b: unknown): string {
  const left = decimal(a);
  const right = decimal(b);
  const scale = Math.max(scaleOf(left), scaleOf(right));
  const difference = scaled(left, scale) - scaled(right, scale);
  if (difference < 0n) refused();
  return unscaled(difference, scale);
}

/** `a + b` exactly. */
export function add(a: unknown, b: unknown): string {
  const left = decimal(a);
  const right = decimal(b);
  const scale = Math.max(scaleOf(left), scaleOf(right));
  return unscaled(scaled(left, scale) + scaled(right, scale), scale);
}
