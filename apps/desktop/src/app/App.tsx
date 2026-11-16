import { useEffect } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";

export function App() {
  const { t } = useT();
  const dev = useService("dev");

  useEffect(() => {
    if (dev) window.__ready = true;
  }, [dev]);

  return <h1>{t("shell.brand")}</h1>;
}
