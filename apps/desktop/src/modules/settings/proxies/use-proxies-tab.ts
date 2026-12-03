import { useEffect, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProxyRow } from "../../../core/proxies-service";
import { useService } from "../../../core/services";
import type { ProxyNewStart } from "../../../core/stub/stub-proxies";
import { formFields, type ProxyFields } from "../../../ui/proxy/proxy-form";
import { useToasts } from "../../../ui/Toasts";
import { useAlive } from "../../../ui/useAlive";
import { useSettingsRead } from "../use-settings-read";

/** What stands open over the proxies: «New proxy», «Edit proxy» or «Delete proxy?». */
export type ProxiesOpen =
  | { kind: "new"; start?: ProxyNewStart | undefined }
  | { kind: "edit"; id: string; fields: ProxyFields; still: boolean }
  | { kind: "delete"; row: ProxyRow; still: boolean }
  | null;

interface Loaded {
  rows: ProxyRow[];
  /** Every profile, for «42 of 52 profiles use a proxy». */
  profiles: number;
}

/**
 * The proxies tab (ST-05, S03): the proxies and the number of profiles read together, the dialog that stands open,
 * «Check» of a row with a toast of its answer, and the reference state the stub core names.
 */
export function useProxiesTab() {
  const { t } = useT();
  const proxies = useService("proxies");
  const profiles = useService("profiles");
  const preset = useService("dev")?.settings?.dialog;
  const proxy = preset?.kind === "proxy" ? preset : undefined;
  const { show } = useToasts();
  const alive = useAlive();
  const read = useSettingsRead<Loaded>(
    proxies &&
      (async () => {
        const total = profiles ? profiles.groups().then((g) => g.total) : Promise.resolve(0);
        const [rows, count] = await Promise.all([proxies.list(), total]);
        return { rows, profiles: count };
      }),
  );
  const [open, setOpen] = useState<ProxiesOpen>(
    proxy?.step === "new" ? { kind: "new", start: proxy.start } : null,
  );
  const check = async (row: ProxyRow) => {
    try {
      const answer = proxies ? await proxies.check(row.id) : undefined;
      if (!answer) return;
      const ok = {
        title: t("st.pxchk.ok.title"),
        text: t("st.pxchk.ok.text", { host: row.host, ms: answer.replyMs ?? 0 }),
      };
      const fail = {
        title: t("st.pxchk.fail.title"),
        text: t("st.pxchk.fail.text", { host: row.host }),
      };
      show(answer.ok ? { kind: "success", ...ok } : { kind: "error", ...fail });
      read.reload();
    } catch {
      show({ kind: "error", title: t("st.error.title"), text: t("st.error.text") });
    }
  };
  const edit = async (row: ProxyRow, still = false) => {
    const form = await proxies?.form(row.id).catch(() => undefined);
    if (form && alive.current)
      setOpen({ kind: "edit", id: row.id, fields: formFields(form), still });
  };
  usePreset(read.state, proxy, { check, edit, setOpen });
  return {
    read,
    open,
    setOpen,
    check,
    edit,
    menuOpen: proxy?.step === "menu" ? proxy.target : null,
  };
}

type Preset = { step: string; target: string } | undefined;
interface PresetActions {
  check: (row: ProxyRow) => Promise<void>;
  edit: (row: ProxyRow, still: boolean) => Promise<void>;
  setOpen: (open: ProxiesOpen) => void;
}

/** A reference state opens its dialog or shows its toast once the rows are read. */
function usePreset(
  state: ReturnType<typeof useSettingsRead<Loaded>>["state"],
  preset: Preset,
  act: PresetActions,
) {
  const done = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, after the first read.
  useEffect(() => {
    if (done.current || !preset || state.kind !== "ready") return;
    done.current = true;
    const row = state.value.rows.find((r) => r.id === preset.target);
    if (!row) return;
    if (preset.step === "check") void act.check(row);
    if (preset.step === "edit") void act.edit(row, true);
    if (preset.step === "delete") act.setOpen({ kind: "delete", row, still: true });
  }, [state.kind]);
}
