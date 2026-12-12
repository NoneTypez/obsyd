import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { stateKey } from "../../ui/updates/update-text";
import { type Updates, useUpdates } from "../../ui/updates/useUpdates";
import { SettingRow } from "./SettingRow";
import styles from "./Settings.module.css";
import { useVersion } from "./use-version";

/** «Version» of the general settings (U01): the running version, whether a newer one exists, and its button. */
export function UpdateRow() {
  const { t } = useT();
  const version = useVersion();
  const updates = useUpdates();
  const shown = version ?? updates.status?.current ?? t("lg.none");
  return (
    <SettingRow label={t("st.gen.ver")} hint={t("st.gen.ver.hint")}>
      <div className={cls(styles.update)}>
        <span className={cls(styles.mono)}>{shown}</span>
        {updates.status && <UpdateState updates={updates} />}
      </div>
    </SettingRow>
  );
}

function UpdateState({ updates }: { updates: Updates }) {
  const { t } = useT();
  const status = updates.status;
  if (!status) return null;
  if (status.installing) {
    const line =
      updates.percent === null
        ? t("upd.preparing")
        : t("upd.progress", { percent: String(updates.percent) });
    return <span className={cls(styles.muted)}>{line}</span>;
  }
  return (
    <>
      <span className={cls(styles.muted)}>
        {status.available
          ? t("upd.available", { version: status.available.version })
          : t(stateKey(status))}
      </span>
      {updates.refusal && (
        <span role="alert" className={cls(styles.refusal)}>
          {t(updates.refusal)}
        </span>
      )}
      {status.available ? (
        <Button kind="primary" icon="refresh" onClick={updates.install}>
          {t("upd.install")}
        </Button>
      ) : (
        <Button icon="refresh" loading={updates.checking} onClick={updates.check}>
          {t("st.gen.ver.check")}
        </Button>
      )}
    </>
  );
}
