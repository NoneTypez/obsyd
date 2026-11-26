import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { PageActions, PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { PageDialogs } from "./dialogs/PageDialogs";
import { ReloadPage, ShowDialog, usePageDialogs } from "./dialogs/page-dialogs";
import styles from "./Profile.module.css";
import { ProfileSummary } from "./ProfileSummary";
import { ProfileTabs } from "./ProfileTabs";
import { tabOf } from "./profile-route";
import { useProfilePage } from "./use-profile-page";

/** «Edit» and «Delete» (P04); «Start run» comes with the runs (RN), drawn as the reference shows it (Q55). */
function HeadActions(props: { onEdit: () => void; onDelete: () => void }) {
  const { t } = useT();
  return (
    <PageActions>
      <Button icon="edit" onClick={props.onEdit}>
        {t("pr.edit")}
      </Button>
      <Button
        kind="ghost"
        iconOnly
        icon="trash"
        aria-label={t("pr.menu.delete")}
        onClick={props.onDelete}
      />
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
  const { summary, page, retry, saveNotes, reload } = useProfilePage(service, props.id);
  const entry = useLocation().state as { edit?: boolean } | null;
  const dialogs = usePageDialogs(dev?.profilePage, entry?.edit === true);
  const navigate = useNavigate();
  // The reference loading state never answers; every other state holds the screenshot until its data is drawn.
  const waiting =
    summary.kind === "loading" || (page.kind === "loading" && dev?.state !== "loading");
  useReadyHold(service !== undefined && waiting);
  if (summary.kind === "gone") return <Navigate to="/profiles" replace />;
  return (
    <ShowDialog.Provider value={dialogs.show}>
      <ReloadPage.Provider value={reload}>
        <div className={cls(styles.page)}>
          <HeadActions
            onEdit={() => dialogs.show({ kind: "edit" })}
            onDelete={() => dialogs.show({ kind: "delete" })}
          />
          {summary.kind === "ready" ? <PageOwnTitle title={summary.data.row.name} /> : null}
          <section className={cls(styles.card)}>
            <ProfileSummary load={summary} />
            <ProfileTabs id={props.id} tab={tab} load={page} onRetry={retry} save={saveNotes} />
          </section>
        </div>
        {summary.kind === "ready" && page.kind === "ready" ? (
          <PageDialogs
            open={dialogs.open}
            service={service}
            summary={summary.data}
            page={page.page}
            onClose={dialogs.close}
            onShow={dialogs.show}
            onChanged={reload}
            onDeleted={() => navigate("/profiles")}
          />
        ) : null}
      </ReloadPage.Provider>
    </ShowDialog.Provider>
  );
}
