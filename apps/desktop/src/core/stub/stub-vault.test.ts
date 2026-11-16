import { describe, expect, expectTypeOf, it } from "vitest";
import type { commands, RevealedSecret, VaultError, VaultStatus } from "../bindings";
import type { VaultService } from "../services";
import { createStubVault, STUB_PASSWORD, STUB_SECRET_ID, STUB_SECRET_VALUE } from "./stub-vault";

type Commands = typeof commands;
type Result<F extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;

describe("the vault contract follows the generated bindings", () => {
  it("has the same call and result types as the Rust commands", () => {
    expectTypeOf<Result<VaultService["status"]>>().toEqualTypeOf<VaultStatus>();
    expectTypeOf<Result<VaultService["revealSecret"]>>().toEqualTypeOf<RevealedSecret>();
    expectTypeOf<Result<VaultService["unlock"]>>().toEqualTypeOf<Result<Commands["unlock"]>>();
    expectTypeOf<Parameters<VaultService["unlock"]>[0]>().toEqualTypeOf<
      Parameters<Commands["unlock"]>[0]
    >();
    expectTypeOf<Parameters<VaultService["createVault"]>[0]>().toEqualTypeOf<
      Parameters<Commands["createVault"]>[0]
    >();
    expectTypeOf<Parameters<VaultService["setAutoLockMinutes"]>[0]>().toEqualTypeOf<
      Parameters<Commands["setAutoLockMinutes"]>[0]
    >();
    expectTypeOf<Parameters<VaultService["revealSecret"]>[0]>().toEqualTypeOf<
      Parameters<Commands["revealSecret"]>[0]
    >();
    expectTypeOf<Parameters<VaultService["revealSecret"]>[1]>().toEqualTypeOf<
      Parameters<Commands["revealSecret"]>[1]
    >();
    expect(true).toBe(true);
  });
});

async function rejection(promise: Promise<unknown>): Promise<VaultError | "resolved"> {
  try {
    await promise;
    return "resolved";
  } catch (error) {
    return error as VaultError;
  }
}

describe("the stub vault", () => {
  it("starts unlocked with the default auto-lock time", async () => {
    expect(await createStubVault().status()).toEqual({ state: "Unlocked", autoLockMinutes: 15 });
  });

  it("locks and unlocks with the fictional password and refuses a wrong one", async () => {
    const vault = createStubVault();
    await vault.lock();
    expect((await vault.status()).state).toBe("Locked");
    expect(await rejection(vault.unlock("fictional-pass-9999"))).toBe("WrongPassword");
    await vault.unlock(STUB_PASSWORD);
    expect((await vault.status()).state).toBe("Unlocked");
    expect(await rejection(vault.unlock(STUB_PASSWORD))).toBe("AlreadyUnlocked");
  });

  it("creates a vault only when there is none, with the rules of the reference", async () => {
    const vault = createStubVault("Uninitialized");
    expect(await rejection(vault.createVault("short1"))).toBe("PasswordTooShort");
    expect(await rejection(vault.createVault("only-letters-here"))).toBe(
      "PasswordNeedsLettersAndDigits",
    );
    await vault.createVault(STUB_PASSWORD);
    expect((await vault.status()).state).toBe("Unlocked");
    expect(await rejection(vault.createVault(STUB_PASSWORD))).toBe("AlreadyInitialized");
  });

  it("keeps the auto-lock time within five minutes and two hours", async () => {
    const vault = createStubVault();
    expect(await rejection(vault.setAutoLockMinutes(4))).toBe("AutoLockOutOfRange");
    expect(await rejection(vault.setAutoLockMinutes(121))).toBe("AutoLockOutOfRange");
    await vault.setAutoLockMinutes(30);
    expect((await vault.status()).autoLockMinutes).toBe(30);
  });

  it("reveals only after the password is entered again, for twenty seconds", async () => {
    const vault = createStubVault();
    expect(await rejection(vault.revealSecret(STUB_SECRET_ID, "fictional-pass-9999"))).toBe(
      "WrongPassword",
    );
    expect(await rejection(vault.revealSecret(99, STUB_PASSWORD))).toBe("UnknownSecret");
    expect(await vault.revealSecret(STUB_SECRET_ID, STUB_PASSWORD)).toEqual({
      value: STUB_SECRET_VALUE,
      hideAfterMs: 20_000,
    });
    await vault.lock();
    expect(await rejection(vault.revealSecret(STUB_SECRET_ID, STUB_PASSWORD))).toBe("Locked");
  });
});
