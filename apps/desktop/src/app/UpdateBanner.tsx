import { useState } from "react";
import { useLocation } from "react-router";
import { useT } from "../core/i18n/I18nProvider";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";
import { useUpdates } from "../ui/updates/useUpdates";

/**
 * A newer version over the page (U01): «Update» installs it and restarts OBSYD, «Later» hides the banner until the
 * next start. The general settings show the same with the version, so the banner stays off there.
 */
export function UpdateBanner() {
  const { t } = useT();
  const updates = useUpdates();
  const [later, setLater] = useState(false);
  const settings = useLocation().pathname.startsWith("/settings");
  const available = updates.status?.available;
  if (settings || later || !available) return null;
  const busy = updates.status?.installing === true;
  const progress =
    updates.percent === null
      ? t("upd.preparing")
      : t("upd.progress", { percent: String(updates.percent) });
  return (
    <Banner
      tone={updates.refusal ? "bad" : "caution"}
      title={t("upd.available", { version: available.version })}
      action={
        <>
          <Button kind="primary" icon="refresh" loading={busy} onClick={updates.install}>
            {t("upd.install")}
          </Button>
          <Button kind="ghost" disabled={busy} onClick={() => setLater(true)}>
            {t("upd.later")}
          </Button>
        </>
      }
    >
      {busy ? progress : updates.refusal ? t(updates.refusal) : t("upd.restart")}
    </Banner>
  );
}
