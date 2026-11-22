import { useT } from "../../core/i18n/I18nProvider";
import { Pill } from "../../ui/Pill";
import type { ExchangeView } from "./exchanges-view";

/** The status pill of an exchange: connected, not responding, not connected (EX-01, EX-03). */
export function Status(props: { status: ExchangeView["status"] }) {
  const { t } = useT();
  if (props.status === "ok") return <Pill kind="done">{t("ex.status.ok")}</Pill>;
  if (props.status === "down") return <Pill kind="failed">{t("ex.status.down")}</Pill>;
  return <Pill>{t("ex.status.off")}</Pill>;
}
