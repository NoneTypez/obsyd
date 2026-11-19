import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExportSet } from "../../core/bindings";
import strings from "../../core/i18n/strings.json";
import demo from "../../core/stub/export-demo.json";
import { createStubExport } from "../../core/stub/stub-export";
import { renderUi } from "../testing";
import { ExportDialog } from "./ExportDialog";

const EN: Record<string, string> = strings.en;
const SETS = demo.normal.map((entry) => entry.set as ExportSet);

function open(sets: ExportSet[], lang: "en" | "ru" = "en") {
  return renderUi(<ExportDialog defaultOpen start={{ sets }} />, {
    lang,
    services: { export: createStubExport("normal") },
  });
}

const exportButton = () => screen.getByRole("button", { name: "Export" });

describe("ExportDialog (C08)", () => {
  it("lists the 17 data sets of the core with their row counts", async () => {
    open(["wallets"]);
    const list = await screen.findByRole("list", { name: "Data sets" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(17);
    expect(within(list).getByRole("checkbox", { name: "Wallets" })).toBeChecked();
    expect(within(list).getByRole("button", { name: /Transaction history/ })).toHaveTextContent(
      "3,204",
    );
    expect(screen.getByText("1 data set · 14 rows")).toBeInTheDocument();
  });

  it.each(SETS)("draws the columns of %s from the description of the core", async (set) => {
    open([set]);
    const info = demo.normal.find((entry) => entry.set === set);
    const panel = await screen.findByRole("region", { name: title(set) });
    for (const column of info?.columns ?? []) {
      expect(
        within(panel).getByRole("checkbox", {
          name: column.gated ? `${label(column.key)} Secret` : label(column.key),
        }),
      ).toBeInTheDocument();
    }
  });

  it("keeps Export closed until the password and the word are typed for a secret column", async () => {
    open(["wallets"]);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Private key/ }));
    expect(screen.getByText(/The file will hold secrets in plain text/)).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Master password"), {
      target: { value: "fictional-pass-1234" },
    });
    expect(exportButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type EXPORT to confirm"), {
      target: { value: "export" },
    });
    expect(exportButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type EXPORT to confirm"), {
      target: { value: "EXPORT" },
    });
    expect(exportButton()).toBeEnabled();
  });

  it("shows no gate without a secret column and turns all of them on with one switch", async () => {
    open(["profiles"]);
    await screen.findByRole("region", { name: "Profiles" });
    expect(screen.queryByLabelText("Master password")).toBeNull();
    expect(exportButton()).toBeEnabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Include all secret columns" }));
    expect(screen.getByRole("checkbox", { name: /Proxy password/ })).toBeChecked();
    expect(screen.getByText(/3 secret columns/)).toBeInTheDocument();
    expect(screen.getByLabelText("Master password")).toBeInTheDocument();
  });

  it("previews a secret column as written by the core, never its value", async () => {
    open(["wallets"]);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Private key/ }));
    const preview = screen.getByTestId("export-preview");
    expect(within(preview).getByText("written by the core")).toBeInTheDocument();
    expect(preview).toHaveTextContent("address,network,label");
    expect(preview).toHaveTextContent("0x7a3e…f21c");
  });

  it("speaks Russian with the word of confirmation in Russian", async () => {
    open(["wallets"], "ru");
    fireEvent.click(await screen.findByRole("checkbox", { name: /Приватный ключ/ }));
    fireEvent.change(screen.getByLabelText("Мастер-пароль"), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText("Введите ЭКСПОРТ для подтверждения"), {
      target: { value: "ЭКСПОРТ" },
    });
    expect(screen.getByRole("button", { name: "Экспортировать" })).toBeEnabled();
  });
});

function title(set: ExportSet): string {
  return EN[`ex2.ds.${set}`] ?? set;
}

function label(key: string): string {
  return EN[`ex2.col.${key}`] ?? key;
}
