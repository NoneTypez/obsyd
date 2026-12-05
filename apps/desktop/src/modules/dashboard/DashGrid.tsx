import { type CSSProperties, type ReactNode, useRef } from "react";
import type { LayoutItem } from "../../core/dashboard-service";
import { formatTime } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { Pill } from "../../ui/Pill";
import { type BalanceOverlay, BalanceTile } from "./balance/BalanceTile";
import styles from "./Dashboard.module.css";
import type { WidgetEdit } from "./edit/EditTools";
import { EditContext } from "./edit/edit-context";
import { rows } from "./layout/layout-engine";
import { useGridInteraction } from "./layout/use-grid-interaction";
import { MIN_ROWS, specOf } from "./layout/widget-specs";
import { Tile } from "./tiles";
import { TopWallets } from "./top/TopWallets";
import type { DashboardData } from "./use-dashboard-data";
import { Widget } from "./Widget";
import { WidgetLink } from "./WidgetLink";

/** What the edit mode asks of the grid (B05): it is on, how a widget changes, and the size menu open on show. */
export interface GridEdit {
  onChange: (items: LayoutItem[]) => void;
  onSize: (id: string, w: number, h: number) => void;
  onRemove: (id: string) => void;
  sizeMenu?: string | undefined;
}

interface GridProps {
  items: readonly LayoutItem[];
  data: DashboardData;
  offline: boolean;
  overlay?: BalanceOverlay;
  /** Set while the dashboard is edited. */
  edit?: GridEdit | undefined;
}

/** «Saved at …» beside the title of a tile while the sources are silent. */
function useStaleMark(props: GridProps) {
  const { t, lang } = useT();
  const latest = props.data.chart.kind === "ready" ? props.data.chart.value.latest : null;
  if (!props.offline || !latest) return undefined;
  return <Pill icon="clock">{t("dash.balance.stale", { time: formatTime(lang, latest.ts) })}</Pill>;
}

function GridTile(props: GridProps & { item: LayoutItem; stale: ReactNode }) {
  const { t } = useT();
  const { item, data } = props;
  const title = t(`dash.w.${item.id}`);
  if (item.id === "balance") {
    return (
      <Widget item={item} title={title}>
        <BalanceTile data={data} offline={props.offline} overlay={props.overlay} />
      </Widget>
    );
  }
  if (item.id !== "top") return <Tile item={item} data={data} stale={props.stale} />;
  const link =
    data.overview.kind === "ready" ? (
      <WidgetLink label={t("dash.link.wallets")} to="/wallets" />
    ) : null;
  return (
    <Widget item={item} title={title} meta={props.stale} watch={data.overview} foot={link}>
      <TopWallets overview={data.overview} onRetry={data.retryOverview} />
    </Widget>
  );
}

/**
 * The tiles on the 12-column grid of B02 (DB-01): the balance and the top wallets (B03), the quotes, the current
 * work, the project progress, the recent log and the statistics (B04); the futures tile only with positions. In the
 * edit mode (B05, DB-05) every widget gets its handles, a ghost cell follows a drag and a live region tells what a
 * keyboard step did.
 */
export function DashGrid(props: GridProps) {
  const { t } = useT();
  const stale = useStaleMark(props);
  const grid = useRef<HTMLDivElement>(null);
  const edit = props.edit;
  const ui = useGridInteraction({
    items: [...props.items],
    onChange: (next) => edit?.onChange(next),
    grid,
    t,
  });
  const positions = props.data.tiles.positions;
  const withData = positions.kind === "ready" && positions.value.length > 0;
  const shown = ui.items.filter((item) => withData || !specOf(item.id).onlyWithData);
  const style = { "--rows": Math.max(MIN_ROWS, rows(shown)) } as CSSProperties;
  const handles = (id: string): WidgetEdit => ({
    grip: ui.gripProps(id),
    resize: ui.resizeProps(id),
    onSize: (w, h) => edit?.onSize(id, w, h),
    onRemove: () => edit?.onRemove(id),
    sizeMenuOpen: edit?.sizeMenu === id,
    dragging: ui.dragging === id,
  });
  const ghost = edit && ui.ghost ? ui.ghost : null;
  return (
    <EditContext.Provider value={edit ? handles : null}>
      <div ref={grid} className={cls(styles.grid)} style={style} data-edit={edit ? "" : undefined}>
        {shown.map((item) => (
          <GridTile key={item.id} {...props} item={item} stale={stale} />
        ))}
        {ghost ? <GhostCell item={ghost} /> : null}
      </div>
      {edit ? (
        <p className={cls(styles.live)} aria-live="polite">
          {ui.live}
        </p>
      ) : null}
    </EditContext.Provider>
  );
}

function GhostCell(props: { item: LayoutItem }) {
  const { x, y, w, h } = props.item;
  const place = { "--x": x, "--y": y, "--w": w, "--h": h } as CSSProperties;
  return <div className={cls(styles.ghost)} style={place} aria-hidden="true" />;
}
