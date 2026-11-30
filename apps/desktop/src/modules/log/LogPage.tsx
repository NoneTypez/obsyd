import { useState } from "react";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { AuditTab } from "./audit/AuditTab";
import { EventDrawer } from "./event/EventDrawer";
import styles from "./Log.module.css";
import { LogExport } from "./LogExport";
import type { TabState } from "./LogStates";
import { LogTabs } from "./LogTabs";
import { RunsTab } from "./runs/RunsTab";
import { useLogScreen } from "./use-log-screen";

/**
 * The journal (LG-01–LG-04, L01, L02): the lines of every run of a project and the audit of sensitive actions, the
 * details of a line in a right panel and «Export CSV» of the open tab.
 */
export function LogPage() {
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
        onOpen={screen.openEvent}
        openSeq={screen.presetEvent}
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
          <LogExport
            set={screen.tab === "audit" ? "audit" : "run_events"}
            preset={screen.exporting}
          />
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
      {screen.event ? (
        <EventDrawer
          line={screen.event}
          onClose={screen.closeEvent}
          still={screen.presetEvent === screen.event.seq}
        />
      ) : null}
    </>
  );
}
