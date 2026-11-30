import type { ExportPeriod, ExportSet, SetChoice_Deserialize, SetInfo } from "../../core/bindings";
import type { ExportRequest } from "../../core/export-service";

type PerSet<T> = Partial<Record<ExportSet, T>>;

/** What the person has chosen in the export dialog (C08). Columns are kept for every set, ticked or not. */
export interface ExportForm {
  /** The ticked sets, in the order of the core. */
  chosen: ExportSet[];
  /** The set whose columns and preview the right panel shows. */
  focus: ExportSet;
  columns: PerSet<string[]>;
  password: string;
  word: string;
  /** Every set in the order of the core: the ticked ones keep it. */
  order: ExportSet[];
  /** The period of each set with a time (L02); `null` is all time. */
  periods: PerSet<ExportPeriod | null>;
}

/** The period a set with a time starts at (prototype exports.js: the last seven days). */
const FIRST_PERIOD: ExportPeriod = "week";

/** The rows selected in the table that opened the dialog: they apply to that table's set only. */
export interface ExportScope {
  set: ExportSet;
  ids: readonly string[];
}

/** How the dialog opens: the ticked sets and, for the reference states, what is already chosen or typed. */
export interface ExportStart {
  sets: ExportSet[];
  focus?: ExportSet;
  columns?: PerSet<string[]>;
  /** Turn the gated columns of the ticked sets on. */
  secrets?: boolean;
  password?: string;
  word?: string;
}

const openKeys = (info: SetInfo) => info.columns.filter((c) => !c.gated).map((c) => c.key);
const allKeys = (info: SetInfo) => info.columns.map((c) => c.key);
/** The chosen keys in the order of the core's column list. */
const ordered = (info: SetInfo, keys: Set<string>) => allKeys(info).filter((key) => keys.has(key));
const inOrder = (order: ExportSet[], sets: Set<ExportSet>) => order.filter((set) => sets.has(set));

export function initialForm(infos: SetInfo[], start: ExportStart): ExportForm {
  const columns: PerSet<string[]> = {};
  for (const info of infos) {
    const base = start.columns?.[info.set] ?? openKeys(info);
    const gated = start.secrets && start.sets.includes(info.set);
    columns[info.set] = gated ? ordered(info, new Set([...base, ...allKeys(info)])) : base;
  }
  const order = infos.map((info) => info.set);
  return {
    order,
    chosen: inOrder(order, new Set(start.sets)),
    focus: start.focus ?? start.sets[0] ?? infos[0]?.set ?? "wallets",
    columns,
    password: start.password ?? "",
    word: start.word ?? "",
    periods: Object.fromEntries(
      infos.filter((info) => info.period).map((info) => [info.set, FIRST_PERIOD]),
    ),
  };
}

export function setPeriod(form: ExportForm, set: ExportSet, period: ExportPeriod | null) {
  return { ...form, periods: { ...form.periods, [set]: period } };
}

export function toggleSet(form: ExportForm, set: ExportSet, on: boolean): ExportForm {
  const chosen = new Set(form.chosen);
  if (!on) {
    chosen.delete(set);
    return { ...form, chosen: inOrder(form.order, chosen) };
  }
  return { ...form, chosen: inOrder(form.order, chosen.add(set)), focus: set };
}

export function setAllSets(form: ExportForm, on: boolean): ExportForm {
  return { ...form, chosen: on ? [...form.order] : [] };
}

export function toggleColumn(form: ExportForm, info: SetInfo, key: string, on: boolean) {
  const keys = new Set(form.columns[info.set] ?? []);
  if (on) keys.add(key);
  else keys.delete(key);
  return { ...form, columns: { ...form.columns, [info.set]: ordered(info, keys) } };
}

export function setAllColumns(form: ExportForm, info: SetInfo, on: boolean): ExportForm {
  return { ...form, columns: { ...form.columns, [info.set]: on ? allKeys(info) : [] } };
}

/** «Include all secret columns»: the gated columns of every ticked set on or off. */
export function setAllSecrets(form: ExportForm, infos: SetInfo[], on: boolean): ExportForm {
  let next = form;
  for (const info of infos.filter((entry) => form.chosen.includes(entry.set))) {
    for (const column of info.columns.filter((c) => c.gated)) {
      next = toggleColumn(next, info, column.key, on);
    }
  }
  return next;
}

export function exportRequest(form: ExportForm, scope: ExportScope | undefined): ExportRequest {
  return {
    sets: form.chosen.map((set): SetChoice_Deserialize => {
      const rows = scope && scope.set === set && scope.ids.length > 0 ? [...scope.ids] : null;
      const period = form.periods[set];
      return {
        set,
        ...(rows ? { rows } : {}),
        columns: form.columns[set] ?? [],
        ...(period ? { period } : {}),
      };
    }),
  };
}
