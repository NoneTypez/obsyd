import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { getCoreInfo, installDevHandle } from "./bridge";

afterEach(() => {
  clearMocks();
  delete window.__obsyd;
  delete window.__TAURI_INTERNALS__;
});

describe("getCoreInfo", () => {
  it("calls the core_info command and returns its typed result", async () => {
    const calls: string[] = [];
    mockIPC((command) => {
      calls.push(command);
      return { name: "OBSYD", version: "0.1.0" };
    });

    const info = await getCoreInfo();

    expect(calls).toEqual(["core_info"]);
    expect(info).toEqual({ name: "OBSYD", version: "0.1.0" });
  });
});

describe("installDevHandle", () => {
  it("exposes coreInfo on window.__obsyd when the page runs inside Tauri", async () => {
    mockIPC(() => ({ name: "OBSYD", version: "0.1.0" }));

    installDevHandle(window);

    expect(await window.__obsyd?.coreInfo()).toEqual({ name: "OBSYD", version: "0.1.0" });
  });

  it("does nothing in a plain browser, where there is no Tauri runtime", () => {
    installDevHandle(window);

    expect(window.__obsyd).toBeUndefined();
  });
});
