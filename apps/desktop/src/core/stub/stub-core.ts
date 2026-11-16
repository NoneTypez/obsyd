import type { CoreServices } from "../services";
import { parseDevParams } from "./dev-params";

/** The stand-in for the Rust core in the browser (`pnpm dev` and the `stub` build mode). */
export function createStubCore(search: string): CoreServices {
  return { dev: parseDevParams(search) };
}
