import type { ReactNode } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import { usdText } from "./order-state";
import { SellConfig } from "./SellConfig";
import { ConfirmBody, PreviewBody, RunBody, RunFooter } from "./SellSteps";
import { runKind, type SaleStep } from "./sell-state";
import type { useSale } from "./use-sale";

type Sale = ReturnType<typeof useSale>;

/** What the dialog shows at one step. */
export interface SellView {
  size: "sm" | "md";
  icon: "exchanges" | "check";
  title: string;
  body: string;
  content: ReactNode;
  footer: ReactNode;
}

type Translate = ReturnType<typeof useT>;

function configView(tr: Translate, sale: Sale, cancel: ReactNode): SellView {
  const { t } = tr;
  const footer = (
    <>
      {cancel}
      <Button kind="primary" disabled={!sale.request} onClick={() => void sale.review()}>
        {t("ex.sell.preview")}
      </Button>
    </>
  );
  const content = <SellConfig items={sale.items} onItems={sale.setItems} />;
  return {
    size: "md",
    icon: "exchanges",
    title: t("ex.sell.title"),
    body: t("ex.sell.lead"),
    content,
    footer,
  };
}

function previewView(
  tr: Translate,
  sale: Sale,
  step: Extract<SaleStep, { kind: "preview" }>,
): SellView {
  const { t, lang, plural } = tr;
  const preview = step.preview;
  const body = preview
    ? plural("ex.sell.summary", preview.orders, { proceeds: usdText(lang, preview.net) })
    : "";
  const footer = (
    <>
      <Button kind="ghost" onClick={sale.back}>
        {t("wl.gen.back")}
      </Button>
      <Button kind="primary" disabled={!preview} onClick={sale.confirm}>
        {t("ex.sell.run")}
      </Button>
    </>
  );
  const content = <PreviewBody step={step} />;
  return {
    size: "md",
    icon: "exchanges",
    title: t("ex.sell.preview.title"),
    body,
    content,
    footer,
  };
}

function confirmView(
  tr: Translate,
  sale: Sale,
  step: Extract<SaleStep, { kind: "confirm" }>,
  extra: { id: string; cancel: ReactNode },
): SellView {
  const { t, lang } = tr;
  const matches = step.typed.trim() === String(step.preview.orders);
  const footer = (
    <>
      {extra.cancel}
      <Button kind="primary" disabled={!matches} onClick={() => void sale.sell()}>
        {t("ex.sell.confirm.action")}
      </Button>
    </>
  );
  const body = t("ex.sell.confirm.body", { proceeds: usdText(lang, step.preview.net) });
  const content = <ConfirmBody id={extra.id} step={step} onType={sale.type} />;
  return {
    size: "sm",
    icon: "exchanges",
    title: t("ex.sell.confirm.title"),
    body,
    content,
    footer,
  };
}

function runView(
  tr: Translate,
  sale: Sale,
  step: Extract<SaleStep, { kind: "run" }>,
  close: () => void,
): SellView {
  const kind = runKind(step.statuses, step.report);
  const stop = () => {
    sale.stop();
    close();
  };
  const footer = <RunFooter kind={kind} onStop={stop} onClose={close} onRetry={sale.retryFailed} />;
  const done = kind === "done";
  const title = tr.t(done ? "ex.sell.done.title" : "ex.sell.run.title");
  return {
    size: "md",
    icon: done ? "check" : "exchanges",
    title,
    body: "",
    content: <RunBody step={step} />,
    footer,
  };
}

/** The view of the sale's current step. */
export function useSellView(sale: Sale, id: string, close: () => void): SellView {
  const tr = useT();
  const cancel = (
    <Button kind="ghost" onClick={close}>
      {tr.t("common.button.cancel")}
    </Button>
  );
  const { step } = sale;
  if (step.kind === "preview") return previewView(tr, sale, step);
  if (step.kind === "confirm") return confirmView(tr, sale, step, { id, cancel });
  if (step.kind === "run") return runView(tr, sale, step, close);
  return configView(tr, sale, cancel);
}
