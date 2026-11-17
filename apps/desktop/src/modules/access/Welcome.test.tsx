import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubVault } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

describe("the welcome screen", () => {
  it("names the brand, explains the vault and offers to create or restore it", async () => {
    openAccess("/access/welcome", { services: { vault: createStubVault("Uninitialized") } });
    expect(await screen.findByRole("img", { name: "OBSYD" })).toBeInTheDocument();
    expect(screen.getByText(/stay on this machine/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore from backup" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Create vault" }));
    expect(
      await screen.findByRole("heading", { name: "Create a master password" }),
    ).toBeInTheDocument();
  });

  it("speaks Russian", async () => {
    openAccess("/access/welcome", {
      services: { vault: createStubVault("Uninitialized") },
      lang: "ru",
    });
    expect(
      await screen.findByRole("heading", { name: "Добро пожаловать в OBSYD" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Создать хранилище" })).toBeInTheDocument();
  });
});
