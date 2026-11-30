// The journal's preview cells of the reference in Russian (L02): the core writes the run log and the audit log in
// the window's language, and the prototype's preview (`O.logCells`) does too, while `export-demo.json` holds the
// English dump. Words only: times, levels and results stay as they are. `modules/log/export-words.test.ts` says them
// again with the journal's own word functions.

const NBSP = " ";

/** Per set, per sample row id: the cells that differ in Russian, by column. */
export const RU_LOG_CELLS: Record<string, Record<string, Record<number, string>>> = {
  run_events: {
    t0: { 4: "Sui RPC: лимит запросов (429), повтор через 30 с" },
    "r1-10": { 4: "Farm 033: шаг начат" },
  },
  audit: {
    a0: { 1: "Экспорт", 2: "Журнал запусков, CSV" },
    a1: { 1: "Разрешение запуска", 2: `Helix Lend · daily, до 300${NBSP}$` },
  },
};
