import { useEffect, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { NetworkSource, SourceDetail } from "../../../core/settings-service";
import type { SettingsDialog } from "../../../core/stub/stub-settings";
import { useToasts } from "../../../ui/Toasts";
import { useSettingsRead } from "../use-settings-read";

/** What stands open over the networks: a source's dialog, its key, «Add EVM network». */
export type NetworksOpen = Exclude<SettingsDialog, { kind: "proxy" | "security" }> | null;

interface Loaded {
  sources: NetworkSource[];
  details: SourceDetail[];
}

/**
 * The networks tab (ST-02): the sources and their states read together, the dialog that stands open, and «Check»
 * of a row with a toast of its answer.
 */
export function useNetworksTab() {
  const { t } = useT();
  const settings = useService("settings");
  const preset = useService("dev")?.settings?.dialog;
  const { show } = useToasts();
  const read = useSettingsRead<Loaded>(
    settings &&
      (async () => {
        const [sources, details] = await Promise.all([settings.sources(), settings.details()]);
        return { sources, details: details.networks };
      }),
  );
  const [open, setOpen] = useState<NetworksOpen>(
    preset?.kind === "check" || preset?.kind === "proxy" || preset?.kind === "security"
      ? null
      : (preset ?? null),
  );
  const sourceOf = (network: string) =>
    read.state.kind === "ready"
      ? read.state.value.sources.find((s) => s.network === network)
      : undefined;
  const check = async (source: NetworkSource) => {
    try {
      const answer = settings ? await settings.checkOne(source.network) : undefined;
      if (!answer) return;
      const title = t("st.chk.ok.title", { name: source.name });
      show({ kind: "success", title, text: t("st.chk.ok.text", { ms: answer.replyMs }) });
    } catch {
      show({
        kind: "error",
        title: t("st.chk.fail.title", { name: source.name }),
        text: t("st.src.reason.rate"),
      });
    }
  };
  const asked = useRef(false);
  // A reference state shows the toast of a row's check (`overlay=st-check`) once the rows are read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, after the first read.
  useEffect(() => {
    if (asked.current || preset?.kind !== "check" || read.state.kind !== "ready") return;
    asked.current = true;
    const source = sourceOf(preset.network);
    if (source) void check(source);
  }, [read.state.kind]);
  return { read, open, setOpen, sourceOf, check };
}
