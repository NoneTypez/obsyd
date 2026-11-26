import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProfilesService } from "../../../../core/profiles-service";
import type { ProxiesService } from "../../../../core/proxies-service";
import { parseDevParams } from "../../../../core/stub/dev-params";
import { createStubProfiles } from "../../../../core/stub/stub-profiles";
import { createStubProxies, StubProxyBook } from "../../../../core/stub/stub-proxies";
import { openProfile } from "../testing";

const dialog = () => screen.getByRole("dialog");
const inDialog = (name: string) => within(dialog()).getByRole("button", { name });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

function spied<T extends object>(service: T): T {
  for (const key of Object.keys(service) as (keyof T)[]) vi.spyOn(service, key as never);
  return service;
}

async function opened(state = "normal", tab = "/proxy") {
  const book = new StubProxyBook();
  const dev = parseDevParams(`?screen=profile&state=${state}`);
  const profiles: ProfilesService = spied(createStubProfiles(dev, book));
  const proxies: ProxiesService = spied(createStubProxies(book));
  openProfile({ profiles, proxies }, `/profiles/farm014${tab}`);
  await screen.findByRole("heading", { name: "Farm 014" });
  return { profiles, proxies };
}

describe("the proxy of a profile (P05)", () => {
  it("«Change» lists the proxies with their checks and points the profile at the chosen one", async () => {
    const { proxies } = await opened();
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    expect(
      await within(dialog()).findByRole("heading", { name: "Proxy for this profile" }),
    ).toBeInTheDocument();
    const choices = within(dialog()).getAllByRole("radio");
    expect(choices).toHaveLength(4);
    expect(choices[0]).toBeChecked();
    expect(within(dialog()).getByText("http://203.0.113.8:8080")).toBeInTheDocument();
    expect(within(dialog()).getByText("Not responding")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByLabelText(/198\.51\.100\.31/));
    fireEvent.click(inDialog("Use proxy"));
    await closed();
    expect(proxies.assign).toHaveBeenCalledWith("farm014", "p2");
    expect(await screen.findByText("198.51.100.31:1080")).toBeInTheDocument();
  });

  it("adds a new proxy from the list: checked, saved and given to the profile", async () => {
    const { proxies } = await opened();
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    fireEvent.click(await within(dialog()).findByRole("button", { name: "Add a new proxy" }));
    expect(within(dialog()).getByRole("heading", { name: "New proxy" })).toBeInTheDocument();
    const type = (label: string, value: string) =>
      fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });
    type("Host", "198.51.100.77");
    type("Port", "1080");
    fireEvent.click(inDialog("Check and save"));
    expect(await within(dialog()).findByText("Works. Replied in 182 ms.")).toBeInTheDocument();
    fireEvent.click(inDialog("Save proxy"));
    await closed();
    expect(proxies.saveChecked).toHaveBeenCalledWith("farm014");
    expect(await screen.findByText("198.51.100.77:1080")).toBeInTheDocument();
  });

  it("«Check» asks the core about the stored proxy and shows the answer", async () => {
    const { proxies } = await opened();
    fireEvent.click(await screen.findByRole("button", { name: "Check" }));
    await waitFor(() => expect(proxies.check).toHaveBeenCalledWith("p1"));
    expect(await screen.findByText("Replied in 182 ms")).toBeInTheDocument();
  });

  it("a profile without a proxy chooses one from the empty state", async () => {
    const { proxies } = await opened("empty");
    fireEvent.click(await screen.findByRole("button", { name: "Choose proxy" }));
    expect(await within(dialog()).findAllByRole("radio")).toHaveLength(4);
    fireEvent.click(inDialog("Use proxy"));
    await closed();
    expect(proxies.assign).toHaveBeenCalledWith("farm014", "p1");
  });

  it("«Edit profile» chooses the proxy among the proxies of the list, or none", async () => {
    const { profiles } = await opened("normal", "");
    await screen.findByText("$14,280");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0] as HTMLElement);
    const select = await within(dialog()).findByRole("button", { name: /Proxy/ });
    expect(select).toHaveTextContent("socks5://198.51.100.24:1080");
    fireEvent.pointerDown(select, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "No proxy" }));
    fireEvent.click(inDialog("Save"));
    await closed();
    expect(profiles.update).toHaveBeenCalledWith(
      expect.objectContaining({ profileId: "farm014", proxyId: null }),
    );
  });
});
