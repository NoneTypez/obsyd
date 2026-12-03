import type { ReactNode } from "react";
import type { LayoutItem } from "../../core/dashboard-service";
import { useT } from "../../core/i18n/I18nProvider";
import { ErrorState } from "../../ui/ErrorState";
import { Skeletons } from "../../ui/Skeleton";
import type { Read } from "./latest-read";
import { RecentLog } from "./log/RecentLog";
import { Positions } from "./positions/Positions";
import { ProjectProgress } from "./projects/ProjectProgress";
import { Quotes } from "./quotes/Quotes";
import { Statistics } from "./stats/Statistics";
import type { DashboardData } from "./use-dashboard-data";
import { Widget } from "./Widget";
import { WidgetLink } from "./WidgetLink";
import { CurrentWork } from "./work/CurrentWork";
import { currentWork } from "./work/work-view";

/** The lines a tile shows while it loads, as the reference draws them (`skel(...)`). */
const LOADING: Record<string, string[]> = {
  work: ["60%", "100%", "60%", "100%"],
  projects: ["100%", "100%", "100%", "100%"],
  log: ["100%", "100%", "100%", "100%"],
  stats: ["50%", "50%", "50%", "50%"],
  positions: ["100%", "100%", "100%"],
};

interface Body {
  title?: string;
  body: ReactNode;
  foot?: ReactNode;
  watch?: unknown;
}

/** The body of a read: skeleton lines while it loads, the error with «Retry», else what `ready` draws. */
function readBody<T>(
  id: string,
  read: Read<T>,
  retry: () => void,
  ready: (value: T) => Body,
): Body {
  if (read.kind === "loading") return { body: <Skeletons widths={LOADING[id] ?? []} /> };
  if (read.kind === "error") return { body: <ReadError onRetry={retry} />, watch: read };
  return { ...ready(read.value), watch: read };
}

function ReadError(props: { onRetry: () => void }) {
  const { t } = useT();
  return <ErrorState title={t("dash.error.title")} onRetry={props.onRetry} />;
}

/** Both reads of the current work: the runs and the overview's To Do list. */
function both<A, B>(a: Read<A>, b: Read<B>): Read<[A, B]> {
  if (a.kind === "error" || b.kind === "error") return { kind: "error" };
  if (a.kind === "loading" || b.kind === "loading") return { kind: "loading" };
  return { kind: "ready", value: [a.value, b.value] };
}

function useBody(id: string, data: DashboardData): Body {
  const { t } = useT();
  const { tiles } = data;
  const link = (key: string, to: string) => <WidgetLink label={t(key)} to={to} />;
  switch (id) {
    case "work":
      return readBody(id, both(tiles.runs, data.overview), tiles.retryRuns, ([runs, overview]) => {
        const work = currentWork(runs, overview.todo);
        return work.kind === "runs"
          ? { body: <CurrentWork work={work} />, foot: link("dash.link.runs", "/runs") }
          : {
              title: t("dash.w.todo"),
              body: <CurrentWork work={work} />,
              foot: work.todo.length ? link("dash.link.projects", "/projects") : undefined,
            };
      });
    case "projects":
      return readBody(id, tiles.projects, tiles.retryProjects, (projects) => ({
        body: <ProjectProgress projects={projects} />,
        foot: link("dash.link.projects", "/projects"),
      }));
    case "log":
      return readBody(id, tiles.log, tiles.retryLog, (page) => ({
        body: <RecentLog page={page} />,
        foot: link("dash.link.log", "/log"),
      }));
    case "stats":
      return readBody(id, data.overview, data.retryOverview, (overview) => ({
        body: <Statistics overview={overview} />,
      }));
    case "positions":
      return readBody(
        id,
        tiles.positions,
        () => undefined,
        (positions) => ({
          body: <Positions positions={positions} />,
          foot: link("dash.link.positions", "/exchanges"),
        }),
      );
    default:
      return { body: null };
  }
}

/** A tile of B04 in its frame; `quotes` takes the «Saved at» mark while the sources are silent. */
export function Tile(props: { item: LayoutItem; data: DashboardData; stale?: ReactNode }) {
  const { t } = useT();
  const { item, data } = props;
  const body = useBody(item.id, data);
  if (item.id === "quotes") {
    return (
      <Widget item={item} title={t("dash.w.quotes")} meta={props.stale} watch={data.tiles.quotes}>
        <Quotes quotes={data.tiles.quotes} onRetry={data.tiles.retryQuotes} />
      </Widget>
    );
  }
  return (
    <Widget
      item={item}
      title={body.title ?? t(`dash.w.${item.id}`)}
      foot={body.foot}
      watch={body.watch}
    >
      {body.body}
    </Widget>
  );
}
