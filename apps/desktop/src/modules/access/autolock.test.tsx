import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ShellStatus } from "../../core/services";
import { createStubVault, STUB_PASSWORD } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

const RUNS: ShellStatus["runs"] = [
  {
    id: "r1",
    project: "Nebula L2",
    plugin: "claim",
    done: 62,
    total: 100,
    spentCents: 41200n,
    limitCents: 80000n,
    minutesLeft: 84,
  },
  {
    id: "r2",
    project: "Helix Lend",
    plugin: "daily",
    done: 38,
    total: 50,
    spentCents: 9600n,
    limitCents: 30000n,
    minutesLeft: 310,
  },
];

const SHELL: ShellStatus = { runsActive: 2, logErrors: 0, connection: "ok", runs: RUNS };

describe("the auto-lock screen", () => {
  it("says how many runs go on and lists them with progress, limit and time left", async () => {
    openAccess("/access/autolock", {
      services: { vault: createStubVault("Locked"), shell: SHELL },
    });
    await screen.findByRole("heading", { name: "OBSYD is locked" });
    expect(
      screen.getByText(/2 runs are still going\. A new run can start after you unlock\./),
    ).toBeInTheDocument();
    expect(screen.getByText("Nebula L2 · claim")).toBeInTheDocument();
    expect(screen.getByText("62 of 100 actions")).toBeInTheDocument();
    expect(screen.getByText(/\$412 of \$800 limit/)).toBeInTheDocument();
    expect(screen.getByText("1h 24m left")).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("uses the Russian plural and unlocks like the unlock screen", async () => {
    const router = openAccess("/access/autolock", {
      services: { vault: createStubVault("Locked"), shell: SHELL },
      lang: "ru",
    });
    await screen.findByRole("heading", { name: "OBSYD заблокирован" });
    expect(screen.getByText(/Продолжаются 2 запуска\./)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Мастер-пароль"), { target: { value: STUB_PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Разблокировать" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("is for a locked vault only", async () => {
    openAccess("/access/autolock", {
      services: { vault: createStubVault("Unlocked"), shell: SHELL },
    });
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeInTheDocument();
  });
});
