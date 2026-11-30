import { useEffect, useState } from "react";
import type { ExportPeriod, ExportSet, PreviewSet, SetInfo } from "../../core/bindings";
import type { ExportService } from "../../core/export-service";
import type { ExportScope } from "./export-state";

/** What the dialog needs from the core: the sets with their columns, and a few rows of each for the preview. */
export interface ExportData {
  infos: SetInfo[];
  previews: Partial<Record<ExportSet, PreviewSet>>;
}

export type ExportLoad = ExportData | "loading" | "failed";

type Periods = Partial<Record<ExportSet, ExportPeriod | null>>;

/**
 * Loads the sets, then one preview of every set with all its columns (a gated cell comes back `null`) and the
 * selected rows of the table's own set. The dialog picks the columns to show itself, so it asks again only when
 * the period of a set with a time changes (L02); the data read before stays until the new answer.
 */
export function useExportData(
  service: ExportService,
  scope: ExportScope | undefined,
  periods: Periods = {},
): ExportLoad {
  const [load, setLoad] = useState<ExportLoad>("loading");
  const scopeSet = scope?.set;
  const scopeIds = scope?.ids.join("\n");
  const periodKey = JSON.stringify(periods);
  useEffect(() => {
    let live = true;
    const ids = scopeIds ? scopeIds.split("\n") : [];
    const chosen: Periods = JSON.parse(periodKey);
    (async () => {
      const infos = await service.sets();
      const sets = infos.map(({ set }) => {
        const period = chosen[set];
        return {
          set,
          ...(set === scopeSet && ids.length > 0 ? { rows: ids } : {}),
          ...(period ? { period } : {}),
        };
      });
      const previews = await service.preview({ sets });
      return { infos, previews: Object.fromEntries(previews.map((p) => [p.set, p])) };
    })().then(
      (data) => live && setLoad(data),
      () => live && setLoad("failed"),
    );
    return () => {
      live = false;
    };
  }, [service, scopeSet, scopeIds, periodKey]);
  return load;
}
