import { useNavigate } from "react-router";
import { formatDateTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { LogLine } from "../../../core/log-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Drawer } from "../../../ui/Drawer";
import { KeyValue } from "../../../ui/KeyValue";
import { Pill } from "../../../ui/Pill";
import { levelPill } from "../runs/events-view";
import styles from "./Event.module.css";
import { eventView } from "./event-view";

/** The message button of a line's row, where the focus goes back when the details close. */
export const rowButton = (seq: number) =>
  document.querySelector<HTMLElement>(`button[data-event="${seq}"]`);

/**
 * The details of a journal line (LG-03, prototype log.js `drawer`): time, level, run, step, run item and its
 * attempt, the whole message, and «Open run» for a line of a run. A reference state shows it still.
 */
export function EventDrawer(props: { line: LogLine; onClose: () => void; still?: boolean }) {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const { line } = props;
  const view = eventView(line, t, lang);
  const none = t("lg.none");
  const rows = [
    { key: t("lg.ev.time"), value: formatDateTime(lang, line.at) },
    {
      key: t("lg.ev.level"),
      value: <Pill {...levelPill(line.level)}>{t(`rn.lvl.${line.level}`)}</Pill>,
    },
    { key: t("lg.ev.run"), value: <span className={cls(styles.value)}>{view.run}</span> },
    {
      key: t("lg.ev.step"),
      value: view.step ? <span className={cls(styles.step)}>{view.step}</span> : none,
    },
    { key: t("lg.ev.item"), value: <span className={cls(styles.value)}>{view.item}</span> },
    { key: t("lg.ev.attempt"), value: view.attempt },
  ];
  return (
    <Drawer
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      returnFocus={() => rowButton(line.seq)}
      autoFocus={!props.still}
      size="lg"
      title={t("lg.ev.title")}
    >
      <div className={cls(styles.fields)}>
        <KeyValue rows={rows} />
      </div>
      <div className={cls(styles.box)}>
        <h2 className={cls(styles.heading)}>{t("lg.ev.message")}</h2>
        <p className={cls(styles.message)}>{view.message}</p>
      </div>
      {view.note ? <p className={cls(styles.note)}>{view.note}</p> : null}
      {view.runId ? (
        <div className={cls(styles.actions)}>
          <Button icon="runs" onClick={() => navigate(`/runs/${view.runId}`)}>
            {t("lg.ev.open")}
          </Button>
        </div>
      ) : null}
    </Drawer>
  );
}
