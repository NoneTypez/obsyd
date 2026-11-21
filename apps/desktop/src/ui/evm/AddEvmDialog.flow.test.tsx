import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EvmNetwork, EvmService, NewEvmNetwork } from "../../core/evm-service";
import { renderUi } from "../testing";
import { AddEvmDialog } from "./AddEvmDialog";
import type { EvmStart } from "./evm-form";

const ADDED: EvmNetwork = {
  id: "c1",
  label: "Fictional Local",
  chainId: 31337,
  rpcUrl: "http://127.0.0.1:8545",
  symbol: "FICT",
};

function open(add: EvmService["add"], start?: EvmStart) {
  const service = { add: vi.fn(add) };
  const onClose = vi.fn();
  renderUi(<AddEvmDialog onClose={onClose} {...(start ? { start } : {})} />, {
    services: { evm: service },
  });
  return { service, onClose };
}

const field = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const submit = () => screen.getByRole("button", { name: "Check and add" });

function fill() {
  type("Network name", "Fictional Local");
  type("Chain ID", "31337");
  type("RPC URL", "http://127.0.0.1:8545");
  type("Currency symbol", "FICT");
}

describe("AddEvmDialog (WL-08): the form, the check of the core, the refusal and the success", () => {
  it("opens empty with the button off until every field is right", () => {
    open(async () => ADDED);
    expect(screen.getByRole("dialog", { name: "Add EVM network" })).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    fill();
    type("Chain ID", "0x7a69");
    expect(submit()).toBeDisabled();
    type("Chain ID", "31337");
    expect(submit()).toBeEnabled();
  });

  it("sends the fields to the core and shows that the network is added", async () => {
    const { service, onClose } = open(async () => ADDED);
    fill();
    fireEvent.click(submit());
    expect(await screen.findByText("Connected. The chain ID matches.")).toBeInTheDocument();
    expect(service.add).toHaveBeenCalledWith({
      label: "Fictional Local",
      chainId: 31337,
      rpcUrl: "http://127.0.0.1:8545",
      symbol: "FICT",
    } satisfies NewEvmNetwork);
    expect(field("Chain ID")).toHaveValue("31337");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the chain id the node answered, keeps the fields and lets the person try again", async () => {
    let answer: Promise<EvmNetwork> = Promise.reject({ ChainIdMismatch: { reported: 1 } });
    const { service } = open(() => answer);
    fill();
    fireEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The RPC answered with chain ID 1, not 31337.");
    expect(field("RPC URL")).toHaveValue("http://127.0.0.1:8545");
    type("RPC URL", "http://127.0.0.1:8546");
    expect(screen.queryByRole("alert")).toBeNull();
    answer = Promise.resolve(ADDED);
    fireEvent.click(submit());
    expect(await screen.findByText("Connected. The chain ID matches.")).toBeInTheDocument();
    expect(service.add).toHaveBeenCalledTimes(2);
  });

  it("holds the form and does not close while the core checks", async () => {
    let finish: (network: EvmNetwork) => void = () => undefined;
    const { onClose } = open(() => new Promise((resolve) => (finish = resolve)));
    fill();
    fireEvent.click(submit());
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveAttribute("aria-busy", "true");
    expect(field("Network name")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    finish(ADDED);
    await screen.findByText("Connected. The chain ID matches.");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("opens a reference state with its fields and its result", () => {
    open(async () => ADDED, {
      fields: {
        name: "Arbitrum One",
        chainId: "42161",
        rpc: "https://rpc.arbitrum.example",
        symbol: "ETH",
      },
      phase: { kind: "refused", error: { ChainIdMismatch: { reported: 1 } } },
    });
    expect(field("Network name")).toHaveValue("Arbitrum One");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The RPC answered with chain ID 1, not 42161.",
    );
  });
});
