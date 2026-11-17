import { Outlet, useMatches } from "react-router";
import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";
import { cls } from "../ui/cls";
import { Rail } from "./Rail";
import { ReadySignal } from "./ReadySignal";
import styles from "./Shell.module.css";
import { StatusBar } from "./StatusBar";

/** The catalog key of the page title, set by the route (`handle.titleKey`). */
function useTitleKey(): string | undefined {
  const handle = useMatches().at(-1)?.handle;
  if (typeof handle === "object" && handle !== null && "titleKey" in handle) {
    return typeof handle.titleKey === "string" ? handle.titleKey : undefined;
  }
  return undefined;
}

/** The frame of every screen: the rail, the page header, the page body and the status bar. */
export function Shell() {
  const { t } = useT();
  const dev = useService("dev");
  const titleKey = useTitleKey();

  return (
    <div className={cls(styles.app)}>
      <Rail forcedTip={dev?.overlay === "rail-tip" ? "runs" : undefined} />
      <div className={cls(styles.page)}>
        <header className={cls(styles.head)}>
          <h1 className={cls(styles.title)}>{titleKey ? t(titleKey) : ""}</h1>
        </header>
        <main className={cls(styles.body)}>
          <Outlet />
        </main>
        <StatusBar />
      </div>
      <ReadySignal />
    </div>
  );
}
