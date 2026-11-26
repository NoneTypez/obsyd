import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { DEMO_PROFILE_ID } from "./profile-page-demo";
import { profilePagePreset } from "./stub-profile-page";
import { createStubProfiles } from "./stub-profiles";
import { STUB_PASSWORD } from "./stub-vault";

const service = (query = "?screen=profile&state=normal&tab=accounts") =>
  createStubProfiles(parseDevParams(query));
const preset = (query: string) => profilePagePreset(parseDevParams(query));

describe("the stub profile page (P04)", () => {
  it("gives every demo account an id and shows no secret on the page", async () => {
    const page = await service().page(DEMO_PROFILE_ID);
    expect(page.accounts.map((a) => a.id)).toEqual(["acc1", "acc2", "acc3", "acc4", "acc5"]);
    expect(JSON.stringify(page)).not.toContain("tw-9f2c");
  });

  it("adds, changes and removes an account in memory, the secret only behind the password", async () => {
    const profiles = service();
    const id = await profiles.addAccount({
      profileId: DEMO_PROFILE_ID,
      kind: "phone",
      login: "  +0000  ",
      secret: "fictional-pin-0001",
    });
    let page = await profiles.page(DEMO_PROFILE_ID);
    expect(page.accounts.at(-1)).toEqual({ id, kind: "phone", login: "+0000", stored: true });
    await expect(profiles.revealSecret(id, "wrong")).rejects.toBe("WrongPassword");
    expect((await profiles.revealSecret(id, STUB_PASSWORD)).value).toBe("fictional-pin-0001");
    await profiles.updateAccount({ accountId: id, kind: "other", login: "pin", secret: null });
    page = await profiles.page(DEMO_PROFILE_ID);
    expect(page.accounts.at(-1)).toEqual({ id, kind: "other", login: "pin", stored: true });
    await profiles.removeAccount(id);
    expect((await profiles.page(DEMO_PROFILE_ID)).accounts).toHaveLength(5);
    await expect(profiles.removeAccount(id)).rejects.toBe("UnknownAccount");
  });

  it("refuses an empty login and a repeated one as the core does", async () => {
    const profiles = service();
    const add = (login: string) =>
      profiles.addAccount({ profileId: DEMO_PROFILE_ID, kind: "twitter", login, secret: null });
    await expect(add("  ")).rejects.toBe("LoginEmpty");
    await expect(add("farm014_x")).rejects.toBe("AccountTaken");
  });

  it("shows the reference secret of the first account for 20 seconds", async () => {
    const shown = await service().revealSecret("acc1", STUB_PASSWORD);
    expect(shown.value).toBe("tw-9f2c-Lk83-qPz0-4mRt"); // check:secrets-allow: the fictional sample of the reference
    expect(shown.hideAfterMs).toBe(20_000);
  });

  it("edits the name, group and note of a profile", async () => {
    const profiles = service();
    await profiles.update({
      profileId: DEMO_PROFILE_ID,
      name: " Farm 015 ",
      groupId: null,
      notes: "n",
    });
    const row = (await profiles.list()).find((r) => r.id === DEMO_PROFILE_ID);
    expect(row).toMatchObject({ name: "Farm 015", groupId: null });
    expect((await profiles.page(DEMO_PROFILE_ID)).notes).toBe("n");
    await expect(
      profiles.update({ profileId: DEMO_PROFILE_ID, name: " ", groupId: null, notes: "" }),
    ).rejects.toBe("NameEmpty");
  });

  it.each([
    ["profile-edit", "overview"],
    ["delete-one", "overview"],
    ["account-add", "accounts"],
    ["account-edit", "accounts"],
    ["secret-reveal", "accounts"],
  ])("opens %s from the reference parameters", (overlay, tab) => {
    expect(preset(`?screen=profile&state=normal&tab=${tab}&overlay=${overlay}`)).toEqual({
      overlay,
      accountId: "acc1",
    });
  });

  it("stands the shown secret still at 24 seconds, as the reference draws it", () => {
    expect(preset("?screen=profile&state=normal&tab=accounts&overlay=secret-shown")).toEqual({
      overlay: "secret-shown",
      accountId: "acc1",
      shown: { password: STUB_PASSWORD, shownFor: 24 },
    });
    expect(preset("?screen=profile&state=normal")).toBeUndefined();
    expect(preset("?screen=profiles&overlay=delete-one")).toBeUndefined();
  });
});
