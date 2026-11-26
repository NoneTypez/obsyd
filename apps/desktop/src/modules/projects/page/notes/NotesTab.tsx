import { useT } from "../../../../core/i18n/I18nProvider";
import { cls } from "../../../../ui/cls";
import { ErrorState } from "../../../../ui/ErrorState";
import { Icon } from "../../../../ui/Icon";
import { Textarea } from "../../../../ui/Textarea";
import { type NotesStatus, useNotes } from "../../../../ui/useNotes";
import { SkeletonRows } from "../../SkeletonRows";
import styles from "../Project.module.css";
import type { PageLoad } from "../use-project-page";
import own from "./Notes.module.css";

/** The line under the field: what the core holds, or that the last save was refused (as Q88). */
function SavedLine(props: { status: NotesStatus }) {
  const { t } = useT();
  if (props.status === "pending") return null;
  if (props.status === "failed") return <p className={cls(own.saved)}>{t("pj.error.text")}</p>;
  return (
    <p className={cls(own.saved)}>
      <Icon name="check" size="sm" />
      {props.status === "empty" ? t("pj.notes.empty") : t("pj.notes.saved")}
    </p>
  );
}

function Notes(props: { notes: string; save: (notes: string) => Promise<unknown> }) {
  const { t } = useT();
  const notes = useNotes(props.save, props.notes);
  return (
    <div className={cls(own.notes)}>
      <Textarea
        id="project-notes"
        label={t("pj.tab.notes")}
        placeholder={t("pj.notes.placeholder")}
        value={notes.text}
        onChange={(event) => notes.change(event.target.value)}
        onBlur={() => void notes.flush()}
      />
      <SavedLine status={notes.status} />
    </div>
  );
}

/** «Notes» (J03): the field saves itself once the typing stops or the field is left, as on a profile (P03). */
export function NotesTab(props: {
  load: PageLoad;
  save: (notes: string) => Promise<unknown>;
  onRetry: () => void;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") {
    return (
      <div className={cls(styles.body)}>
        <SkeletonRows rows={4} />
      </div>
    );
  }
  if (load.kind === "error") {
    return (
      <div className={cls(styles.body)}>
        <ErrorState
          center
          title={t("pj.error.tab")}
          text={t("pj.error.text")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  return (
    <div className={cls(styles.body)}>
      <Notes notes={load.page.notes} save={props.save} />
    </div>
  );
}
