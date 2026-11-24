import { useState } from "react";
import { useLocation } from "react-router";
import type { BatchRequest, BatchService } from "../../../core/batch-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { BatchPreset } from "../../../core/stub/stub-batch";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { Steps } from "../../../ui/Steps";
import { useScrollFade } from "../../../ui/useScrollFade";
import styles from "./Batch.module.css";
import { DryRunBody, PreviewBody, QueueBody } from "./BatchBodies";
import { BatchConfirm } from "./BatchConfirm";
import { BatchFoot } from "./BatchFoot";
import { BatchHead } from "./BatchHead";
import { stepStates } from "./batch-view";
import { ConfigStep } from "./ConfigStep";
import { type ConfigForm, firstForm, requestOf } from "./config-form";
import { type BatchFlow, type BatchStart, useBatch } from "./use-batch";

/** What the page was opened with: a transfer of the dialog, the wallets of the selection bar, or a reference state. */
export function startOf(state: unknown, dev: BatchPreset | undefined): BatchStart {
  if (dev) {
    const config = dev.step === "config";
    return {
      step: dev.step,
      request: config ? null : dev.request,
      confirm: dev.confirm,
      walletIds: dev.request.walletIds ?? null,
      ...(config ? { amount: "0.05" } : {}),
    };
  }
  const opened = (state ?? {}) as { batch?: BatchRequest; walletIds?: string[] };
  if (opened.batch) return { step: "preview", request: opened.batch };
  return { step: "config", request: null, walletIds: opened.walletIds ?? null };
}

/**
 * The batch screen (WL-10; B01, ADR 0067) under «← Wallets»: setup, preview, dry run and queue in one card. The
 * transfer dialog opens it on the preview; the selection bar of the wallets screen on the setup.
 */
export function BatchPage() {
  const service = useService("batch");
  const location = useLocation();
  const dev = useService("dev")?.batch;
  if (!service) return null;
  return <Batch service={service} start={startOf(location.state, dev)} />;
}

function Body(props: {
  flow: BatchFlow;
  start: BatchStart;
  form: ConfigForm;
  setForm: (f: ConfigForm) => void;
}) {
  const { t } = useT();
  const { flow } = props;
  if (flow.error !== undefined) return <Banner tone="bad">{t("wl.error.text")}</Banner>;
  if (flow.step === "config") {
    return (
      <ConfigStep
        walletIds={props.start.walletIds ?? null}
        form={props.form}
        onChange={props.setForm}
      />
    );
  }
  const head = <BatchHead request={flow.request} />;
  if (flow.step === "preview")
    return (
      <>
        {head}
        {flow.preview ? <PreviewBody preview={flow.preview} /> : null}
      </>
    );
  if (flow.step === "dryrun")
    return (
      <>
        {head}
        {flow.dry ? <DryRunBody dry={flow.dry} /> : null}
      </>
    );
  return (
    <>
      {head}
      {flow.state ? <QueueBody state={flow.state} /> : null}
    </>
  );
}

function Batch(props: { service: BatchService; start: BatchStart }) {
  const { t } = useT();
  const flow = useBatch(props.service, props.start);
  const [form, setForm] = useState(() => firstForm(props.start.amount));
  const fade = useScrollFade(flow.state ?? flow.dry ?? flow.preview ?? flow.step);
  const steps = stepStates(flow.step).map(({ step, state }) => ({
    label: t(`wl.batch.step.${step}`),
    state,
  }));
  const token = form.token;
  const onPreview = token
    ? () => flow.toPreview(requestOf(form, props.start.walletIds ?? null, token))
    : null;
  const confirming = flow.confirm;
  const preview = flow.dry?.preview ?? flow.state?.preview;
  const failing = flow.dry?.rows.filter((row) => row.error !== null).length ?? 0;
  return (
    <section className={cls(styles.card)}>
      <Steps label={t("wl.batch.title")} steps={steps} />
      <div ref={fade.ref} onScroll={fade.check} className={cls(styles.body)}>
        <Body flow={flow} start={props.start} form={form} setForm={setForm} />
      </div>
      <div className={cls(styles.foot)}>
        <BatchFoot flow={flow} fromDialog={props.start.step === "preview"} onPreview={onPreview} />
      </div>
      {confirming && preview ? (
        <BatchConfirm
          count={confirming.count}
          preview={preview}
          limit={flow.request?.limits.maxUsd ?? "5000"}
          failing={confirming.resume ? 0 : failing}
          onSend={flow.send}
          onClose={flow.closeConfirm}
          {...(props.start.confirm ? { autoFocus: false } : {})}
        />
      ) : null}
    </section>
  );
}
