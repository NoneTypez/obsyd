import { formatTime } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Banner } from "../../ui/Banner";
import { NetIndicator } from "../../ui/NetIndicator";
import { Pill } from "../../ui/Pill";
import { KitRow } from "./KitCard";
import { KIT_LAST_OK_OFFLINE } from "./kit-data";

/** The Status card of the reference board: the five run states, the three connection states, the banner. */
export function KitStatus() {
  const { t, lang } = useT();
  const time = formatTime(lang, KIT_LAST_OK_OFFLINE, { timeZone: "UTC" });
  return (
    <>
      <KitRow>
        <Pill kind="run">{t("kit.status.running")}</Pill>
        <Pill kind="done">{t("kit.status.done")}</Pill>
        <Pill kind="failed">{t("kit.status.failed")}</Pill>
        <Pill kind="stopped">{t("kit.status.stopped")}</Pill>
        <Pill kind="queued">{t("kit.status.queued")}</Pill>
      </KitRow>
      <KitRow>
        <NetIndicator state="ok" />
        <NetIndicator state="partial" />
        <NetIndicator state="off" />
      </KitRow>
      <Banner>{t("kit.status.banner", { time })}</Banner>
    </>
  );
}
