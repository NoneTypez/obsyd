import { formatDuration, formatTime, formatUsd } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { DropdownMenu, type MenuEntry } from "../../ui/Menu";
import { Meter } from "../../ui/Meter";
import { Tooltip } from "../../ui/Tooltip";
import styles from "./Kit.module.css";
import { KIT_RUNS, KIT_TOOLTIP_TIME, KIT_WALLET, type KitRun, spentPercent } from "./kit-data";

/** The reference holds the tooltip open in its `tooltip` state; otherwise it follows hover and focus. */
function tooltipOpen(overlay: string | undefined): { open?: boolean } {
  return overlay === "tooltip" ? { open: true } : {};
}

function RunRow(props: { run: KitRun }) {
  const { t, plural, lang } = useT();
  const { run } = props;
  return (
    <div className={cls(styles.run)}>
      <div className={cls(styles.runRow)}>
        <span>{`${run.project} · ${run.plugin}`}</span>
        <span className={cls(styles.runMeta)}>
          {plural("run.actions", run.total, { done: run.done })}
        </span>
      </div>
      <Meter value={spentPercent(run)} label={t("common.progress")} />
      <div className={cls(styles.runRow, styles.runMeta)}>
        <span>
          {t("run.limit", {
            spent: formatUsd(lang, run.spentCents),
            limit: formatUsd(lang, run.limitCents),
          })}
        </span>
        <span>{t("run.timeLeft", { time: formatDuration(t, run.minutesLeft) })}</span>
      </div>
    </div>
  );
}

/** The Runs and limits card: two runs with their meters and a wallet row with its tooltip and menu. */
export function KitLimits(props: { overlay?: string | undefined }) {
  const { t, lang } = useT();
  const rowMenu: MenuEntry[] = [
    { label: t("shell.menu.edit"), icon: "edit" },
    { label: t("shell.menu.move"), icon: "folder" },
    { label: t("shell.menu.copyAddress"), icon: "copy" },
    "separator",
    { label: t("shell.menu.delete"), icon: "trash", danger: true },
  ];
  const time = formatTime(lang, KIT_TOOLTIP_TIME, { timeZone: "UTC" });
  return (
    <>
      {KIT_RUNS.map((run) => (
        <RunRow key={run.project} run={run} />
      ))}
      <div className={cls(styles.walletRow)}>
        <span className={cls(styles.walletName)}>
          {t("kit.rows.wallet")} <b>{KIT_WALLET.name}</b>
        </span>
        <span className={cls(styles.mono)}>{KIT_WALLET.address}</span>
        <Tooltip text={t("shell.tooltip.updated", { time })} {...tooltipOpen(props.overlay)}>
          <Button
            kind="ghost"
            iconOnly
            icon="info"
            aria-label={t("shell.tooltip.updated", { time })}
          />
        </Tooltip>
        <DropdownMenu
          trigger={
            <Button kind="ghost" iconOnly icon="more" aria-label={t("common.button.more")} />
          }
          items={rowMenu}
          defaultOpen={props.overlay === "menu-row"}
        />
      </div>
    </>
  );
}
