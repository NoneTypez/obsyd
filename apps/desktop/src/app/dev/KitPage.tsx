import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import styles from "./Kit.module.css";
import { KitButtons } from "./KitButtons";
import { KitCard } from "./KitCard";
import { KitFields } from "./KitFields";

/** The reference `kit` board, as far as the finished components go: the Buttons and Fields cards. */
export function KitPage() {
  const { t } = useT();
  return (
    <div className={cls(styles.kit)}>
      <KitCard title={t("kit.buttons.title")}>
        <KitButtons />
      </KitCard>
      <KitCard title={t("kit.fields.title")}>
        <KitFields />
      </KitCard>
    </div>
  );
}
