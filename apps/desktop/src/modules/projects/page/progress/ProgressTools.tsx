import { formatNumber } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProgressMatrix } from "../../../../core/projects-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Segmented } from "../../../../ui/Segmented";
import own from "./Progress.module.css";
import { finishedCount, type ProgressFilter } from "./progress-view";

/**
 * The end of the tab row on «Progress» (prototype `.pf__tabs .row-actions`): «All profiles / Not finished», how many
 * profiles finished every task, and «Mark done manually».
 */
export function ProgressTools(props: {
  matrix: ProgressMatrix;
  filter: ProgressFilter;
  onFilter: (filter: ProgressFilter) => void;
  onMark: () => void;
}) {
  const { t, lang } = useT();
  const done = formatNumber(lang, finishedCount(props.matrix));
  const total = formatNumber(lang, props.matrix.rows.length);
  return (
    <span className={cls(own.tools)}>
      <Segmented
        label={t("pj.prog.filter")}
        value={props.filter}
        options={[
          { value: "all", label: t("pj.prog.all") },
          { value: "incomplete", label: t("pj.prog.incomplete") },
        ]}
        onChange={props.onFilter}
      />
      <span className={cls(own.summary)}>{t("pj.prog.summary", { done, total })}</span>
      <Button icon="check" onClick={props.onMark}>
        {t("pj.prog.mark")}
      </Button>
    </span>
  );
}
