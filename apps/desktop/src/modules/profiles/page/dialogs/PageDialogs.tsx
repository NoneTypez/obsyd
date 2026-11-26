import type { ProfilePage, ProfilesService } from "../../../../core/profiles-service";
import { DeleteProfilesDialog } from "../../dialogs/DeleteProfilesDialog";
import type { ProfileSummaryData } from "../use-profile-page";
import { AccountDialog } from "./AccountDialog";
import { EditProfileDialog } from "./EditProfileDialog";
import type { OpenPageDialog } from "./page-dialogs";
import { RemoveAccountDialog } from "./RemoveAccountDialog";
import { SecretDialog } from "./SecretDialog";

/**
 * The open dialog of P04 over the page of a profile, drawn once the summary and the tabs are read. A change reads
 * the page again (`onChanged`); a deleted profile leaves for the list (`onDeleted`).
 */
export function PageDialogs(props: {
  open: OpenPageDialog | null;
  service: ProfilesService | undefined;
  summary: ProfileSummaryData;
  page: ProfilePage;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const { open, service, summary, page, onClose } = props;
  if (!open) return null;
  const { dialog, still } = open;
  const changed = () => {
    onClose();
    props.onChanged();
  };
  const common = { service, still, onClose };
  const profileId = summary.row.id;
  if (dialog.kind === "edit") {
    return <EditProfileDialog {...common} summary={summary} page={page} onDone={changed} />;
  }
  if (dialog.kind === "delete") {
    const ids = [profileId];
    return (
      <DeleteProfilesDialog
        {...common}
        profileIds={ids}
        name={summary.row.name}
        onDone={props.onDeleted}
      />
    );
  }
  if (dialog.kind === "account-add") {
    return <AccountDialog {...common} profileId={profileId} onDone={changed} />;
  }
  const account = page.accounts.find((a) => a.id === dialog.accountId);
  if (!account) return null;
  switch (dialog.kind) {
    case "account-edit":
      return <AccountDialog {...common} profileId={profileId} account={account} onDone={changed} />;
    case "account-remove":
      return (
        <RemoveAccountDialog
          service={service}
          account={account}
          onClose={onClose}
          onDone={changed}
        />
      );
    case "secret":
      return (
        <SecretDialog
          {...common}
          profileName={summary.row.name}
          account={account}
          start={dialog.start}
        />
      );
  }
}
