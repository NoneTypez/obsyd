import { useId } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import type { ProxiesService } from "../../core/proxies-service";
import { useService } from "../../core/services";
import { Banner } from "../Banner";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { PasswordField } from "../PasswordField";
import { SelectMenu } from "../SelectMenu";
import { TextField } from "../TextField";
import styles from "./Proxy.module.css";
import {
  fieldOf,
  PROXY_SCHEMES,
  type ProxyFields,
  type ProxyStart,
  shownPassword,
} from "./proxy-form";
import { type ProxyEditing, useNewProxy } from "./use-new-proxy";

export interface NewProxyDialogProps {
  /** The profile the saved proxy is for; `null` stores it for no profile (settings, S03). */
  profileId: string | null;
  /** A reference state: the fields and the result to open with; the focus stays off the controls. */
  start?: ProxyStart | undefined;
  onClose: () => void;
  onSaved: (proxyId: string) => void;
  /** «Edit proxy» of the settings (S03): the stored proxy and its fields; the save keeps its profiles. */
  edit?: ProxyEditing | undefined;
}

/**
 * «New proxy» (PR-09, P05, ADR 0072): scheme, host, port, login and password; «Check and save» lets the core check
 * the proxy through the sidecar, «Save proxy» stores the one that worked. The profile page opens it; the settings
 * screen opens it too, and with `edit` it is «Edit proxy» (S03). Without the `proxies` service it shows nothing.
 */
export function NewProxyDialog(props: NewProxyDialogProps) {
  const service = useService("proxies");
  return service ? <Connected {...props} service={service} /> : null;
}

const TEXT_FIELDS: { name: "host" | "port" | "login"; label: string }[] = [
  { name: "host", label: "pr.px.host" },
  { name: "port", label: "pr.px.port" },
  { name: "login", label: "pr.px.login" },
];

function Result(props: { phase: ReturnType<typeof useNewProxy>["phase"] }) {
  const { t } = useT();
  const { phase } = props;
  if (phase.kind === "ok") {
    return <Banner tone="ok">{t("pr.px.result.ok", { ms: phase.replyMs })}</Banner>;
  }
  if (phase.kind === "failed") return <Banner tone="bad">{t("pr.px.result.fail")}</Banner>;
  if (phase.kind === "refused" && fieldOf(phase.error) === null) {
    return <Banner tone="bad">{t("pr.error.text")}</Banner>;
  }
  return null;
}

type Flow = ReturnType<typeof useNewProxy>;

/** The five fields; a refused one is marked, every one is off while the core works. */
function Fields(props: { id: string; flow: Flow }) {
  const { t } = useT();
  const { id, flow } = props;
  const { phase, busy, fields } = flow;
  const wrong = phase.kind === "refused" ? fieldOf(phase.error) : null;
  const field = (name: Exclude<keyof ProxyFields, "kept">) => ({
    id: `${id}-${name}`,
    value: fields[name],
    disabled: busy,
    invalid: wrong === name,
    onChange: (event: { target: { value: string } }) => flow.edit(name, event.target.value),
  });
  return (
    <form
      id={id}
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        flow.submit();
      }}
    >
      <SelectMenu
        id={`${id}-scheme`}
        label={t("pr.px.scheme")}
        value={fields.scheme}
        options={PROXY_SCHEMES.map((s) => ({ value: s, label: s }))}
        onChange={(scheme) => flow.edit("scheme", scheme)}
        disabled={busy}
      />
      {TEXT_FIELDS.map((f) => (
        <TextField key={f.name} label={t(f.label)} mono {...field(f.name)} />
      ))}
      <PasswordField
        label={t("pr.px.password")}
        {...field("password")}
        value={shownPassword(fields)}
      />
    </form>
  );
}

function Connected(props: NewProxyDialogProps & { service: ProxiesService }) {
  const { t } = useT();
  const id = useId();
  const flow = useNewProxy(props.service, props.profileId, props.start, props.onSaved, props.edit);
  const { phase, busy } = flow;
  const cancel = () => {
    flow.forget();
    props.onClose();
  };
  const action =
    phase.kind === "checking"
      ? "pr.pxdlg.checking"
      : phase.kind === "ok"
        ? "pr.pxdlg.save"
        : "pr.pxdlg.check";
  return (
    <Dialog
      open
      // «Cancel» stays on while the core checks, as in the reference; a late working check is dropped by the hook.
      onOpenChange={(open) => !open && phase.kind !== "saving" && cancel()}
      size="md"
      icon="globe"
      title={t(props.edit ? "st.pxedit.title" : "pr.pxdlg.title")}
      body=""
      autoFocus={props.start === undefined}
      footer={
        <>
          <Button kind="ghost" onClick={cancel} disabled={phase.kind === "saving"}>
            {t("common.button.cancel")}
          </Button>
          <Button kind="primary" type="submit" form={id} disabled={!flow.ready} loading={busy}>
            {t(action)}
          </Button>
        </>
      }
    >
      <Fields id={id} flow={flow} />
      <Result phase={phase} />
    </Dialog>
  );
}
