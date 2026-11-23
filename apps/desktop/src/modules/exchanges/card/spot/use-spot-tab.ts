import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SpotRow, SpotService } from "../../../../core/spot-service";
import type { CardPreset } from "../../../../core/stub/stub-exchange-card";
import { createSelectionStore } from "../../../../ui/table/selection";
import { findSpot } from "./spot-view";

export type SpotLoad = { kind: "loading" } | { kind: "error" } | { kind: "ready"; rows: SpotRow[] };

/** What stands open over the tab: the order dialog (on an asset) or the sale of some assets. */
export type SpotOpen = { kind: "order"; asset?: string } | { kind: "sell"; assets: string[] };

function useSpotRows(service: SpotService | undefined, exchange: string) {
  const [load, setLoad] = useState<SpotLoad>({ kind: "loading" });
  const read = useCallback(async () => {
    if (!service) return;
    try {
      setLoad({ kind: "ready", rows: await service.assets(exchange) });
    } catch {
      setLoad({ kind: "error" });
    }
  }, [service, exchange]);
  useEffect(() => void read(), [read]);
  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };
  return { load, retry, reload: read };
}

/** The open overlay of a reference state. */
function presetOpen(preset: CardPreset | undefined): SpotOpen | null {
  if (preset?.order) return { kind: "order" };
  if (preset?.sale) return { kind: "sell", assets: preset.chosen ?? [] };
  return null;
}

/**
 * The state of the spot tab (EX-10, EX-11): the assets, the search, the selection and the open dialog. A reference
 * state selects its assets and opens its dialog once the rows are there.
 */
export function useSpotTab(props: {
  service: SpotService | undefined;
  exchange: string;
  preset: CardPreset | undefined;
}) {
  const { preset } = props;
  const { load, retry, reload } = useSpotRows(props.service, props.exchange);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<SpotOpen | null>(null);
  const selection = useMemo(() => createSelectionStore(), []);
  const all = load.kind === "ready" ? load.rows : null;
  const rows = useMemo(() => (all ? findSpot(all, query) : []), [all, query]);
  const started = useRef(false);
  useEffect(() => {
    if (!all || started.current) return;
    started.current = true;
    if (preset?.chosen && preset.chosen.length > 0) selection.getState().setAll(preset.chosen);
    setOpen(presetOpen(preset));
  }, [all, preset, selection]);
  const sold = () => {
    selection.getState().clear();
    void reload();
  };
  return { load, rows, all, retry, query, setQuery, open, setOpen, selection, sold };
}
