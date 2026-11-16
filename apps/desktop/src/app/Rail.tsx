import * as Tooltip from "@radix-ui/react-tooltip";
import { useState } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";
import { BrandSymbol } from "../ui/brand/BrandSymbol";
import { cls } from "../ui/cls";
import { readTokenMs, readTokenPx } from "../ui/tokens";
import styles from "./Rail.module.css";
import { RailItem } from "./RailItem";
import { SECTION_IDS, type SectionId } from "./sections";

/** The 64 px rail: the brand symbol and the nine sections, the settings at the bottom. */
export function Rail(props: { forcedTip?: SectionId | undefined }) {
  const { t } = useT();
  const shell = useService("shell");
  // Tooltip timing and distance come from the design tokens (--dur-delay, --space-3).
  const [tooltip] = useState(() => ({
    delay: readTokenMs("--dur-delay"),
    offset: readTokenPx("--space-3"),
  }));
  const counts: Partial<Record<SectionId, number>> = {
    runs: shell?.runsActive ?? 0,
    log: shell?.logErrors ?? 0,
  };

  return (
    <Tooltip.Provider delayDuration={tooltip.delay} skipDelayDuration={0}>
      <nav className={cls(styles.rail)} aria-label={t("shell.nav.label")}>
        <div className={cls(styles.brand)}>
          <BrandSymbol label={t("shell.brand")} className={cls(styles.symbol)} />
        </div>
        {SECTION_IDS.map((id) => (
          <RailItemWithGap
            key={id}
            id={id}
            count={counts[id] ?? 0}
            forceTip={props.forcedTip === id}
            tipOffset={tooltip.offset}
          />
        ))}
      </nav>
    </Tooltip.Provider>
  );
}

// The settings are pushed to the bottom of the rail by a spacer in front of them.
function RailItemWithGap(props: {
  id: SectionId;
  count: number;
  forceTip: boolean;
  tipOffset: number;
}) {
  return (
    <>
      {props.id === "settings" ? <span className={cls(styles.spacer)} /> : null}
      <RailItem {...props} />
    </>
  );
}
