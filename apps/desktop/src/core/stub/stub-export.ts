import type { ExportError, ExportPlace, ExportSet, PreviewSet, SetInfo } from "../bindings";
import {
  type ExportRequest,
  type ExportService,
  exportFileName,
  exportFolderName,
} from "../export-service";
import type { Lang } from "../i18n/lang";
import demo from "./export-demo.json";
import { RU_LOG_CELLS } from "./export-log-ru";
import { STUB_PASSWORD } from "./stub-vault";

/** The master password the reference types into the export gate (prototype exports.js): fictional. */
export const STUB_EXPORT_PASSWORD = "harbor-lamp-4821";
/** The date in the file names of the reference (prototype exportdata.js). */
const STUB_DATE = "2026-11-13";
/** The sets with a time, which offer a period (prototype exportdata.js `period: true`, L02). */
const PERIOD_SETS: readonly ExportSet[] = ["run_events", "audit"];
/** The word of confirmation in both languages, as the core checks it (`wl.exp.keys.word`). */
const WORDS = ["EXPORT", "ЭКСПОРТ"];

interface DemoSet extends SetInfo {
  sample: { id: string; cells: (string | null)[] }[];
}

/** The journal's sets in the window's language, as the core writes them (L02). */
function inLanguage(entry: DemoSet, lang: Lang): DemoSet {
  const words = lang === "ru" ? RU_LOG_CELLS[entry.set] : undefined;
  if (!words) return entry;
  const sample = entry.sample.map((row) => ({
    ...row,
    cells: row.cells.map((cell, i) => words[row.id]?.[i] ?? cell),
  }));
  return { ...entry, sample };
}

/** The demo sets of a reference state: `many` has its own wallets and profiles. */
function demoSets(state: string | undefined, lang: Lang): DemoSet[] {
  const base = (demo.normal as DemoSet[]).map((entry) => inLanguage(entry, lang));
  if (state !== "many") return base;
  const many = demo.many as DemoSet[];
  return base.map((entry) => many.find((other) => other.set === entry.set) ?? entry);
}

function refuse(error: ExportError): Promise<never> {
  return Promise.reject(error);
}

interface Chosen {
  info: DemoSet;
  rows: string[] | null;
  columns: string[];
}

function choose(sets: DemoSet[], request: ExportRequest): Chosen[] {
  return request.sets.map((choice) => {
    const info = sets.find((entry) => entry.set === choice.set) as DemoSet;
    const keys = info.columns.map((column) => column.key);
    return { info, rows: choice.rows ?? null, columns: choice.columns ?? keys };
  });
}

function preview(chosen: Chosen): PreviewSet {
  const { info, rows } = chosen;
  const sample = rows ? info.sample.filter((row) => rows.includes(row.id)) : info.sample;
  return {
    set: info.set,
    columns: info.columns.map((column) => column.key),
    rows: sample.map((row) => row.cells.map((cell, i) => (info.columns[i]?.gated ? null : cell))),
    total: rows ? rows.length : info.rows,
  };
}

const gatedOf = (chosen: Chosen): number =>
  chosen.info.columns.filter((column) => column.gated && chosen.columns.includes(column.key))
    .length;

function confirmation(gated: number, password: string | null, word: string | null) {
  if (gated === 0) return undefined;
  if (!password || !word) return "ConfirmationRequired";
  if (!WORDS.includes(word)) return "WrongWord";
  return password === STUB_PASSWORD || password === STUB_EXPORT_PASSWORD
    ? undefined
    : "WrongPassword";
}

/** The Data tab of Settings (O02) reads the list: its loading state never answers, its error state refuses. */
function listingState(state: string | undefined): Promise<void> {
  if (state === "loading") return new Promise(() => {});
  if (state === "error") return Promise.reject(new Error("stub: the reference's error state"));
  return Promise.resolve();
}

/**
 * The export of the stub core: the demo sets of the reference, checked the way the Rust core checks them; the
 * journal's words in the language of the reference state.
 */
export function createStubExport(
  state: string | undefined,
  lang: Lang = "en",
  options: { listing?: boolean } = {},
): ExportService {
  const sets = demoSets(state, lang);
  let place: ExportPlace | null = null;
  return {
    sets: async () => {
      await listingState(options.listing ? state : undefined);
      return sets.map(({ set, rows, columns }) => ({
        set,
        rows,
        columns,
        period: PERIOD_SETS.includes(set),
      }));
    },
    preview: async (request) => choose(sets, request).map(preview),
    pickPlace: async (chosen: ExportSet[]) => {
      const [first] = chosen;
      if (!first) return null;
      place =
        chosen.length > 1
          ? { name: exportFolderName(STUB_DATE), folder: true }
          : { name: exportFileName(first, STUB_DATE), folder: false };
      return place;
    },
    run: async (request, password, word) => {
      const chosen = choose(sets, request);
      if (chosen.length === 0 || chosen.some((c) => c.columns.length === 0)) {
        return refuse("NothingChosen");
      }
      if (!place) return refuse("NoPlace");
      if (place.folder !== chosen.length > 1) return refuse("PlaceMismatch");
      const gated = chosen.reduce((sum, c) => sum + gatedOf(c), 0);
      const refused = confirmation(gated, password, word);
      if (refused) return refuse(refused);
      const name = place.name;
      place = null;
      return {
        name,
        files: chosen.length,
        rows: chosen.reduce((sum, c) => sum + (c.rows ? c.rows.length : c.info.rows), 0),
        columns: chosen.reduce((sum, c) => sum + c.columns.length, 0),
        gatedColumns: gated,
      };
    },
    fileDate: () => STUB_DATE,
  };
}
