import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STUB_PASSWORD } from "../../../../core/stub/stub-vault";
import { stubProfiles } from "../../testing";
import { openProfile } from "../testing";

const dialog = () => screen.getByRole("dialog");
const inDialog = (name: string) => within(dialog()).getByRole("button", { name });
const type = (label: string, value: string) =>
  fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });
// The password field has its own «Show» toggle; the action is the submit button.
const showAction = () =>
  within(dialog())
    .getAllByRole("button", { name: "Show" })
    .find((b) => b.getAttribute("type") === "submit") as HTMLElement;
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

async function opened(tab = "") {
  const profiles = stubProfiles("normal", "profile");
  const view = openProfile({ profiles }, `/profiles/farm014${tab}`);
  await screen.findByRole("heading", { name: "Farm 014" });
  if (tab) await screen.findByText("farm014_x");
  return { profiles, ...view };
}

describe("the dialogs of the profile page (P04)", () => {
  it("edits the profile and names the page anew", async () => {
    const { profiles } = await opened();
    await screen.findByText("$14,280");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0] as HTMLElement);
    expect(within(dialog()).getByRole("heading", { name: "Edit profile" })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("Farm 014");
    expect(within(dialog()).getByText("socks5://198.51.100.24:1080")).toBeInTheDocument();
    expect((within(dialog()).getByLabelText("Note") as HTMLTextAreaElement).value).toContain(
      "Season 2",
    );
    type("Name", "Farm 015");
    fireEvent.click(inDialog("Save"));
    await closed();
    expect(profiles.update).toHaveBeenCalledWith(
      expect.objectContaining({ profileId: "farm014", name: "Farm 015", groupId: "main" }),
    );
    expect(await screen.findByRole("heading", { name: "Farm 015" })).toBeInTheDocument();
  });

  it("deletes the profile after its number is typed and goes back to the list", async () => {
    const { profiles, router } = await opened();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await within(dialog()).findByText("Delete profile Farm 014?")).toBeInTheDocument();
    expect(within(dialog()).getByText("Profile")).toBeInTheDocument();
    expect(await within(dialog()).findByText("Accounts deleted")).toBeInTheDocument();
    type("Type 1 to confirm", "1");
    await waitFor(() => expect(inDialog("Delete profile")).toBeEnabled());
    fireEvent.click(inDialog("Delete profile"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/profiles"));
    expect(profiles.remove).toHaveBeenCalledWith(["farm014"]);
  });

  it("adds an account: an empty login is marked, the secret goes to the core and never shows", async () => {
    const { profiles } = await opened("/accounts");
    fireEvent.click(screen.getByRole("button", { name: "Add account" }));
    expect(within(dialog()).getByRole("heading", { name: "Add account" })).toBeInTheDocument();
    expect(within(dialog()).getByText(/Plugins never see this value/)).toBeInTheDocument();
    fireEvent.click(inDialog("Save account"));
    await waitFor(() =>
      expect(within(dialog()).getByLabelText("Login")).toHaveAttribute("aria-invalid", "true"),
    );
    expect(profiles.addAccount).not.toHaveBeenCalled();
    type("Login", "farm014_alt");
    type("Password or token", "fictional-pass-0002");
    fireEvent.click(inDialog("Save account"));
    await closed();
    expect(profiles.addAccount).toHaveBeenCalledWith({
      profileId: "farm014",
      kind: "twitter",
      login: "farm014_alt",
      secret: "fictional-pass-0002",
    });
    expect(await screen.findByText("farm014_alt")).toBeInTheDocument();
    expect(screen.queryByText("fictional-pass-0002")).toBeNull();
  });

  it("edits an account and keeps its secret unless a new one is typed", async () => {
    const { profiles } = await opened("/accounts");
    fireEvent.click(within(rowOf("farm014_x")).getByRole("button", { name: "Edit" }));
    expect(within(dialog()).getByRole("heading", { name: "Edit account" })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Login")).toHaveValue("farm014_x");
    type("Login", "farm014_main");
    fireEvent.click(inDialog("Save account"));
    await closed();
    expect(profiles.updateAccount).toHaveBeenCalledWith({
      accountId: "acc1",
      kind: "twitter",
      login: "farm014_main",
      secret: null,
    });
    fireEvent.click(within(rowOf("farm014_main")).getByRole("button", { name: "Edit" }));
    const field = within(dialog()).getByLabelText("Password or token");
    fireEvent.focus(field);
    expect(field).toHaveValue("");
    type("Password or token", "fictional-pass-0003");
    fireEvent.click(inDialog("Save account"));
    await closed();
    expect(profiles.updateAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: "acc1", secret: "fictional-pass-0003" }),
    );
  });

  it("removes an account after a confirmation", async () => {
    const { profiles } = await opened("/accounts");
    fireEvent.click(within(rowOf("@farm014")).getByRole("button", { name: "Remove" }));
    expect(within(dialog()).getByText("Telegram")).toBeInTheDocument();
    fireEvent.click(inDialog("Remove"));
    await closed();
    expect(profiles.removeAccount).toHaveBeenCalledWith("acc3");
    await waitFor(() => expect(screen.queryByText("@farm014")).toBeNull());
  });

  it("shows a secret after the master password and hides it on «Close»", async () => {
    const { profiles } = await opened("/accounts");
    fireEvent.click(within(rowOf("farm014_x")).getByRole("button", { name: "Show" }));
    expect(
      within(dialog()).getByText("Enter the master password to show this value."),
    ).toBeInTheDocument();
    type("Master password", "not-the-password");
    fireEvent.click(showAction());
    expect(await within(dialog()).findByText("Wrong password.")).toBeInTheDocument();
    type("Master password", STUB_PASSWORD);
    fireEvent.click(showAction());
    expect(await within(dialog()).findByText("tw-9f2c-Lk83-qPz0-4mRt")).toBeInTheDocument(); // check:secrets-allow: the fictional sample
    expect(within(dialog()).getByText("Hidden again in 20 s")).toBeInTheDocument();
    expect(within(dialog()).getByText("X (Twitter)")).toBeInTheDocument();
    expect(profiles.revealSecret).toHaveBeenLastCalledWith("acc1", STUB_PASSWORD);
    fireEvent.click(inDialog("Close"));
    await closed();
  });

  it("«Edit» of the profiles menu opens the page with its edit dialog (P06)", async () => {
    openProfile(
      { profiles: stubProfiles("normal", "profile") },
      {
        pathname: "/profiles/farm014",
        state: { edit: true },
      },
    );
    const shown = await screen.findByRole("dialog");
    expect(within(shown).getByRole("heading", { name: "Edit profile" })).toBeInTheDocument();
  });
});
