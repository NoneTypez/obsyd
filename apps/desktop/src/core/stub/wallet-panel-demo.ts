import type { PanelToken, PanelTx, WalletPanel } from "../wallets-service";

// The panel of the reference (prototype data.js `walletTokens`, `walletHistory`; `wallet-panel-demo.test.ts`
// compares): fictional amounts on one network, so no row needs the name of its network. Times carry no zone, so
// they read as local time and show the reference times on any machine.

const NETWORK = { network: "evm:1", networkName: "Ethereum" };
const hundredths = (raw: string) => ({ raw, decimals: 2 });

function token(asset: string, amount: string, price: string, usd: string): PanelToken {
  return {
    ...NETWORK,
    asset,
    amount: hundredths(amount),
    price: hundredths(price),
    usd: hundredths(usd),
    found: null,
  };
}

function entry(
  n: number,
  at: string,
  direction: "in" | "out",
  asset: string,
  amount: string,
  fee: string | null,
  status: "confirmed" | "failed" = "confirmed",
): PanelTx {
  return {
    ...NETWORK,
    hash: `0x${String(n).padStart(64, "0")}`,
    at,
    direction,
    asset,
    amount: hundredths(amount),
    fee: fee === null ? null : { raw: fee, decimals: 4 },
    status,
  };
}

export function demoWalletPanel(): WalletPanel {
  return {
    tokens: [
      token("ETH", "31245", "341280", "1066000"),
      token("USDC", "412000", "100", "412000"),
      token("ARB", "198020", "82", "162400"),
      token("OP", "42000", "195", "81900"),
    ],
    history: [
      entry(1, "2026-11-13T19:12:00", "out", "ETH", "40", "4"),
      entry(2, "2026-11-13T11:40:00", "in", "USDC", "25000", null),
      entry(3, "2026-11-12T22:05:00", "out", "ETH", "5", "3"),
      entry(4, "2026-11-12T09:30:00", "out", "ARB", "12000", "2", "failed"),
      entry(5, "2026-11-11T17:18:00", "in", "ETH", "120", null),
      entry(6, "2026-11-10T08:02:00", "out", "OP", "4000", "3"),
    ],
    hidden: [],
  };
}
