import type { BackupFileInfo } from "../core/bindings";
import { formatNumber } from "../core/format";
import { useT } from "../core/i18n/I18nProvider";
import { cls } from "./cls";
import styles from "./FileRow.module.css";
import { Icon } from "./Icon";

/**
 * The chosen backup file: its name and its size. The path stays in the core. The first run shows the name as the
 * core gives it; the settings add the extension and draw the small icon, as the reference does (`ext`, `small`).
 */
export function FileRow(props: { file: BackupFileInfo; ext?: string; small?: boolean }) {
  const { t, lang } = useT();
  return (
    <div className={cls(styles.filerow)}>
      <Icon name="file" size={props.small ? "sm" : "md"} />
      <span className={cls(styles.filename)}>{props.file.name + (props.ext ?? "")}</span>
      <span className={cls(styles.size)}>
        {t("access.restore.size", { size: formatNumber(lang, props.file.sizeKb) })}
      </span>
    </div>
  );
}
