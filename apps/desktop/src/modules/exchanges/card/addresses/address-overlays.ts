import type { DepositAddressList, DepositRow } from "../../../../core/deposits-service";
import type { CardPreset } from "../../../../core/stub/stub-exchange-card";
import type { CsvStart } from "./csv-state";
import type { AddressPreset } from "./use-address-dialog";

/** What the addresses tab has open over it. */
export type AddressOverlay =
  | { kind: "edit"; row?: DepositRow; preset?: AddressPreset }
  | { kind: "csv"; start?: CsvStart }
  | { kind: "pull" }
  | { kind: "skipped"; empty?: boolean }
  | { kind: "clear"; ids: string[] };

const CSV_STARTS: Record<string, CsvStart> = {
  "csv-pick": "pick",
  "csv-selected": "selected",
  "csv-loading": "loading",
  "csv-report": "report",
  "csv-allrejected": "allrejected",
};

function editPreset(preset: CardPreset, list: DepositAddressList): AddressPreset | undefined {
  const form = preset.addressForm;
  if (!form) return undefined;
  const walletId = list.wallets.find((w) => w.label === form.wallet)?.id ?? "";
  const fields = {
    walletId,
    accountId: form.accountId,
    network: form.network,
    address: form.address,
    memo: form.memo,
  };
  return form.takenBy === undefined ? { form: fields } : { form: fields, takenBy: form.takenBy };
}

/** The overlay a reference state opens once the list is there (`selected` holds the rows a clear names). */
export function presetOverlay(
  preset: CardPreset | undefined,
  list: DepositAddressList,
  selected: string[],
): AddressOverlay | null {
  const overlay = preset?.overlay;
  if (!preset || !overlay) return null;
  if (overlay === "addr-edit" || overlay === "addr-edit-dup") {
    const fields = editPreset(preset, list);
    return fields ? { kind: "edit", preset: fields } : { kind: "edit" };
  }
  const start = CSV_STARTS[overlay];
  if (start) return { kind: "csv", start };
  if (overlay.startsWith("pull-")) return { kind: "pull" };
  if (overlay === "skipped") return { kind: "skipped" };
  if (overlay === "skipped-empty") return { kind: "skipped", empty: true };
  if (overlay === "addr-clear") return { kind: "clear", ids: selected };
  return null;
}
