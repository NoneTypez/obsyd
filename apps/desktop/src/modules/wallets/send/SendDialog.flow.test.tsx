import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStubTransfer, DEMO_HASH, sendPreset } from "../../../core/stub/stub-transfer";
import { demoWallets } from "../../../core/stub/wallets-demo";
import type { TransferService } from "../../../core/transfer-service";
import { renderUi } from "../../../ui/testing";
import { fakeWallets, openWallets } from "../testing";
import { SendDialog } from "./SendDialog";
import type { SendStart } from "./send-state";

const ROW = demoWallets("normal")[0] as NonNullable<ReturnType<typeof demoWallets>[0]>;
const RECIPIENT = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";

function open(transfer: Partial<TransferService> = {}, start?: SendStart) {
  const stub = createStubTransfer(undefined);
  const service = {
    quote: vi.fn(transfer.quote ?? stub.quote),
    send: vi.fn(transfer.send ?? stub.send),
  };
  const onClose = vi.fn();
  const onSent = vi.fn();
  renderUi(
    <SendDialog row={ROW} onClose={onClose} onSent={onSent} {...(start ? { start } : {})} />,
    {
      services: { transfer: service, wallets: fakeWallets([ROW]) },
    },
  );
  return { service, onClose, onSent };
}

const field = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const action = () => screen.getByRole("button", { name: "Sign and send" });

describe("SendDialog (WL-09): the form, the fee, the signature and the result", () => {
  it("opens from the wallet with its most valuable asset, no fee yet and the button off", async () => {
    open();
    const dialog = screen.getByRole("dialog", { name: "Send" });
    expect(within(dialog).getByText(ROW.label)).toBeInTheDocument();
    expect(await within(dialog).findByText("ETH")).toBeInTheDocument();
    expect(within(dialog).getAllByText("—")).toHaveLength(2);
    expect(action()).toBeDisabled();
  });

  it("says when the recipient is not an EVM address and sends nothing", async () => {
    const { service } = open();
    await screen.findByText("ETH");
    type("Recipient address", "0x12ab…zz");
    type("Amount", "0.40");
    expect(screen.getByText("This is not a valid EVM address.")).toBeInTheDocument();
    expect(action()).toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(service.quote).not.toHaveBeenCalled();
  });

  it("asks the core for the fee after typing, then signs and shows the hash and the amount", async () => {
    let finish: (sent: { hash: string }) => void = () => undefined;
    const { service, onClose, onSent } = open({
      send: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    await screen.findByText("ETH");
    type("Recipient address", RECIPIENT);
    type("Amount", "0.40");
    expect(await screen.findByText("0.0004 ETH · $1.37")).toBeInTheDocument();
    expect(screen.getByText("0.4004 ETH")).toBeInTheDocument();
    const request = {
      walletId: ROW.id,
      network: "evm:1",
      asset: "ETH",
      to: RECIPIENT,
      amount: "0.40",
    };
    expect(service.quote).toHaveBeenLastCalledWith(request);
    fireEvent.click(action());
    expect(service.send).toHaveBeenCalledWith(request);
    expect(await screen.findByRole("button", { name: "Signing…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    finish({ hash: DEMO_HASH });
    const done = await screen.findByRole("dialog", { name: "Transaction sent" });
    expect(within(done).getByText("0x9c4e…71ab")).toHaveAttribute("title", DEMO_HASH);
    expect(within(done).getByText("0.40 ETH")).toBeInTheDocument();
    fireEvent.click(within(done).getByRole("button", { name: "Close" }));
    expect(onSent).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows a refusal of the core under the figures, and an edit takes it away", async () => {
    open({ send: () => Promise.reject("Refused") });
    await screen.findByText("ETH");
    type("Recipient address", RECIPIENT);
    type("Amount", "0.40");
    await screen.findByText("0.4004 ETH");
    fireEvent.click(action());
    expect(await screen.findByText("Local data could not be read. Try again.")).toBeInTheDocument();
    expect(action()).toBeEnabled();
    type("Amount", "0.4");
    expect(screen.queryByText("Local data could not be read. Try again.")).toBeNull();
  });

  it("names a silent node when the fee cannot be quoted, and keeps the button off", async () => {
    open({ quote: () => Promise.reject("NetworkUnavailable") });
    await screen.findByText("ETH");
    type("Recipient address", RECIPIENT);
    type("Amount", "1");
    expect(await screen.findByText("The RPC node did not answer")).toBeInTheDocument();
    expect(action()).toBeDisabled();
  });

  it("opens a reference state as given, without asking the core", () => {
    const { service } = open({}, sendPreset("send-error"));
    expect(field("Recipient address")).toHaveValue("0x12ab…zz");
    expect(screen.getByText("0.0004 ETH · $1.37")).toBeInTheDocument();
    expect(service.quote).not.toHaveBeenCalled();
  });
});

describe("«Send» in the wallet panel (W07)", () => {
  it("opens the dialog for the wallet of the panel", async () => {
    const wallets = fakeWallets([ROW]);
    openWallets({ wallets, transfer: createStubTransfer(undefined) });
    fireEvent.click(await screen.findByRole("button", { name: ROW.label }));
    const panel = await screen.findByRole("dialog", { name: ROW.label });
    fireEvent.click(within(panel).getByRole("button", { name: "Send" }));
    const dialog = await screen.findByRole("dialog", { name: "Send" });
    await waitFor(() => expect(within(dialog).getByText(ROW.label)).toBeInTheDocument());
  });
});
