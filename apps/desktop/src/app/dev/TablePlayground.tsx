import { useMemo, useState } from "react";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { demoWalletRows } from "../../core/stub/fixtures";
import { Button } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";
import { createSelectionStore } from "../../ui/table/selection";
import { Table } from "../../ui/table/Table";
import styles from "./Kit.module.css";
import { KitCard, KitRow } from "./KitCard";
import { useWalletColumns } from "./table-playground-columns";

// Dev-only card of task C05: the wallets table of the reference on fictional rows, with a switch to 5 000 rows
// for the scroll test. «Table», «48 rows» and «5,000 rows» are developer labels.
export function TablePlayground() {
  const { t, lang } = useT();
  const [many, setMany] = useState(false);
  const rows = useMemo(() => demoWalletRows(many ? 5000 : 48), [many]);
  const columns = useWalletColumns();
  const selection = useMemo(() => createSelectionStore(), []);
  const menu = (): MenuEntry[] => [
    { label: t("wl.menu.open") },
    { label: t("wl.menu.copy"), icon: "copy" },
    { label: t("wl.menu.assign"), icon: "folder" },
    "separator",
    { label: t("wl.menu.delete"), icon: "trash", danger: true },
  ];
  return (
    <div className={styles.wide}>
      <KitCard title="Table">
        <KitRow>
          <Button size="sm" onClick={() => setMany(false)}>
            48 rows
          </Button>
          <Button size="sm" onClick={() => setMany(true)}>
            5,000 rows
          </Button>
        </KitRow>
        <div className={styles.tableBox}>
          <Table
            aria-label={t("shell.nav.wallets")}
            columns={columns}
            rows={rows}
            getRowId={(row) => row.id}
            selection={selection}
            menu={menu}
            selectionBar={() => <Button kind="danger">{t("wl.menu.delete")}</Button>}
            labels={{
              selectAll: t("wl.col.selectAll"),
              row: () => t("wl.col.select"),
              menu: t("common.button.more"),
              selection: t("common.selection"),
              selected: (count) => t("pr.selected", { count: formatNumber(lang, count) }),
            }}
          />
        </div>
      </KitCard>
    </div>
  );
}
