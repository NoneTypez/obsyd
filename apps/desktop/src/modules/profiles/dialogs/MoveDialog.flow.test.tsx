import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { devState, openProfiles, stubProfiles } from "../testing";

describe("a dialog opened before the group panel is read (P02)", () => {
  it("chooses the first group once the panel comes", async () => {
    const profiles = stubProfiles("selected");
    let answer: (value: Awaited<ReturnType<typeof profiles.groups>>) => void = () => undefined;
    const later = profiles.groups();
    profiles.groups = () => new Promise((resolve) => (answer = resolve));
    const preset = { group: "all", selected: ["farm014"], overlay: "move" as const };
    openProfiles({ profiles, dev: devState("selected", preset) });
    expect(await screen.findByRole("radio", { name: "No group" })).toBeChecked();
    answer(await later);
    expect(await screen.findByRole("radio", { name: /Main farm/ })).toBeChecked();
  });
});
