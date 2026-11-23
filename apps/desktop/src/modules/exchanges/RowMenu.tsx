import { createContext, useContext } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { DropdownMenu } from "../../ui/Menu";
import { cardPath } from "./card/card-route";
import type { CardEntry } from "./card/use-card-overlays";
import type { ExchangeView } from "./exchanges-view";

/** «Refresh balances» of the exchanges screen: one exchange, or every one with `null` (E04). */
export const ListRefresh = createContext<(exchange: string | null) => void>(() => undefined);

/** «⋯» of a connected exchange: open and change keys lead to its card (E03), refresh reads its balances (E04). */
export function RowMenu(props: { view: ExchangeView; open: boolean; onDisconnect: () => void }) {
  const { t } = useT();
  const navigate = useNavigate();
  const refresh = useContext(ListRefresh);
  const card = cardPath(props.view.info.id);
  const items = [
    { label: t("ex.menu.open"), icon: "exchanges" as const, onSelect: () => navigate(card) },
    {
      label: t("ex.menu.refresh"),
      icon: "refresh" as const,
      onSelect: () => refresh(props.view.info.id),
    },
    {
      label: t("ex.menu.edit"),
      icon: "key" as const,
      onSelect: () => navigate(card, { state: { edit: "main" } satisfies CardEntry }),
    },
    "separator" as const,
    {
      label: t("ex.menu.disconnect"),
      icon: "trash" as const,
      danger: true,
      onSelect: props.onDisconnect,
    },
  ];
  const trigger = (
    <Button kind="ghost" size="sm" iconOnly icon="more" aria-label={t("common.button.more")} />
  );
  return <DropdownMenu trigger={trigger} items={items} defaultOpen={props.open} />;
}
