import { screen } from "@testing-library/react";
import { vi } from "vitest";
import type {
  TransferOptions,
  TransferPlan,
  TransferScope,
  TransfersService,
} from "../../core/transfers-service";
import { renderUi } from "../testing";
import { TransferDialog, type TransferDialogProps } from "./TransferDialog";

// What the tests of the transfer dialog share: the options of a deposit and a withdrawal as the core gives them,
// a plan, and the dialog opened over a service that records what it was asked.

const token = (asset: string, network: string, available: [string, number] | null) => ({
  key: `${asset}@${network}`,
  asset,
  network: network === "evm:1" ? "Ethereum" : "Arbitrum",
  showsNetwork: false,
  decimals: asset === "ETH" ? 8 : 6,
  available: available ? { raw: available[0], decimals: available[1] } : null,
});

export const DEPOSIT: TransferOptions = {
  wallets: 7,
  walletLabel: null,
  exchanges: [
    { id: "binance", name: "Binance" },
    { id: "bybit", name: "Bybit" },
  ],
  accounts: [
    { id: "a0", label: "Main account", main: true },
    { id: "a1", label: "Farm 014 deposit", main: false },
  ],
  accountId: null,
  withdrawRight: null,
  supported: true,
  tokens: [token("ETH", "evm:1", null), token("USDC", "evm:1", null)],
};

export const WITHDRAW: TransferOptions = {
  ...DEPOSIT,
  accountId: "a0",
  withdrawRight: true,
  tokens: [token("USDC", "evm:1", ["7056", 1]), token("ETH", "evm:1", ["25", 1])],
};

export const PLAN: TransferPlan = {
  kind: "exact",
  from: { raw: "100", decimals: 0 },
  to: null,
  reserve: null,
  total: { raw: "700", decimals: 0 },
  ready: 7,
  short: 0,
  noAddress: 0,
  otherNetwork: 0,
  over: false,
  available: { raw: "7056", decimals: 1 },
  valid: true,
};

export function open(
  props: Partial<TransferDialogProps>,
  answers: { options?: (scope: TransferScope) => TransferOptions; plan?: TransfersService["plan"] },
) {
  const direction = props.direction ?? "deposit";
  const service = {
    options: vi.fn(async (scope: TransferScope) =>
      answers.options ? answers.options(scope) : direction === "deposit" ? DEPOSIT : WITHDRAW,
    ),
    plan: vi.fn(answers.plan ?? (async () => PLAN)),
    targets: vi.fn(async () => ({ deposit: [], withdraw: [] })),
  };
  const onClose = vi.fn();
  renderUi(
    <TransferDialog direction={direction} exchange="binance" onClose={onClose} {...props} />,
    { services: { transfers: service } },
  );
  return { service, onClose };
}

export const next = () => screen.getByRole("button", { name: "Review transfers" });
