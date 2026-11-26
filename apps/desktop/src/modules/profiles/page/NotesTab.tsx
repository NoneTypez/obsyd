import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { Textarea } from "../../../ui/Textarea";
import { useNotes } from "../../../ui/useNotes";
import styles from "./Profile.module.css";

/** The line under the field: what the core holds, or that the last save was refused (Q88). */
function SavedLine(props: { status: ReturnType<typeof useNotes>["status"] }) {
  const { t } = useT();
  if (props.status === "pending") return null;
  if (props.status === "failed") {
    return <p className={cls(styles.saved)}>{t("pr.error.text")}</p>;
  }
  return (
    <p className={cls(styles.saved)}>
      <Icon name="check" size="sm" />
      {props.status === "empty" ? t("pr.notes.empty") : t("pr.notes.saved")}
    </p>
  );
}

/** «Notes»: the field saves itself once the typing stops or the field is left (the reference has no «Save»). */
export function NotesTab(props: { notes: string; save: (notes: string) => Promise<unknown> }) {
  const { t } = useT();
  const notes = useNotes(props.save, props.notes);
  return (
    <div className={cls(styles.notes)}>
      <Textarea
        id="profile-notes"
        label={t("pr.tab.notes")}
        placeholder={t("pr.notes.placeholder")}
        value={notes.text}
        onChange={(event) => notes.change(event.target.value)}
        onBlur={() => void notes.flush()}
      />
      <SavedLine status={notes.status} />
    </div>
  );
}
