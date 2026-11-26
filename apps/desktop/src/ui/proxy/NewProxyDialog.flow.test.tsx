import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProxiesService } from "../../core/proxies-service";
import { createStubProxies, StubProxyBook } from "../../core/stub/stub-proxies";
import { renderUi } from "../testing";
import { NewProxyDialog } from "./NewProxyDialog";
import type { ProxyStart } from "./proxy-form";

// check:secrets-allow: the fictional password of the reference
const PASSWORD = "harbor-lamp-42";

function open(start?: ProxyStart, profileId: string | null = "farm014") {
  const book = new StubProxyBook();
  const service: ProxiesService = createStubProxies(book);
  for (const key of Object.keys(service) as (keyof ProxiesService)[]) vi.spyOn(service, key);
  const onClose = vi.fn();
  const onSaved = vi.fn();
  renderUi(
    <NewProxyDialog
      profileId={profileId}
      onClose={onClose}
      onSaved={onSaved}
      {...(start ? { start } : {})}
    />,
    { services: { proxies: service } },
  );
  return { service, book, onClose, onSaved };
}

const type = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name });

function fill(host = "198.51.100.77") {
  type("Host", host);
  type("Port", "1080");
  type("Login", "user14");
  type("Password", PASSWORD);
}

describe("NewProxyDialog (PR-09): check first, then save", () => {
  it("keeps «Check and save» off until the fields follow the rules of the core", () => {
    open();
    expect(screen.getByRole("dialog", { name: "New proxy" })).toBeInTheDocument();
    expect(button("Check and save")).toBeDisabled();
    fill();
    type("Port", "70000");
    expect(button("Check and save")).toBeDisabled();
    type("Port", "1080");
    expect(button("Check and save")).toBeEnabled();
  });

  it("checks through the core, shows the reply time and saves the proxy for the profile", async () => {
    const { service, onSaved } = open();
    fill();
    fireEvent.click(button("Check and save"));
    expect(await screen.findByText("Works. Replied in 182 ms.")).toBeInTheDocument();
    expect(service.checkNew).toHaveBeenCalledWith({
      scheme: "socks5",
      host: "198.51.100.77",
      port: 1080,
      login: "user14",
      password: PASSWORD,
    });
    fireEvent.click(button("Save proxy"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("p5"));
    expect(service.saveChecked).toHaveBeenCalledWith("farm014");
  });

  it("shows a proxy that did not answer and lets the person check again", async () => {
    const { service } = open();
    fill("203.0.113.8");
    fireEvent.click(button("Check and save"));
    expect(await screen.findByText("No reply within 10 seconds.")).toBeInTheDocument();
    expect(button("Check and save")).toBeEnabled();
    expect(service.saveChecked).not.toHaveBeenCalled();
  });

  it("drops a working check when a field changes or the dialog is cancelled", async () => {
    const { service, onClose } = open();
    fill();
    fireEvent.click(button("Check and save"));
    await screen.findByText("Works. Replied in 182 ms.");
    type("Port", "1081");
    expect(screen.queryByText("Works. Replied in 182 ms.")).toBeNull();
    expect(button("Check and save")).toBeEnabled();
    expect(service.forgetChecked).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Check and save"));
    await screen.findByText("Works. Replied in 182 ms.");
    fireEvent.click(button("Cancel"));
    expect(onClose).toHaveBeenCalled();
    expect(service.forgetChecked).toHaveBeenCalledTimes(2);
  });

  it("opens in a reference state with the fields and the result, the password hidden", () => {
    open({
      fields: {
        scheme: "socks5",
        host: "198.51.100.24",
        port: "1080",
        login: "user14",
        password: PASSWORD,
      },
      phase: { kind: "checking" },
    });
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(button("Checking…")).toBeInTheDocument();
    expect(button("Cancel")).toBeEnabled();
  });

  it("drops a check that worked after the dialog was closed", async () => {
    const { service, onClose } = open();
    fill();
    fireEvent.click(button("Check and save"));
    fireEvent.click(button("Cancel"));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(service.forgetChecked).toHaveBeenCalled());
  });

  it("marks the field a refusal of the core is about", async () => {
    const { service } = open();
    vi.mocked(service.checkNew).mockRejectedValueOnce("InvalidHost");
    fill();
    fireEvent.click(button("Check and save"));
    await waitFor(() =>
      expect(screen.getByLabelText("Host")).toHaveAttribute("aria-invalid", "true"),
    );
  });
});
