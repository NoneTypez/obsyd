import { formatPercent, formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { FuturesPosition } from "../../../core/positions-service";
import { exchangeLogo } from "../../../ui/brand/exchanges";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { Meter } from "../../../ui/Meter";
import { Pill } from "../../../ui/Pill";
import styles from "./Positions.module.css";
import { plainNumber, signedUsd } from "./positions-view";

function Position(props: { position: FuturesPosition }) {
  const { t, lang } = useT();
  const p = props.position;
  const pnl = signedUsd(lang, p.pnl);
  const logo = exchangeLogo(p.exchange);
  const grid: [string, string][] = [
    ["size", formatUsdRaw(lang, p.size.raw, p.size.decimals)],
    ["entry", plainNumber(lang, p.entry)],
    ["mark", plainNumber(lang, p.mark)],
    ["liq", plainNumber(lang, p.liquidation)],
  ];
  const dist = p.distanceBp / 10_000;
  return (
    <div className={cls(styles.pos)}>
      <div className={cls(styles.head)}>
        <span className={cls(styles.pair)}>{p.pair}</span>
        <Pill kind={p.side === "long" ? "done" : "failed"} icon={null}>
          {t(`dash.pos.${p.side}`, { lev: p.leverage })}
        </Pill>
        <span className={cls(styles.exchange)}>
          {logo ? <Logo name={logo} /> : null}
          <span>{p.exchangeName}</span>
        </span>
        <span className={cls(styles.pnl)} data-negative={pnl.negative ? "" : undefined}>
          {pnl.text}
        </span>
      </div>
      <dl className={cls(styles.grid)}>
        {grid.map(([key, value]) => (
          <div key={key}>
            <dt>{t(`dash.pos.col.${key}`)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className={cls(styles.dist)}>
        <span>{t("dash.pos.dist")}</span>
        <Meter value={Math.round(dist * 100)} label={t("common.progress")} stop={false} />
        <span>{formatPercent(lang, dist)}</span>
      </div>
      {p.atRisk ? (
        <p className={cls(styles.risk)}>
          <Icon name="alert" size="sm" />
          {t("dash.pos.risk")}
        </p>
      ) : null}
    </div>
  );
}

/** «Futures positions» (DB-06): shown only with positions; the core of v1 has none (ADR 0106). */
export function Positions(props: { positions: FuturesPosition[] }) {
  return props.positions.map((position) => <Position key={position.id} position={position} />);
}
