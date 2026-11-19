import type { ReactNode } from "react";
import type { ExportSet, SetInfo } from "../../core/bindings";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Checkbox } from "../Checkbox";
import { cls } from "../cls";
import styles from "./Export.module.css";
import type { ExportForm } from "./export-state";
import type { ExportSummary } from "./export-summary";

export interface SetListProps {
  infos: SetInfo[];
  form: ExportForm;
  summary: ExportSummary;
  onSet: (set: ExportSet, on: boolean) => void;
  onAllSets: (on: boolean) => void;
  onFocus: (set: ExportSet) => void;
  onAllSecrets: (on: boolean) => void;
  /** The password and the word, under the list while a secret column is chosen. */
  gate: ReactNode;
}

function SetItem(props: SetListProps & { info: SetInfo }) {
  const { t, lang } = useT();
  const { set } = props.info;
  const title = t(`ex2.ds.${set}`);
  return (
    <li className={cls(styles.item)}>
      <Checkbox
        id={`xs-${set}`}
        aria-label={title}
        checked={props.form.chosen.includes(set)}
        onChange={(on) => props.onSet(set, on)}
      />
      <button
        type="button"
        className={cls(styles.name)}
        aria-pressed={props.form.focus === set}
        onClick={() => props.onFocus(set)}
      >
        <span className={cls(styles.ellipsis)}>{title}</span>
        <span className={cls(styles.count)}>
          {formatNumber(lang, props.summary.rowsOf[set] ?? props.info.rows)}
        </span>
      </button>
    </li>
  );
}

/** The left side of the dialog: every data set with a tick and its row count, the switches and the gate. */
export function ExportSetList(props: SetListProps) {
  const { t } = useT();
  return (
    <div className={cls(styles.list)}>
      <div className={cls(styles.listEdge)}>
        <Checkbox
          id="xp-all"
          label={t("ex2.sets.all")}
          checked={props.summary.allSets}
          onChange={props.onAllSets}
        />
      </div>
      <ul className={cls(styles.sets)} aria-label={t("ex2.sets")}>
        {props.infos.map((info) => (
          <SetItem key={info.set} {...props} info={info} />
        ))}
      </ul>
      <div className={cls(styles.listEdge)}>
        <Checkbox
          id="xp-sec"
          label={t("ex2.secret.all")}
          checked={props.summary.allSecrets}
          disabled={!props.summary.secretsAvailable}
          onChange={props.onAllSecrets}
        />
      </div>
      {props.gate}
    </div>
  );
}
