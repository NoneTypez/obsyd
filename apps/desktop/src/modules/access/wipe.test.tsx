import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubVault } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

async function openWipe(lang: "en" | "ru" = "en") {
  const vault = createStubVault("Locked");
  const router = openAccess("/access/forgot", { services: { vault }, lang });
  const lost = lang === "en" ? "I lost the password and the key" : "Нет ни пароля, ни ключа";
  fireEvent.click(await screen.findByRole("button", { name: lost }));
  await screen.findByRole("dialog");
  return { vault, router };
}

describe("resetting the vault", () => {
  it("needs the exact word before the destructive button opens", async () => {
    await openWipe();
    const action = screen.getByRole("button", { name: "Delete everything" });
    expect(action).toBeDisabled();
    const word = screen.getByLabelText("Type DELETE to confirm");
    for (const typed of ["delete", "DELETE ", "DELET", " DELETE"]) {
      fireEvent.change(word, { target: { value: typed } });
      expect(action).toBeDisabled();
    }
    fireEvent.change(word, { target: { value: "DELETE" } });
    expect(action).toBeEnabled();
  });

  it("asks for the Russian word in Russian", async () => {
    await openWipe("ru");
    const word = screen.getByLabelText("Введите УДАЛИТЬ для подтверждения");
    const action = screen.getByRole("button", { name: "Удалить всё" });
    fireEvent.change(word, { target: { value: "DELETE" } });
    expect(action).toBeDisabled();
    fireEvent.change(word, { target: { value: "УДАЛИТЬ" } });
    expect(action).toBeEnabled();
  });

  it("wipes the vault and goes to the first run", async () => {
    const { vault, router } = await openWipe();
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), {
      target: { value: "DELETE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete everything" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/welcome"));
    expect((await vault.status()).state).toBe("Uninitialized");
  });

  it("changes nothing when the person cancels", async () => {
    const { vault } = await openWipe();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await vault.status()).state).toBe("Locked");
  });

  it("opens over the unlock screen for the reference overlay, with the word typed when ready", async () => {
    const { accessPreset } = await import("../../core/stub/access-presets");
    const dev = {
      screen: "unlock",
      state: "normal",
      overlay: "wipe-ready",
      lang: "en" as const,
      extra: {},
      access: accessPreset("unlock", "normal"),
    };
    openAccess("/access/unlock", { services: { vault: createStubVault("Locked"), dev } });
    await screen.findByRole("dialog");
    expect(screen.getByLabelText("Type DELETE to confirm")).toHaveValue("DELETE");
    expect(screen.getByRole("button", { name: "Delete everything" })).toBeEnabled();
  });
});
