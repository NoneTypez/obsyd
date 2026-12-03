import { useState } from "react";
import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { NewProxyDialog } from "../../../ui/proxy/NewProxyDialog";
import { SearchField } from "../../../ui/SearchField";
import settings from "../Settings.module.css";
import { SettingsCard } from "../SettingsCard";
import { Lead, SettingsError, SettingsSkeleton } from "../SettingsParts";
import { DeleteProxyDialog } from "./DeleteProxyDialog";
import styles from "./Proxies.module.css";
import { ProxyTable } from "./ProxyTable";
import { filterProxies, usedBy } from "./proxies-view";
import { type ProxiesOpen, useProxiesTab } from "./use-proxies-tab";

type Tab = ReturnType<typeof useProxiesTab>;

function Dialogs(props: { open: ProxiesOpen; tab: Tab }) {
  const { open, tab } = props;
  const close = () => tab.setOpen(null);
  const done = () => {
    close();
    tab.read.reload();
  };
  if (open === null) return null;
  if (open.kind === "delete") {
    return <DeleteProxyDialog row={open.row} still={open.still} onClose={close} onDone={done} />;
  }
  const edit = open.kind === "edit" ? { id: open.id, fields: open.fields } : undefined;
  const start = open.kind === "new" ? open.start : open.still ? { fields: open.fields } : undefined;
  return (
    <NewProxyDialog profileId={null} edit={edit} start={start} onClose={close} onSaved={done} />
  );
}

function AddButton(props: { tab: Tab }) {
  const { t } = useT();
  return (
    <Button kind="primary" icon="plus" onClick={() => props.tab.setOpen({ kind: "new" })}>
      {t("st.px.add")}
    </Button>
  );
}

function Tools(props: { tab: Tab; query: string; onQuery: (query: string) => void }) {
  const { t, plural, lang } = useT();
  const { state } = props.tab.read;
  if (state.kind !== "ready" || state.value.rows.length === 0) return null;
  const { rows, profiles } = state.value;
  const vars = { used: formatNumber(lang, usedBy(rows)), total: formatNumber(lang, profiles) };
  return (
    <>
      <span className={cls(styles.sum)}>{plural("st.px.summary", rows.length, vars)}</span>
      <div className={cls(styles.search)}>
        <SearchField label={t("st.px.search")} value={props.query} onChange={props.onQuery} />
      </div>
      <AddButton tab={props.tab} />
    </>
  );
}

/** «Proxies» (ST-05, S03): every proxy with its last check and profiles; add, edit, check and delete. */
export function ProxiesTab(props: { title: string }) {
  const { t } = useT();
  const tab = useProxiesTab();
  const [query, setQuery] = useState("");
  const { state } = tab.read;
  const rows = state.kind === "ready" ? state.value.rows : [];
  const actions = {
    onEdit: (row: (typeof rows)[number]) => void tab.edit(row),
    onCheck: (row: (typeof rows)[number]) => void tab.check(row),
    onDelete: (row: (typeof rows)[number]) => tab.setOpen({ kind: "delete", row, still: false }),
  };
  return (
    <SettingsCard title={props.title} tools={<Tools tab={tab} query={query} onQuery={setQuery} />}>
      {state.kind === "loading" ? <SettingsSkeleton rows={9} /> : null}
      {state.kind === "error" ? <SettingsError onRetry={tab.read.reload} /> : null}
      {state.kind === "ready" && rows.length === 0 ? (
        <div className={cls(settings.bare)}>
          <EmptyState
            icon="globe"
            title={t("st.px.empty.title")}
            text={t("st.px.empty.text")}
            action={<AddButton tab={tab} />}
            center
          />
        </div>
      ) : null}
      {rows.length > 0 ? (
        <>
          <Lead text={t("st.px.lead")} />
          <ProxyTable rows={filterProxies(rows, query)} actions={actions} menuOpen={tab.menuOpen} />
        </>
      ) : null}
      <Dialogs open={tab.open} tab={tab} />
    </SettingsCard>
  );
}
