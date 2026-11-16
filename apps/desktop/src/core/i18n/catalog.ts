import catalog from "./strings.json";
import type { Catalogs } from "./translator";

/** The string catalog of the interface: one table per language, copied from the frozen reference. */
export const CATALOGS = catalog as unknown as Catalogs;
