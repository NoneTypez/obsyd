import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakePlugins, openPlugins } from "../testing";

describe("the install wizard of an exchange adapter (E09)", () => {
  it("opens from «Install adapter» on the adapters tab and chooses a folder", async () => {
    const service = fakePlugins();
    openPlugins({ plugins: service });
    await screen.findByText("bridge");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Exchange adapters 1" }));
    await screen.findByText("acme-ex");
    fireEvent.click(screen.getByRole("button", { name: "Install adapter" }));
    const dialog = await screen.findByRole("dialog", { name: "Install an exchange adapter" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose an adapter folder" }));
    expect(await within(dialog).findByText("recap")).toBeInTheDocument();
    expect(service.pickFolder).toHaveBeenCalledTimes(1);
  });
});
