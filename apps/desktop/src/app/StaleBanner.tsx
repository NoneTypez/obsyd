import { useLocation } from "react-router";
import { formatTime } from "../core/format";
import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";
import { useNetStatus } from "../ui/useNetStatus";

/**
 * The offline banner over the page (SH-05): when no source answers, the time of the last data and «Retry».
 * Without any answer in this run there are no data to date, and no banner. The settings tell the state of every
 * source themselves (ST-03, S02), so the banner stays off there, as in the reference.
 */
export function StaleBanner() {
  const { t, lang } = useT();
  const net = useService("net");
  const status = useNetStatus();
  const settings = useLocation().pathname.startsWith("/settings");
  if (settings || status?.connection !== "off" || !status.lastOk) return null;
  const time = formatTime(lang, status.lastOk);
  return (
    <Banner
      action={
        <Button icon="refresh" onClick={() => void net?.check()}>
          {t("common.button.retry")}
        </Button>
      }
    >
      {t("shell.stale.banner", { time })}
    </Banner>
  );
}
