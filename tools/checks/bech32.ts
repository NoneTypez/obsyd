// BIP-173 bech32 written from the specification for the vector checks (N06 Cosmos addresses, N07 Sui key lines):
// an independent path next to the core's bech32 crate and its own codec in the vault.

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let check = 1;
  for (const value of values) {
    const top = check >>> 25;
    check = ((check & 0x1ffffff) << 5) ^ value;
    GENERATOR.forEach((g, i) => {
      if ((top >>> i) & 1) check ^= g;
    });
  }
  return check >>> 0;
}

/** 8-bit bytes regrouped as 5-bit words, the last one padded with zeros. */
function words(bytes: Buffer): number[] {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
  const padded = bits.padEnd(Math.ceil(bits.length / 5) * 5, "0");
  return (padded.match(/.{5}/g) ?? []).map((w) => Number.parseInt(w, 2));
}

/** BIP-173 bech32 with the classic constant 1. */
export function bech32(hrp: string, data: Buffer): string {
  const expanded = [...hrp].map((c) => c.charCodeAt(0));
  const prefix = [...expanded.map((c) => c >> 5), 0, ...expanded.map((c) => c & 31)];
  const body = words(data);
  const mod = polymod([...prefix, ...body, 0, 0, 0, 0, 0, 0]) ^ 1;
  const sum = [0, 1, 2, 3, 4, 5].map((i) => (mod >>> (5 * (5 - i))) & 31);
  return `${hrp}1${[...body, ...sum].map((w) => CHARSET[w]).join("")}`;
}
