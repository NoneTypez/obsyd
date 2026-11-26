import { describe, expect, it, vi } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import { demoProfiles } from "../../../core/stub/profiles-demo";
import type { MenuEntry } from "../../../ui/Menu";
import { type ProfileMenuActions, profileMenu } from "./profile-menu";

const [first] = demoProfiles("normal");
if (!first) throw new Error("the demo list has a first profile");

const TRANSFERS: MenuEntry[] = [
  { label: "Deposit to exchange", items: [] },
  { label: "Withdraw from exchange", items: [] },
];

function actions(): ProfileMenuActions {
  return {
    onOpen: vi.fn(),
    onEdit: vi.fn(),
    onMove: vi.fn(),
    onExport: vi.fn(),
    onDelete: vi.fn(),
  };
}

/** What the menu reads as, top to bottom: `—` a separator, `[…]` the head. */
const shape = (entries: MenuEntry[]) =>
  entries.map((entry) => {
    if (entry === "separator") return "—";
    return "head" in entry ? `[${entry.head}]` : entry.label;
  });

const pick = (entries: MenuEntry[], label: string) => {
  const entry = entries.find((e) => e !== "separator" && "label" in e && e.label === label);
  if (entry && entry !== "separator" && "onSelect" in entry) entry.onSelect?.();
};

describe("the menu of a profile row (PR-09, P06): one list for the row and for the selection", () => {
  const tr = createTranslator("en", CATALOGS);

  it("one profile: open and edit, then the actions of the bar, the transfers and delete", () => {
    const menu = profileMenu({
      tr,
      row: first,
      ids: [first.id],
      transfers: TRANSFERS,
      actions: actions(),
    });
    expect(shape(menu)).toEqual([
      ...["Open", "Edit", "Move to group…", "Start run", "Export CSV", "—"],
      ...["Deposit to exchange", "Withdraw from exchange", "—", "Delete"],
    ]);
    expect(menu.at(-1)).toMatchObject({ danger: true });
  });

  it("a row of a selection or the bar: says how many profiles and leaves open and edit out", () => {
    const ids = [first.id, "farm007", "farm022"];
    for (const row of [first, undefined]) {
      const menu = profileMenu({ tr, row, ids, transfers: TRANSFERS, actions: actions() });
      expect(shape(menu)).toEqual([
        ...["[3 profiles]", "Move to group…", "Start run", "Export CSV", "—"],
        ...["Deposit to exchange", "Withdraw from exchange", "—", "Delete"],
      ]);
    }
  });

  it("every item acts on the profiles of the menu; a run waits for its task (Q55)", () => {
    const one = actions();
    const single = profileMenu({ tr, row: first, ids: [first.id], transfers: [], actions: one });
    for (const label of ["Open", "Edit"]) pick(single, label);
    expect(one.onOpen).toHaveBeenCalledWith(first);
    expect(one.onEdit).toHaveBeenCalledWith(first);
    const many = actions();
    const ids = [first.id, "farm007"];
    const menu = profileMenu({ tr, ids, transfers: [], actions: many });
    for (const label of ["Move to group…", "Export CSV", "Delete"]) pick(menu, label);
    expect(many.onMove).toHaveBeenCalledWith(ids);
    expect(many.onExport).toHaveBeenCalledWith(ids);
    expect(many.onDelete).toHaveBeenCalledWith(ids);
    const run = menu.find((e) => e !== "separator" && "label" in e && e.label === "Start run");
    expect(run).not.toHaveProperty("onSelect");
  });
});
