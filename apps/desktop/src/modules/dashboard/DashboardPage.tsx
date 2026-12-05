import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Banner } from "../../ui/Banner";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { PageActions } from "../../ui/PageHead";
import { useNetStatus } from "../../ui/useNetStatus";
import type { BalanceOverlay } from "./balance/BalanceTile";
import styles from "./Dashboard.module.css";
import { DashGrid } from "./DashGrid";
import { type DashboardEdit, useDashboardEdit } from "./edit/use-dashboard-edit";
import { WidgetGallery } from "./edit/WidgetGallery";
import { useDashboardLayout } from "./layout/use-dashboard-layout";
import { Onboarding } from "./Onboarding";
import { type DashboardData, useDashboardData } from "./use-dashboard-data";

const OVERLAYS = new Set(["network-menu", "balance-info", "chart-tip"]);

/** The reference state the dashboard opens in (stub core only): an overlay, the edit mode, its menu or gallery. */
function useReferenceStart() {
  const dev = useService("dev");
  const own = dev?.screen === "dashboard" ? dev : undefined;
  const overlay = own?.overlay;
  return {
    overlay: overlay && OVERLAYS.has(overlay) ? (overlay as BalanceOverlay) : undefined,
    edit: {
      editing: own?.state === "edit" || own?.state === "edit-empty",
      gallery: overlay === "edit-add",
    },
    sizeMenu: overlay === "size-menu" ? (own?.extra.target ?? "balance") : undefined,
  };
}

function HeadActions(props: { edit: DashboardEdit; data: DashboardData }) {
  const { t } = useT();
  const { edit, data } = props;
  if (edit.editing) {
    return (
      <PageActions>
        <Button icon="plus" onClick={edit.openGallery}>
          {t("dash.action.add")}
        </Button>
        <Button kind="ghost" onClick={edit.reset}>
          {t("dash.action.reset")}
        </Button>
        <Button kind="primary" icon="check" onClick={() => void edit.done()}>
          {t("dash.action.done")}
        </Button>
      </PageActions>
    );
  }
  return (
    <PageActions>
      <Button icon="layout" onClick={edit.start}>
        {t("dash.action.customize")}
      </Button>
      <Button kind="primary" icon="refresh" loading={data.busy} onClick={() => void data.refresh()}>
        {t("dash.action.refresh")}
      </Button>
    </PageActions>
  );
}

/** A layout without widgets (prototype `.dash__grid--empty`), over the whole grid (Q117). */
function EmptyLayout(props: { onAdd: () => void }) {
  const { t } = useT();
  const add = (
    <Button kind="primary" icon="plus" onClick={props.onAdd}>
      {t("dash.action.add")}
    </Button>
  );
  return (
    <div className={cls(styles.emptyGrid)}>
      <EmptyState
        center
        icon="layout"
        title={t("dash.layout.empty.title")}
        text={t("dash.layout.empty.text")}
        action={add}
      />
    </div>
  );
}

/**
 * The dashboard (B03–B05, DB-01–DB-06): the tiles on the person's layout, or «Get started» while the vault has no
 * wallet. «Customize» turns on the edit mode (B05): handles on every tile, «Add widget», «Reset layout», «Done».
 */
export function DashboardPage() {
  const { t } = useT();
  const data = useDashboardData();
  const positions = data.tiles.positions;
  // With futures positions the default layout makes room for their tile (prototype `DEFAULT_FUTURES`).
  const futures = positions.kind === "ready" && positions.value.length > 0;
  const layout = useDashboardLayout(useService("dashboard"), futures);
  const start = useReferenceStart();
  const edit = useDashboardEdit(layout, start.edit);
  const offline = useNetStatus()?.connection === "off";
  const overview = data.overview.kind === "ready" ? data.overview.value : undefined;
  const gridEdit = edit.editing
    ? { onChange: layout.set, onSize: edit.resize, onRemove: edit.remove, sizeMenu: start.sizeMenu }
    : undefined;
  return (
    <>
      <HeadActions edit={edit} data={data} />
      <div className={cls(styles.dash)}>
        {layout.saveFailed ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
        {overview?.wallets === 0 ? (
          <Onboarding setup={overview.setup} />
        ) : layout.items?.length === 0 ? (
          <EmptyLayout onAdd={edit.openGallery} />
        ) : layout.items ? (
          <DashGrid
            items={layout.items}
            data={data}
            offline={offline}
            overlay={start.overlay}
            edit={gridEdit}
          />
        ) : null}
      </div>
      <WidgetGallery
        open={edit.gallery}
        missing={edit.missing}
        onAdd={edit.add}
        onOpenChange={(open) => (open ? edit.openGallery() : edit.closeGallery())}
        autoFocus={!start.edit.gallery}
      />
    </>
  );
}
