import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { parseDevParams } from "../../../../core/stub/dev-params";
import { profilePagePreset } from "../../../../core/stub/stub-profile-page";
import { stubProfiles } from "../../testing";
import { openProfile } from "../testing";

function reference(overlay: string, tab: string) {
  const dev = parseDevParams(`?screen=profile&state=normal&tab=${tab}&overlay=${overlay}`);
  const profiles = stubProfiles("normal", "profile");
  const path = tab === "overview" ? "/profiles/farm014" : `/profiles/farm014/${tab}`;
  openProfile({ profiles, dev: { ...dev, profilePage: profilePagePreset(dev) } }, path);
}

describe("the reference states of the profile page dialogs (P04)", () => {
  it("stands the shown secret still at 24 seconds", async () => {
    reference("secret-shown", "accounts");
    expect(await screen.findByText("Hidden again in 24 s")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("Farm 014")).toBeInTheDocument();
  });

  it("names the one profile in the deletion summary", async () => {
    reference("delete-one", "overview");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete profile Farm 014?")).toBeInTheDocument();
    expect(await within(dialog).findByText("Tokens deleted")).toBeInTheDocument();
  });

  it("opens the edit of the first account with its stored secret as dots", async () => {
    reference("account-edit", "accounts");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Login")).toHaveValue("farm014_x");
    expect(within(dialog).getByLabelText("Password or token")).toHaveValue("••••••••••");
  });
});
