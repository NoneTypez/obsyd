import type { ExportSet, SetInfo } from "../../../core/bindings";
import type { ExportStart } from "../../../ui/export/export-state";

/** One line of the Data tab: a data set, its rows and how many of its columns are secret (gated). */
export interface DataRow {
  set: ExportSet;
  rows: number;
  secret: number;
}

/** The lines of the Data tab in the core's order of the sets (`export_sets`, O01). */
export function dataRows(infos: readonly SetInfo[]): DataRow[] {
  return infos.map((info) => ({
    set: info.set,
    rows: info.rows,
    secret: info.columns.filter((column) => column.gated).length,
  }));
}

/** «Choose data…»: the dialog opens with nothing ticked (prototype exports.js `data-export`). */
export const CHOOSE: ExportStart = { sets: [], focus: "wallets" };

/** «Export everything»: every set ticked, the wallets in view (prototype `data-export-all`). */
export function everything(infos: readonly SetInfo[]): ExportStart {
  return { sets: infos.map((info) => info.set), focus: "wallets" };
}
