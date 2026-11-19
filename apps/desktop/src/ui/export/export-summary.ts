import type { ExportSet, SetInfo } from "../../core/bindings";
import type { ExportForm, ExportScope } from "./export-state";

type PerSet<T> = Partial<Record<ExportSet, T>>;

/** What the dialog derives from the form: counts for the summary line and what the switches show. */
export interface ExportSummary {
  sets: number;
  rows: number;
  /** Gated columns chosen in the ticked sets. */
  gated: number;
  /** Rows per set: the selected rows for the table's own set, otherwise all. */
  rowsOf: PerSet<number>;
  allColumns: PerSet<boolean>;
  allSets: boolean;
  /** A ticked set has gated columns, so «Include all secret columns» can be used. */
  secretsAvailable: boolean;
  allSecrets: boolean;
  canExport: boolean;
}

function rowsOf(info: SetInfo, scope: ExportScope | undefined): number {
  return scope && scope.set === info.set && scope.ids.length > 0 ? scope.ids.length : info.rows;
}

/** `word` is the word of confirmation in the language on the screen; it must be typed exactly. */
export function summarize(
  form: ExportForm,
  infos: SetInfo[],
  scope: ExportScope | undefined,
  word: string,
): ExportSummary {
  const chosenInfos = infos.filter((info) => form.chosen.includes(info.set));
  const picked = (info: SetInfo) => new Set(form.columns[info.set] ?? []);
  const gatedKeys = (info: SetInfo) => info.columns.filter((c) => c.gated).map((c) => c.key);
  const gated = chosenInfos.reduce(
    (sum, info) => sum + gatedKeys(info).filter((key) => picked(info).has(key)).length,
    0,
  );
  const withSecrets = chosenInfos.filter((info) => gatedKeys(info).length > 0);
  const confirmed = gated === 0 || (form.password !== "" && form.word === word);
  const everySetHasColumns = chosenInfos.every((info) => picked(info).size > 0);
  return {
    sets: chosenInfos.length,
    rows: chosenInfos.reduce((sum, info) => sum + rowsOf(info, scope), 0),
    gated,
    rowsOf: Object.fromEntries(infos.map((info) => [info.set, rowsOf(info, scope)])),
    allColumns: Object.fromEntries(
      infos.map((info) => [info.set, info.columns.every((c) => picked(info).has(c.key))]),
    ),
    allSets: infos.length > 0 && chosenInfos.length === infos.length,
    secretsAvailable: withSecrets.length > 0,
    allSecrets:
      withSecrets.length > 0 &&
      withSecrets.every((info) => gatedKeys(info).every((key) => picked(info).has(key))),
    canExport: chosenInfos.length > 0 && everySetHasColumns && confirmed,
  };
}
