import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { KeyFileInfo, WalletsService } from "../../core/wallets-service";
import { useGenerate } from "./generate/use-generate";
import { useImport } from "./import/use-import";

// `pnpm tauri dev` renders under StrictMode, which runs every effect as mount, cleanup, mount. A hook that only
// clears its "still mounted" flag in a cleanup kept it cleared and dropped every answer of the core: the
// generation dialog never opened and a chosen key file never showed (Q84, found in the real window).
// RTL runs the effects twice only with its own option: a <StrictMode> wrapper around the hook does not.
const strict = { reactStrictMode: true } as const;

describe("the wallets dialogs under StrictMode (the dev window)", () => {
  it("the generation dialog takes the networks the core offers", async () => {
    const service = {
      networks: vi.fn(async () => ["evm", "bitcoin"]),
    } as unknown as WalletsService;
    const { result } = renderHook(() => useGenerate(service, undefined, () => {}), strict);
    await waitFor(() => expect(result.current.networks).toEqual(["evm", "bitcoin"]));
  });

  it("the import dialog shows the key file chosen in the core's Open dialog", async () => {
    const file: KeyFileInfo = { name: "keys.txt", lines: 3 };
    const service = { pickKeyFile: vi.fn(async () => file) } as unknown as WalletsService;
    const { result } = renderHook(
      () =>
        useImport(
          service,
          undefined,
          () => {},
          () => {},
        ),
      strict,
    );
    await act(async () => {
      await result.current.pick();
    });
    expect(result.current.step).toEqual({ kind: "selected", file });
  });
});
