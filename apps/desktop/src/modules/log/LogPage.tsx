import { useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { AuditTab } from "./audit/AuditTab";
import styles from "./Log.module.css";
import type { TabState } from "./LogStates";
import { LogTabs } from "./LogTabs";
import { RunsTab } from "./runs/RunsTab";
import { useLogScreen } from "./use-log-screen";

/**
 * The journal (LG-01, LG-02, L01): the lines of every run of a project and the audit of sensitive actions. «Export
 * CSV» and the details of an event come with L02 (Q55).
 */
export function LogPage() {
  const { t } = useT();
  const screen = useLogScreen();
  const [state, setState] = useState<TabState>("loading");
  const { filter } = screen;
  const body =
    screen.tab === "runs" ? (
      <RunsTab
        service={screen.service}
        filter={filter}
        query={screen.query}
        onQuery={screen.setQuery}
        onLevel={screen.setLevel}
        onRun={screen.setRun}
        onStep={screen.setStep}
        onToggle={screen.toggleOrder}
        onRead={screen.onRead}
        onState={setState}
      />
    ) : (
      <AuditTab
        service={screen.service}
        query={screen.query}
        onQuery={screen.setQuery}
        onState={setState}
      />
    );
  return (
    <>
      {/* The reference has nothing to export from a journal that is empty or could not be read. */}
      <PageActions>
        {state === "empty" || state === "error" ? null : (
          <Button icon="download">{t("lg.export")}</Button>
        )}
      </PageActions>
      <section className={cls(styles.card)}>
        <LogTabs
          tab={screen.tab}
          onTab={screen.setTab}
          counts={screen.counts}
          flag={state === "ready"}
          onUnread={() => screen.setLevel("error")}
        >
          {body}
        </LogTabs>
      </section>
    </>
  );
}
