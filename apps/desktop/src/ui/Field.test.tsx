import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Select } from "./Select";
import { Textarea } from "./Textarea";
import { TextField } from "./TextField";

describe("TextField", () => {
  it("links the label to the input", () => {
    render(<TextField id="name" label="Profile name" defaultValue="Farm 014" />);
    const input = screen.getByLabelText("Profile name");
    expect(input).toHaveValue("Farm 014");
    expect(input).toHaveAttribute("type", "text");
  });

  it("reports typing", () => {
    const onChange = vi.fn();
    render(<TextField id="name" label="Profile name" value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Profile name"), { target: { value: "x" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("describes the input by its hint", () => {
    render(<TextField id="name" label="Profile name" hint="Shown in lists" />);
    expect(screen.getByLabelText("Profile name")).toHaveAccessibleDescription("Shown in lists");
  });

  it("marks the input invalid and describes it by the error, with an icon and the words", () => {
    const { container } = render(
      <TextField id="name" label="Profile name" error="Profile name is required." />,
    );
    const input = screen.getByLabelText("Profile name");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Profile name is required.");
    expect(container.querySelector("p svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("describes the input by both the hint and the error", () => {
    render(<TextField id="name" label="Name" hint="Shown in lists" error="Required." />);
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("Shown in lists Required.");
  });

  it("is not invalid without an error, and can be disabled", () => {
    render(<TextField id="name" label="Name" disabled />);
    expect(screen.getByLabelText("Name")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("Name")).toBeDisabled();
  });

  it("turns off autocomplete and spell checking", () => {
    render(<TextField id="name" label="Name" />);
    expect(screen.getByLabelText("Name")).toHaveAttribute("autocomplete", "off");
    expect(screen.getByLabelText("Name")).toHaveAttribute("spellcheck", "false");
  });
});

describe("Textarea", () => {
  it("is a labelled multi-line field", () => {
    render(<Textarea id="notes" label="Notes" defaultValue="hello" error="Too long." />);
    const area = screen.getByLabelText("Notes");
    expect(area.tagName).toBe("TEXTAREA");
    expect(area).toHaveValue("hello");
    expect(area).toHaveAttribute("aria-invalid", "true");
  });
});

describe("Select", () => {
  it("is a menu button named by its label and its value", () => {
    render(<Select id="group" label="Group" value="Main farm" onClick={() => undefined} />);
    const button = screen.getByRole("button", { name: "Group Main farm" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("Main farm");
  });

  it("reports that its menu is open", () => {
    render(
      <Select id="group" label="Group" value="Main farm" expanded onClick={() => undefined} />,
    );
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  });

  it("asks to open the menu when clicked, unless disabled", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Select id="group" label="Group" value="Main farm" onClick={onClick} />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Select id="group" label="Group" value="Main farm" onClick={onClick} disabled />);
    expect(screen.getByRole("button")).toBeDisabled();
  });
});
