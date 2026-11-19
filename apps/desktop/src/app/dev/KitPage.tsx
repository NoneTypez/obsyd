import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import styles from "./Kit.module.css";
import { KitButtons } from "./KitButtons";
import { KitCard } from "./KitCard";
import { KitFields } from "./KitFields";
import { KitLimits } from "./KitLimits";
import { KitOverlay } from "./KitOverlays";
import { KitStatus } from "./KitStatus";

/** The reference `kit` board, as far as the finished components go. */
export function KitPage() {
  const { t } = useT();
  const dev = useService("dev");
  return (
    <div className={cls(styles.board)}>
      <PageActions>
        <Button kind="primary" icon="refresh">
          {t("kit.action.refresh")}
        </Button>
      </PageActions>
      <div className={cls(styles.kit)}>
        <KitCard title={t("kit.buttons.title")}>
          <KitButtons />
        </KitCard>
        <KitCard title={t("kit.fields.title")}>
          <KitFields overlay={dev?.overlay} />
        </KitCard>
        <KitCard title={t("kit.status.title")}>
          <KitStatus />
        </KitCard>
        <KitCard title={t("kit.limits.title")}>
          <KitLimits overlay={dev?.overlay} />
        </KitCard>
      </div>
      <KitOverlay overlay={dev?.overlay} />
    </div>
  );
}
