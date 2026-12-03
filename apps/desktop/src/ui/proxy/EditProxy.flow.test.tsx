import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProxiesService } from "../../core/proxies-service";
import { demoSettingsProxies } from "../../core/stub/settings-proxies-demo";
import { createStubProxies, StubProxyBook } from "../../core/stub/stub-proxies";
import { renderUi } from "../testing";
import { NewProxyDialog } from "./NewProxyDialog";
import { formFields, KEPT_MASK } from "./proxy-form";

async function open() {
  const service: ProxiesService = createStubProxies(
    new StubProxyBook(demoSettingsProxies("normal")),
  );
  for (const key of Object.keys(service) as (keyof ProxiesService)[]) vi.spyOn(service, key);
  const onSaved = vi.fn();
  const fields = formFields(await service.form("px1"));
  renderUi(
    <NewProxyDialog
      profileId={null}
      edit={{ id: "px1", fields }}
      onClose={vi.fn()}
      onSaved={onSaved}
    />,
    { services: { proxies: service } },
  );
  return { service, onSaved };
}

const button = (name: string) => screen.getByRole("button", { name });

describe("«Edit proxy» (ST-05, S03): the same check first, then save", () => {
  it("opens with the stored fields and dots for the kept password, and keeps it", async () => {
    const { service, onSaved } = await open();
    expect(screen.getByRole("dialog", { name: "Edit proxy" })).toBeInTheDocument();
    expect(screen.getByLabelText("Host")).toHaveValue("198.51.100.24");
    expect(screen.getByLabelText("Password")).toHaveValue(KEPT_MASK);
    fireEvent.change(screen.getByLabelText("Port"), { target: { value: "1081" } });
    fireEvent.click(button("Check and save"));
    await screen.findByRole("button", { name: "Save proxy" });
    expect(service.checkEdit).toHaveBeenCalledWith(
      expect.objectContaining({ proxyId: "px1", port: 1081, password: null }),
    );
    fireEvent.click(button("Save proxy"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("px1"));
    expect(service.saveEdit).toHaveBeenCalled();
    expect(service.saveChecked).not.toHaveBeenCalled();
  });

  it("sends what is typed over the dots as the new password", async () => {
    const { service } = await open();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: `${KEPT_MASK}n` } });
    expect(screen.getByLabelText("Password")).toHaveValue("n");
    fireEvent.click(button("Check and save"));
    await waitFor(() =>
      expect(service.checkEdit).toHaveBeenCalledWith(expect.objectContaining({ password: "n" })),
    );
  });
});
