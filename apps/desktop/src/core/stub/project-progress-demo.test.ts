import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_NOTES, demoMatrix, demoVolume } from "./project-progress-demo";

interface PrototypeData {
  pjMatrix: Record<"normal" | "many", { id: string; name: string; miss: string[] }[]>;
  pjVolume: Record<
    "normal" | "many",
    { name: string; txs: number; volume: number; fees: number; last: string }[]
  >;
  pjDetail: { tasks: { id: string }[]; notes: string };
}

// The prototype builds its matrix and volume itself (data.js); the stub must give the very same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

describe("the progress and volume of the reference project (J03)", () => {
  const data = prototypeData();
  const taskIds = data.pjDetail.tasks.map((task) => task.id);

  it.each(["normal", "many"] as const)(
    "gives the %s matrix of the prototype in its order",
    (kind) => {
      const matrix = demoMatrix(kind);
      expect(matrix.tasks.map((task) => task.id)).toEqual(taskIds);
      const expected = data.pjMatrix[kind].map((row) => ({
        profileId: row.id,
        name: row.name,
        done: taskIds.filter((id) => !row.miss.includes(id)),
      }));
      expect(matrix.rows).toEqual(expected);
    },
  );

  it.each(["normal", "many"] as const)("gives the %s volume of the prototype in cents", (kind) => {
    const volume = demoVolume(kind);
    const expected = data.pjVolume[kind].map((row) => ({
      name: row.name,
      transactions: row.txs,
      volume: { raw: String(row.volume), decimals: 2 },
      fees: { raw: String(row.fees), decimals: 2 },
      // The reference shows UTC dates; zone-less local times show the same on any machine.
      last: row.last.replace(/Z$/, ""),
    }));
    expect(volume.rows.map(({ profileId: _, ...row }) => row)).toEqual(expected);
    const sum = (pick: (row: (typeof expected)[number]) => string) =>
      String(expected.reduce((total, row) => total + Number(pick(row)), 0));
    expect(volume.transactions).toBe(expected.reduce((total, row) => total + row.transactions, 0));
    expect(volume.volume).toEqual({ raw: sum((row) => row.volume.raw), decimals: 2 });
    expect(volume.fees).toEqual({ raw: sum((row) => row.fees.raw), decimals: 2 });
  });

  it("keeps the notes of the prototype", () => {
    expect(DEMO_NOTES).toBe(data.pjDetail.notes);
  });
});
