import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { useNetStatus } from "../../ui/useNetStatus";
import type { BalanceOverlay } from "./balance/BalanceTile";
import styles from "./Dashboard.module.css";
import { DashGrid } from "./DashGrid";
import { useDashboardLayout } from "./layout/use-dashboard-layout";
import { Onboarding } from "./Onboarding";
import { useDashboardData } from "./use-dashboard-data";

const OVERLAYS = new Set(["network-menu", "balance-info", "chart-tip"]);

/** The overlay of the reference the dashboard opens with (stub core only). */
function useOverlay(): BalanceOverlay {
  const dev = useService("dev");
  const overlay = dev?.screen === "dashboard" ? dev.overlay : undefined;
  return overlay && OVERLAYS.has(overlay) ? (overlay as BalanceOverlay) : undefined;
}

/**
 * The dashboard (B03–B04, DB-01–DB-04, DB-06): the tiles on the person's layout, or «Get started» while the vault has no
 * wallet. «Customize» is the edit mode of B05 (no action yet, Q55); «Refresh balances» refreshes and reads again.
 */
export function DashboardPage() {
  const { t } = useT();
  const data = useDashboardData();
  const positions = data.tiles.positions;
  // With futures positions the default layout makes room for their tile (prototype `DEFAULT_FUTURES`).
  const futures = positions.kind === "ready" && positions.value.length > 0;
  const layout = useDashboardLayout(useService("dashboard"), futures);
  const offline = useNetStatus()?.connection === "off";
  const overlay = useOverlay();
  const overview = data.overview.kind === "ready" ? data.overview.value : undefined;
  return (
    <>
      <PageActions>
        <Button icon="layout">{t("dash.action.customize")}</Button>
        <Button
          kind="primary"
          icon="refresh"
          loading={data.busy}
          onClick={() => void data.refresh()}
        >
          {t("dash.action.refresh")}
        </Button>
      </PageActions>
      <div className={cls(styles.dash)}>
        {overview?.wallets === 0 ? (
          <Onboarding setup={overview.setup} />
        ) : layout.items ? (
          <DashGrid items={layout.items} data={data} offline={offline} overlay={overlay} />
        ) : null}
      </div>
    </>
  );
}
