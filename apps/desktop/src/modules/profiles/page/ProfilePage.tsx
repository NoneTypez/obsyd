import { Navigate, useParams } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { PageActions, PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import styles from "./Profile.module.css";
import { ProfileSummary } from "./ProfileSummary";
import { ProfileTabs } from "./ProfileTabs";
import { tabOf } from "./profile-route";
import { useProfilePage } from "./use-profile-page";

/** «Edit» and «Delete» come with P04, «Start run» with the runs (RN); drawn as the reference shows them (Q55). */
function HeadActions() {
  const { t } = useT();
  return (
    <PageActions>
      <Button icon="edit">{t("pr.edit")}</Button>
      <Button kind="ghost" iconOnly icon="trash" aria-label={t("pr.menu.delete")} />
      <Button kind="primary" icon="runs">
        {t("pr.menu.run")}
      </Button>
    </PageActions>
  );
}

/** The page of one profile (PR-02, P03): its summary and five tabs, the route names one. A profile that does not
 * exist sends the person back to the list. */
export function ProfilePage() {
  const id = useParams().profile ?? "";
  return <ProfileCard key={id} id={id} />;
}

function ProfileCard(props: { id: string }) {
  const tab = tabOf(useParams().tab);
  const service = useService("profiles");
  const dev = useService("dev");
  const { summary, page, retry } = useProfilePage(service, props.id);
  // The reference loading state never answers; every other state holds the screenshot until its data is drawn.
  const waiting =
    summary.kind === "loading" || (page.kind === "loading" && dev?.state !== "loading");
  useReadyHold(service !== undefined && waiting);
  if (summary.kind === "gone") return <Navigate to="/profiles" replace />;
  const save = (notes: string) => service?.saveNotes(props.id, notes) ?? Promise.resolve(null);
  return (
    <div className={cls(styles.page)}>
      <HeadActions />
      {summary.kind === "ready" ? <PageOwnTitle title={summary.data.row.name} /> : null}
      <section className={cls(styles.card)}>
        <ProfileSummary load={summary} />
        <ProfileTabs id={props.id} tab={tab} load={page} onRetry={retry} save={save} />
      </section>
    </div>
  );
}
