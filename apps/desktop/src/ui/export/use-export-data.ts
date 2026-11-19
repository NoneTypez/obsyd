import { useEffect, useState } from "react";
import type { ExportSet, PreviewSet, SetInfo } from "../../core/bindings";
import type { ExportService } from "../../core/export-service";
import type { ExportScope } from "./export-state";

/** What the dialog needs from the core: the sets with their columns, and a few rows of each for the preview. */
export interface ExportData {
  infos: SetInfo[];
  previews: Partial<Record<ExportSet, PreviewSet>>;
}

export type ExportLoad = ExportData | "loading" | "failed";

/**
 * Loads the sets, then one preview of every set with all its columns (a gated cell comes back `null`) and the
 * selected rows of the table's own set. The dialog picks the columns to show itself, so it asks only once.
 */
export function useExportData(service: ExportService, scope: ExportScope | undefined): ExportLoad {
  const [load, setLoad] = useState<ExportLoad>("loading");
  const scopeSet = scope?.set;
  const scopeIds = scope?.ids.join("\n");
  useEffect(() => {
    let live = true;
    const ids = scopeIds ? scopeIds.split("\n") : [];
    (async () => {
      const infos = await service.sets();
      const sets = infos.map(({ set }) =>
        set === scopeSet && ids.length > 0 ? { set, rows: ids } : { set },
      );
      const previews = await service.preview({ sets });
      return { infos, previews: Object.fromEntries(previews.map((p) => [p.set, p])) };
    })().then(
      (data) => live && setLoad(data),
      () => live && setLoad("failed"),
    );
    return () => {
      live = false;
    };
  }, [service, scopeSet, scopeIds]);
  return load;
}
