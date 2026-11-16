import * as Tooltip from "@radix-ui/react-tooltip";
import { NavLink } from "react-router";
import { useT } from "../core/i18n/I18nProvider";
import { cls } from "../ui/cls";
import { Icon } from "../ui/Icon";
import styles from "./Rail.module.css";
import { type SectionId, sectionIcon, sectionPath, sectionTitleKey } from "./sections";

interface RailItemProps {
  id: SectionId;
  /** The number on the icon (active runs, log errors); nothing is shown for 0. */
  count: number;
  /** Keeps the tooltip open (used to take the reference screenshot). */
  forceTip: boolean;
  tipOffset: number;
}

/** One icon of the rail: a link named by the section, with a counter and a tooltip. */
export function RailItem({ id, count, forceTip, tipOffset }: RailItemProps) {
  const { t } = useT();
  const label = t(sectionTitleKey(id));
  const badgeId = `rail-badge-${id}`;
  const open = forceTip ? { open: true } : {};

  return (
    <Tooltip.Root {...open}>
      <Tooltip.Trigger asChild>
        <NavLink
          to={sectionPath(id)}
          className={cls(styles.item)}
          aria-label={label}
          {...(count > 0 ? { "aria-describedby": badgeId } : {})}
        >
          <Icon name={sectionIcon(id)} className={styles.icon} />
          {count > 0 ? (
            <span id={badgeId} className={cls(styles.badge)}>
              {count}
            </span>
          ) : null}
        </NavLink>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="right" sideOffset={tipOffset} className={cls(styles.tip)}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
