import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import type { PluginRow } from "../../core/plugins-service";
import { useService } from "../../core/services";
import type { InstallKind, InstallStart } from "../../core/stub/stub-plugins";
import { useToasts } from "../../ui/Toasts";
import { filterPlugins, type PluginsTab, type StatusFilter } from "./plugins-view";
import { usePlugins } from "./use-plugins";

export type PluginDialog =
  | { kind: "off"; row: PluginRow }
  | { kind: "delete"; row: PluginRow }
  | { kind: "install"; install: InstallKind; start?: { step: InstallStart; expected: string } };

/** The toasts a reference state shows over the list once it is read (stills: the list does not change). */
function usePresetToasts(rows: PluginRow[] | undefined) {
  const { t } = useT();
  const { show } = useToasts();
  const preset = useService("dev")?.plugins;
  const shown = useRef(false);
  useEffect(() => {
    if (!rows || !preset || shown.current) return;
    const on = rows.find((row) => row.id === preset.enabled);
    if (on)
      show({
        kind: "success",
        title: t("pl.toast.on.title", { name: on.name }),
        text: t("pl.toast.on.text"),
      });
    if (preset.installed) {
      const title = t("pl.toast.installed.title", { name: preset.installed });
      show({ kind: "success", title, text: t("pl.toast.installed.text") });
    }
    shown.current = true;
  }, [rows, preset, show, t]);
}

/** The dialog a reference state opens: a row's «Disable» or deletion once the list is read, or the wizard. */
function usePresetDialog(rows: PluginRow[] | undefined, open: (dialog: PluginDialog) => void) {
  const preset = useService("dev")?.plugins;
  const opened = useRef(false);
  useEffect(() => {
    if (!preset || opened.current) return;
    const { install } = preset;
    if (install) {
      opened.current = true;
      open({
        kind: "install",
        install: install.kind,
        start: { step: install.start, expected: install.expected },
      });
      return;
    }
    const id = preset.off ?? preset.remove;
    const row = rows?.find((known) => known.id === id);
    if (!row) return;
    opened.current = true;
    open({ kind: preset.off ? "off" : "delete", row });
  }, [rows, preset, open]);
}

/** The tab another screen leads to (`state.tab`): «Own exchange» of the exchanges screen opens the adapters (E09b). */
function tabOfEntry(state: unknown): PluginsTab {
  const tab = (state as { tab?: unknown } | null)?.tab;
  return tab === "adapters" ? "adapters" : "plugins";
}

/** The state of the plugins screen: the core's list, the tab, the status filter, the search and the open dialog. */
export function usePluginsScreen() {
  const service = useService("plugins");
  const dev = useService("dev");
  const preset = dev?.plugins;
  const { load, retry, reload } = usePlugins(service);
  const entry = useLocation().state;
  const [tab, setTab] = useState<PluginsTab>(preset?.tab ?? tabOfEntry(entry));
  const [filter, setFilter] = useState<StatusFilter>(preset?.filter ?? "all");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<PluginDialog | undefined>(undefined);
  const all = load.kind === "ready" ? load.rows : undefined;
  const rows = useMemo(
    () => (all ? filterPlugins(all, { tab, filter, query }) : []),
    [all, tab, filter, query],
  );
  usePresetToasts(all);
  usePresetDialog(all, setDialog);
  const chooseTab = (next: PluginsTab) => {
    setTab(next);
    setFilter("all");
  };
  return {
    service,
    dev,
    preset,
    load,
    retry,
    reload,
    all: all ?? [],
    rows,
    tab,
    chooseTab,
    filter,
    setFilter,
    query,
    setQuery,
    dialog,
    open: setDialog,
    close: () => setDialog(undefined),
  };
}
