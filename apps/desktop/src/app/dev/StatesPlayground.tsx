import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton, Skeletons } from "../../ui/Skeleton";
import { KitCard } from "./KitCard";
import { KitLimits } from "./KitLimits";
import { KitStatus } from "./KitStatus";

// Dev-only cards of task C02: status, meters, and the loading, empty and failed states of a card.
// The headings are developer labels, not interface text of the product.
export function StatesPlayground() {
  const { t } = useT();
  return (
    <>
      <KitCard title="Status">
        <KitStatus />
      </KitCard>
      <KitCard title="Meters">
        <KitLimits />
      </KitCard>
      <KitCard title="States">
        <Skeletons widths={["34%", "18%"]} />
        <Skeleton block />
        <EmptyState icon="check" title={t("dash.todo.empty")} />
        <ErrorState
          title={t("dash.error.title")}
          text={t("dash.error.text")}
          onRetry={() => undefined}
        />
        <EmptyState
          center
          icon="dashboard"
          title={t("dash.layout.empty.title")}
          text={t("dash.layout.empty.text")}
          action={
            <Button kind="primary" icon="refresh">
              {t("common.button.retry")}
            </Button>
          }
        />
      </KitCard>
    </>
  );
}
