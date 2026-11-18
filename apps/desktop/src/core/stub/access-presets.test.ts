import { describe, expect, it } from "vitest";
import { createStubCore } from "./stub-core";
import { STUB_RECOVERY_KEY } from "./stub-vault";

const VALID = "harbor-lamp-42-silent";

describe("the stub core on the reference access screens (A01)", () => {
  it("has no vault yet on the welcome and password screens", async () => {
    for (const query of ["?screen=welcome&state=normal", "?screen=create-password&state=weak"]) {
      expect((await createStubCore(query).vault.status()).state).toBe("Uninitialized");
    }
  });

  it("is in the middle of the key step on the recovery key screen", async () => {
    const core = createStubCore("?screen=recovery-key&state=normal");
    expect((await core.vault.status()).state).toBe("Unlocked");
    expect(await core.vault.saveRecoveryKey()).toBe("Saved");
    expect(core.dev.access).toMatchObject({ recoveryKey: STUB_RECOVERY_KEY, confirmed: false });
    expect(createStubCore("?screen=recovery-key&state=confirmed").dev.access?.confirmed).toBe(true);
  });

  it("is locked on the unlock screen and open everywhere else", async () => {
    expect((await createStubCore("?screen=unlock&state=normal").vault.status()).state).toBe(
      "Locked",
    );
    expect((await createStubCore("?screen=kit&state=normal").vault.status()).state).toBe(
      "Unlocked",
    );
    expect((await createStubCore("").vault.status()).state).toBe("Unlocked");
  });

  it("fills the password form as the reference states show it", () => {
    const preset = (state: string) =>
      createStubCore(`?screen=create-password&state=${state}`).dev.access;
    expect(preset("normal")).toMatchObject({ password: "", repeat: "", touched: false });
    expect(preset("weak")).toMatchObject({ password: "summer2026", repeat: "", touched: true });
    expect(preset("mismatch")).toMatchObject({
      password: VALID,
      repeat: `${VALID}1`,
      touched: true,
    });
    expect(preset("ready")).toMatchObject({ password: VALID, repeat: VALID, loading: false });
    expect(preset("loading")).toMatchObject({ password: VALID, repeat: VALID, loading: true });
  });

  it("has no access preset on other screens", () => {
    expect(createStubCore("?screen=kit&state=normal").dev.access).toBeUndefined();
  });

  it("starts the restore screens on a clean install, filled as the five reference states show them", async () => {
    const preset = (state: string) => createStubCore(`?screen=restore-backup&state=${state}`);
    for (const state of ["normal", "selected", "wrong", "loading", "done"]) {
      expect((await preset(state).vault.status()).state).toBe("Uninitialized");
    }
    const file = { name: "obsyd-backup-2026-11-10", sizeKb: 842 };
    expect(preset("normal").dev.access?.restore).toEqual({ password: "", refused: false });
    expect(preset("selected").dev.access?.restore).toEqual({
      file,
      password: "",
      refused: false,
    });
    expect(preset("wrong").dev.access?.restore).toEqual({
      file,
      password: "harbor-lamp-41",
      refused: true,
    });
    expect(preset("loading").dev.access?.restore).toEqual({
      file,
      password: "",
      refused: false,
      percent: 64,
    });
    expect(preset("done").dev.access?.restore).toEqual({
      password: "",
      refused: false,
      report: { profiles: 52, wallets: 112, exchangeAccounts: 6 },
    });
  });

  it("lets the person restore from the filled states, as the file is already chosen", async () => {
    const core = createStubCore("?screen=restore-backup&state=selected");
    expect(await core.vault.restoreBackup(VALID)).toMatchObject({ profiles: 52 });
  });
});
