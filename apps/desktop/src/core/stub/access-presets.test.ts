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
});
