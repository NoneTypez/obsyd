import { type CSSProperties, type PointerEvent, useId, useState } from "react";
import {
  formatDate,
  formatDateTime,
  formatDay,
  formatUsd,
  formatUsdRaw,
} from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ChartPoint } from "../../../core/portfolio-service";
import { cls } from "../../../ui/cls";
import { centsSeries } from "./balance-view";
import styles from "./Chart.module.css";
import {
  type ChartGeometry,
  chartGeometry,
  indexAt,
  labelIndices,
  pointTop,
  tipFlips,
} from "./chart-geometry";

/** Points closer than a day apart are named with their time (the 24 h period). */
const DAY_MS = 86_400_000;

const whole = (cents: number) => BigInt(Math.round(cents));

/**
 * «Value change» (DB-01, DB-02): the series of the period as a line over a soft fill, three value ticks, three dates
 * and, under the pointer, the nearest point's date and exact value. `tip` holds the tip on a point (the reference's
 * `chart-tip` state).
 */
export function Chart(props: { points: readonly ChartPoint[]; tip?: number | undefined }) {
  const { t, lang } = useT();
  const [hover, setHover] = useState<number>();
  const values = centsSeries(props.points);
  const { line, area, ticks } = chartGeometry(values);
  const n = values.length;
  const first = props.points[0];
  const second = props.points[1];
  const hourly = !!first && !!second && Date.parse(second.ts) - Date.parse(first.ts) < DAY_MS;
  const label = (p: ChartPoint) => (hourly ? formatDateTime(lang, p.ts) : formatDay(lang, p.ts));
  const usd = (cents: number) => formatUsd(lang, whole(cents));
  const alt = t("dash.chart.alt", {
    from: usd(values[0] ?? 0),
    to: usd(values.at(-1) ?? 0),
    min: usd(Math.min(...values)),
    max: usd(Math.max(...values)),
  });
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setHover(indexAt((event.clientX - box.left) / (box.width || 1), n));
  };
  const shown = hover ?? props.tip;
  return (
    <div
      role="img"
      aria-label={alt}
      className={cls(styles.chart)}
      onPointerMove={move}
      onPointerLeave={() => setHover(undefined)}
    >
      <Drawing line={line} area={area} ticks={ticks} />
      {ticks.map((tick) => (
        <span
          key={tick.top}
          className={cls(styles.y)}
          style={{ "--top": tick.top } as CSSProperties}
        >
          {formatUsd(lang, whole(tick.cents), { notation: "compact", maximumFractionDigits: 0 })}
        </span>
      ))}
      <div className={cls(styles.x)}>
        {labelIndices(n).map((i, place) => {
          const point = props.points[i];
          // biome-ignore lint/suspicious/noArrayIndexKey: three fixed places (two may name one point)
          return <span key={place}>{point ? label(point) : null}</span>;
        })}
      </div>
      {shown === undefined ? null : (
        <Tip points={props.points} values={values} index={shown} hourly={hourly} />
      )}
    </div>
  );
}

/** The line over its soft fill and the three dashed value lines, in a 100 × 100 box stretched to the tile. */
function Drawing(props: ChartGeometry) {
  const fill = useId();
  const { line, area, ticks } = props;
  return (
    <svg
      className={cls(styles.svg)}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop className={cls(styles.top)} offset="0" />
          <stop className={cls(styles.bottom)} offset="1" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => (
        <line
          key={tick.top}
          className={cls(styles.grid)}
          x1="0"
          x2="100"
          y1={tick.top}
          y2={tick.top}
        />
      ))}
      <path d={area} fill={`url(#${fill})`} />
      <path className={cls(styles.line)} d={line} />
    </svg>
  );
}

function Tip(props: {
  points: readonly ChartPoint[];
  values: number[];
  index: number;
  hourly: boolean;
}) {
  const { lang } = useT();
  const point = props.points[props.index];
  if (!point) return null;
  const fraction = props.index / Math.max(props.values.length - 1, 1);
  const place = {
    "--left": `${fraction * 100}%`,
    "--top": pointTop(props.values, props.index),
  } as CSSProperties;
  const date = props.hourly ? formatDateTime(lang, point.ts) : formatDate(lang, point.ts);
  return (
    <>
      <div className={cls(styles.cursor)} style={place} />
      <div
        className={cls(styles.tip)}
        style={place}
        data-flip={tipFlips(fraction) ? "" : undefined}
      >
        <span className={cls(styles.date)}>{date}</span>
        <b>{formatUsdRaw(lang, point.usd.raw, point.usd.decimals)}</b>
      </div>
    </>
  );
}
