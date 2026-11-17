import { useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { ContextMenu, DropdownMenu, type MenuEntry } from "../../ui/Menu";
import { SelectMenu } from "../../ui/SelectMenu";
import { Tooltip } from "../../ui/Tooltip";
import { KitCard, KitRow } from "./KitCard";

// Dev-only card of task C04: one menu content behind the row button and the right click, a submenu, the select
// menu and a tooltip. «Row menu» and «Right click here» are developer labels.
export function MenusPlayground() {
  const { t } = useT();
  const [group, setGroup] = useState("main");
  const groups: MenuEntry[] = ["main", "pool", "cold"].map((value) => ({
    label: t(`kit.groups.${value}`),
  }));
  const items: MenuEntry[] = [
    { label: t("shell.menu.edit"), icon: "edit" },
    { label: t("shell.menu.move"), icon: "folder", items: groups },
    { label: t("shell.menu.copyAddress"), icon: "copy" },
    "separator",
    { label: t("shell.menu.delete"), icon: "trash", danger: true },
  ];
  return (
    <KitCard title="Menus">
      <KitRow>
        <DropdownMenu
          trigger={<Button iconOnly icon="more" aria-label="Row menu" />}
          items={items}
        />
        <ContextMenu items={items}>
          <span>Right click here</span>
        </ContextMenu>
        <Tooltip text={t("shell.tooltip.updated", { time: "21:42" })}>
          <Button
            kind="ghost"
            iconOnly
            icon="info"
            aria-label={t("shell.tooltip.updated", { time: "21:42" })}
          />
        </Tooltip>
      </KitRow>
      <SelectMenu
        id="p-group"
        label={t("kit.fields.group")}
        value={group}
        options={["main", "pool", "cold"].map((value) => ({
          value,
          label: t(`kit.groups.${value}`),
        }))}
        onChange={setGroup}
      />
    </KitCard>
  );
}
