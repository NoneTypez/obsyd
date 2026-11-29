import { useEffect } from "react";
import { useLanguage } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";

/**
 * Tells the core the window's language, at the start and on every change, so the system notifications of the
 * ends of runs are written in it (RN05, ADR 0090). It draws nothing; the access screens have it too, as a run
 * ends while the vault is locked.
 */
export function NoticeLanguage() {
  const { lang } = useLanguage();
  const runs = useService("runs");
  useEffect(() => {
    void runs?.setNoticeLanguage?.(lang).catch(() => undefined);
  }, [runs, lang]);
  return null;
}
