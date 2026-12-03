import { type ReactNode, useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { SelectMenu } from "../../../ui/SelectMenu";
import { SettingRow } from "../SettingRow";
import settings from "../Settings.module.css";
import { SettingsCard } from "../SettingsCard";
import { KeyDialog } from "./KeyDialog";
import { PasswordDialog } from "./PasswordDialog";
import styles from "./Security.module.css";
import { AUTO_LOCK_OPTIONS, useSecurityTab } from "./use-security-tab";

type Tab = ReturnType<typeof useSecurityTab>;

/** One titled group of rows (prototype `.st__sec`). */
function Group(props: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={cls(settings.sec)} aria-labelledby={id}>
      <h3 id={id} className={cls(settings.secTitle)}>
        {props.title}
      </h3>
      <div className={cls(settings.rows)}>{props.children}</div>
    </section>
  );
}

function LockRow(props: { tab: Tab }) {
  const { t } = useT();
  const minutes = props.tab.minutes;
  const label = (m: number) => (m % 60 ? t("st.lock.m", { n: m }) : t("st.lock.h", { n: m / 60 }));
  return (
    <SettingRow label={t("st.sec.lock.label")} hint={t("st.sec.lock.hint")}>
      <div className={cls(styles.select)}>
        <SelectMenu
          id="st-lock"
          label={t("st.sec.lock.label")}
          labelHidden
          value={minutes === null ? "" : String(minutes)}
          options={AUTO_LOCK_OPTIONS.map((m) => ({ value: String(m), label: label(m) }))}
          onChange={(value) => props.tab.choose(Number(value))}
          disabled={minutes === null}
        />
      </div>
    </SettingRow>
  );
}

function Dialogs(props: { tab: Tab }) {
  const { open, vault, setOpen, fromPreset } = props.tab;
  if (open === null || vault === undefined) return null;
  const close = () => setOpen(null);
  if (open.kind === "password") {
    return (
      <PasswordDialog
        vault={vault}
        typed={open.typed}
        wrong={open.wrong}
        autoFocus={!fromPreset}
        onClose={close}
      />
    );
  }
  return (
    <KeyDialog
      vault={vault}
      typed={open.typed.current}
      wrong={open.wrong}
      issued={open.key}
      autoFocus={!fromPreset}
      onClose={close}
    />
  );
}

/**
 * «Security» (ST-06): the idle time before the vault locks itself, the master password, the recovery key, and the
 * backup row, whose buttons come with S05 (Q55).
 */
export function SecurityTab(props: { title: string }) {
  const { t } = useT();
  const tab = useSecurityTab();
  return (
    <SettingsCard title={props.title}>
      <Group title={t("st.sec.lock.title")}>
        <LockRow tab={tab} />
      </Group>
      <Group title={t("st.sec.access.title")}>
        <SettingRow label={t("st.sec.pw.label")} hint={t("st.sec.pw.hint")}>
          <Button icon="lock" onClick={() => tab.start("password")}>
            {t("st.sec.pw.action")}
          </Button>
        </SettingRow>
        <SettingRow label={t("st.sec.key.label")} hint={t("st.sec.key.hint")}>
          <Button icon="key" onClick={() => tab.start("key")}>
            {t("st.sec.key.action")}
          </Button>
        </SettingRow>
      </Group>
      <Group title={t("st.sec.bk.title")}>
        <SettingRow label={t("st.sec.bk.label")} hint={t("st.sec.bk.hint")}>
          <span className={cls(styles.actions)}>
            <Button icon="download">{t("st.sec.bk.export")}</Button>
            <Button icon="file">{t("st.sec.bk.restore")}</Button>
          </span>
        </SettingRow>
      </Group>
      <Dialogs tab={tab} />
    </SettingsCard>
  );
}
