import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  TransferOptions,
  TransferPlan,
  TransferPlanRequest,
  TransferScope,
  TransfersService,
} from "../../core/transfers-service";
import { renderUi } from "../testing";
import { TransferDialog, type TransferDialogProps } from "./TransferDialog";

const token = (asset: string, network: string, available: [string, number] | null) => ({
  key: `${asset}@${network}`,
  asset,
  network: network === "evm:1" ? "Ethereum" : "Arbitrum",
  showsNetwork: false,
  decimals: asset === "ETH" ? 8 : 6,
  available: available ? { raw: available[0], decimals: available[1] } : null,
});

const DEPOSIT: TransferOptions = {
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

const WITHDRAW: TransferOptions = {
  ...DEPOSIT,
  accountId: "a0",
  withdrawRight: true,
  tokens: [token("USDC", "evm:1", ["7056", 1]), token("ETH", "evm:1", ["25", 1])],
};

const PLAN: TransferPlan = {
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

function open(
  props: Partial<TransferDialogProps>,
  answers: { options?: (scope: TransferScope) => TransferOptions; plan?: TransfersService["plan"] },
) {
  const direction = props.direction ?? "deposit";
  const service = {
    options: vi.fn(async (scope: TransferScope) =>
      answers.options ? answers.options(scope) : direction === "deposit" ? DEPOSIT : WITHDRAW,
    ),
    plan: vi.fn(answers.plan ?? (async () => PLAN)),
  };
  const onClose = vi.fn();
  renderUi(
    <TransferDialog direction={direction} exchange="binance" onClose={onClose} {...props} />,
    { services: { transfers: service } },
  );
  return { service, onClose };
}

const next = () => screen.getByRole("button", { name: "Review transfers" });
const amount = () => screen.getByLabelText("Amount");
const type = (value: string) => fireEvent.change(amount(), { target: { value } });

describe("TransferDialog (EX-08, EX-09): what a transfer acts on and how its amount is understood", () => {
  it("a deposit from the card: every wallet to its own address, an exchange and a token to choose", async () => {
    const { service } = open({}, {});
    const dialog = await screen.findByRole("dialog", { name: "Deposit to Binance" });
    expect(within(dialog).getByText("7 wallets")).toBeInTheDocument();
    expect(within(dialog).getByText("Own deposit address on Binance")).toBeInTheDocument();
    expect(screen.getByLabelText("Exchange")).toHaveTextContent("Binance");
    expect(screen.getByLabelText("Token")).toHaveTextContent("ETH");
    expect(screen.queryByLabelText("From account")).toBeNull();
    expect(amount()).toHaveAttribute("placeholder", "0.5, 25% or 0.002 - 0.15");
    expect(within(dialog).getByText(/^An amount, a percent of the balance/)).toBeInTheDocument();
    expect(next()).toBeDisabled();
    expect(service.options).toHaveBeenCalledWith({
      direction: "deposit",
      exchange: "binance",
      walletIds: null,
      accountId: null,
    } satisfies TransferScope);
    expect(service.plan).not.toHaveBeenCalled();
  });

  it("a withdrawal: recipients, the paying account and what it has of the token", async () => {
    open({ direction: "withdraw" }, {});
    const dialog = await screen.findByRole("dialog", { name: "Withdraw from Binance" });
    expect(within(dialog).getByText("Recipients")).toBeInTheDocument();
    expect(within(dialog).getByText("Own address of each wallet")).toBeInTheDocument();
    expect(screen.getByLabelText("From account")).toHaveTextContent("Main account");
    expect(screen.getByLabelText("Token")).toHaveTextContent("USDC");
    expect(within(dialog).getByText("705.6 USDC available")).toBeInTheDocument();
  });

  it("one chosen wallet is named", async () => {
    const one = { ...DEPOSIT, wallets: 1, walletLabel: "Farm 014 · EVM" };
    const { service } = open({ walletIds: ["w3"] }, { options: () => one });
    expect(await screen.findByText("Farm 014 · EVM")).toBeInTheDocument();
    expect(service.options.mock.calls[0]?.[0].walletIds).toEqual(["w3"]);
  });

  it("asks the core how the typed amount is understood and lets the person go on", async () => {
    const { service } = open({ direction: "withdraw" }, {});
    await screen.findByRole("dialog");
    type("100");
    expect(await screen.findByText("100 USDC to each wallet")).toBeInTheDocument();
    expect(screen.getByText("700 USDC in total")).toBeInTheDocument();
    expect(next()).toBeEnabled();
    expect(service.plan).toHaveBeenCalledTimes(1);
    expect(service.plan.mock.calls[0]?.[0]).toMatchObject({
      direction: "withdraw",
      exchange: "binance",
      accountId: "a0",
      token: "USDC@evm:1",
      amount: "100",
    } satisfies Partial<TransferPlanRequest>);
  });

  it("says why a text is not an amount and what leaves wallets out", async () => {
    let answer = (): Promise<TransferPlan> => Promise.reject("AmountSyntax");
    open({}, { plan: () => answer() });
    await screen.findByRole("dialog");
    type("abc");
    expect(await screen.findByText(/^Not understood/)).toBeInTheDocument();
    expect(next()).toBeDisabled();
    answer = async () => ({ ...PLAN, ready: 4, short: 2, noAddress: 1 });
    type("0.5");
    expect(
      await screen.findByText("2 wallets have not enough ETH and are skipped"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 wallet has no deposit address and is skipped")).toBeInTheDocument();
    expect(next()).toBeEnabled();
    type("");
    await waitFor(() => expect(next()).toBeDisabled());
    expect(screen.queryByText(/(is|are) skipped$/)).toBeNull();
  });

  it("a key without the withdrawal right is told before anything is sent", async () => {
    const options = (scope: TransferScope) =>
      scope.accountId === "a1" ? { ...WITHDRAW, accountId: "a1", withdrawRight: false } : WITHDRAW;
    const { service } = open({ direction: "withdraw" }, { options });
    await screen.findByRole("dialog");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.keyDown(screen.getByLabelText("From account"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Farm 014 deposit" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This key cannot withdraw");
    expect(alert).toHaveTextContent("The key of this account has no withdrawal right.");
    type("100");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(service.plan).not.toHaveBeenCalled();
    expect(next()).toBeDisabled();
  });

  it("the exchange saying so reads the same", async () => {
    open({ direction: "withdraw" }, { plan: async () => Promise.reject("NoWithdrawRight") });
    await screen.findByRole("dialog");
    type("100");
    expect(await screen.findByRole("alert")).toHaveTextContent("This key cannot withdraw");
    expect(next()).toBeDisabled();
  });

  it("closes on «Cancel»", async () => {
    const { onClose } = open({}, {});
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });
});
