import { useMemo } from "react";
import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { ProjectRow } from "../../core/projects-service";
import { Table } from "../../ui/table/Table";
import { useProjectColumns } from "./columns";
import { type ProjectActions, projectMenu } from "./project-menu";

const DEFAULT_SORT = { id: "updated", desc: true };

/** The projects table: the latest updated first, no selection, one menu per row. */
export function ProjectsTable(props: {
  rows: ProjectRow[];
  actions: ProjectActions;
  sort?: { id: string; desc: boolean } | undefined;
  /** The project whose menu a reference state holds open. */
  menuOpen?: string | undefined;
}) {
  const { t, lang } = useT();
  const slots = useMemo(
    () => props.rows.reduce((most, row) => Math.max(most, row.chains.length), 1),
    [props.rows],
  );
  const columns = useProjectColumns(slots, props.actions.onOpen);
  return (
    <Table
      aria-label={t("shell.nav.projects")}
      columns={columns}
      rows={props.rows}
      getRowId={(row) => row.id}
      menu={(row) => projectMenu(t, row, props.actions)}
      {...(props.menuOpen ? { menuOpen: props.menuOpen } : {})}
      initialSort={props.sort ?? DEFAULT_SORT}
      labels={{
        selectAll: "",
        row: () => "",
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: (count) => formatNumber(lang, count),
      }}
    />
  );
}
