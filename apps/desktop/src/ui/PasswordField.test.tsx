import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import type { Lang } from "../core/i18n/lang";
import { PasswordField } from "./PasswordField";
import { SecretField } from "./SecretField";

const inLang = (ui: React.ReactElement, lang: Lang = "en") =>
  render(<I18nProvider initial={lang}>{ui}</I18nProvider>);

describe("PasswordField", () => {
  it("hides the value until it is shown, and toggles back", () => {
    inLang(<PasswordField id="pw" label="Password" defaultValue="harbor-lamp-42" />);
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("names the toggle in the language", () => {
    inLang(<PasswordField id="pw" label="Пароль" />, "ru");
    expect(screen.getByRole("button", { name: "Показать" })).toBeInTheDocument();
  });

  it("keeps the toggle out of form submission and tells whether the value is shown", () => {
    inLang(<PasswordField id="pw" label="Password" />);
    const toggle = screen.getByRole("button", { name: "Show" });
    expect(toggle).toHaveAttribute("type", "button");
    expect(toggle).toHaveAttribute("aria-controls", "pw");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows an error like any field", () => {
    inLang(<PasswordField id="pw" label="Password" error="Wrong password." />);
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Wrong password.");
  });

  it("turns off autocomplete and spell checking", () => {
    inLang(<PasswordField id="pw" label="Password" />);
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "off");
    expect(screen.getByLabelText("Password")).toHaveAttribute("spellcheck", "false");
  });
});

describe("SecretField", () => {
  it("is a hidden-by-default field with the show and hide toggle", () => {
    inLang(<SecretField id="key" label="Private key" defaultValue="not-a-real-key" />);
    expect(screen.getByLabelText("Private key")).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByLabelText("Private key")).toHaveAttribute("type", "text");
  });
});
