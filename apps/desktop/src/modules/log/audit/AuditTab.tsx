import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { AuditRow, LogService } from "../../../core/log-service";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { SearchField } from "../../../ui/SearchField";
import styles from "../Log.module.css";
import { Empty, Failed, Loading, More, type TabState } from "../LogStates";
import { useTabState } from "../runs/RunsTab";
import { AuditTable } from "./AuditTable";
import { actionText, objectText, whyText } from "./audit-view";
import { useAudit } from "./use-audit";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

function findRows(rows: AuditRow[], query: string, t: Translate, lang: "en" | "ru"): AuditRow[] {
  const wanted = query.trim().toLocaleLowerCase(lang);
  if (!wanted) return rows;
  return rows.filter((row) =>
    [actionText(row.action, t), objectText(row.object, t, lang), whyText(row.why, t) ?? ""].some(
      (text) => text.toLocaleLowerCase(lang).includes(wanted),
    ),
  );
}

/**
 * «Audit»: the sensitive actions, newest first (LG-02): a secret shown, an export, a run allowed, an exchange
 * connected, the password changed. The note says that no record holds a key, a password or a secret.
 */
export function AuditTab(props: {
  service: LogService | undefined;
  query: string;
  onQuery: (query: string) => void;
  onState: (state: TabState) => void;
}) {
  const { t, lang } = useT();
  const { load, retry, loadMore } = useAudit(props.service);
  const state: TabState =
    load.kind === "ready" ? (load.total === 0 ? "empty" : "ready") : load.kind;
  useTabState(state, props.onState);
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    return <Failed title={t("lg.aud.error.title")} text={t("lg.aud.error.text")} onRetry={retry} />;
  }
  if (state === "empty") {
    return <Empty icon="shield" title={t("lg.aud.empty.title")} text={t("lg.aud.empty.text")} />;
  }
  const rows = findRows(load.rows, props.query, t, lang);
  const shown = load.more
    ? t("lg.aud.shown", {
        shown: formatNumber(lang, load.rows.length),
        total: formatNumber(lang, load.total),
      })
    : null;
  return (
    <>
      <div className={cls(styles.tools)}>
        <SearchField label={t("lg.search")} value={props.query} onChange={props.onQuery} />
        <p className={cls(styles.note)}>
          <Icon name="lock" size="sm" />
          {t("lg.aud.note")}
        </p>
      </div>
      {rows.length === 0 ? (
        <Empty icon="log" text={t("lg.filter.empty")} />
      ) : (
        <AuditTable
          rows={rows}
          after={shown ? <More text={shown} onMore={loadMore} /> : undefined}
        />
      )}
    </>
  );
}
