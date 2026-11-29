import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginRequest, PluginRow } from "../../../core/plugins-service";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { Icon, type IconName } from "../../../ui/Icon";
import { Pill } from "../../../ui/Pill";
import styles from "./Page.module.css";
import { Panel } from "./Panel";

const ICONS: Record<PluginRequest, IconName> = {
  network: "wifi",
  browser: "layout",
  signing: "edit",
  exchange: "exchanges",
};

/** A task plugin is always told against network, browser and signing (prototype `reqRows`); the exchange shows
 * only when the manifest asks for it (PL07: balances and its own deposit address, ADR 0084). */
export function requestRows(requests: readonly PluginRequest[]): PluginRequest[] {
  const rows: PluginRequest[] = ["network", "browser", "signing"];
  return requests.includes("exchange") ? [...rows, "exchange"] : rows;
}

function RequestItem(props: { request: PluginRequest; asked: boolean }) {
  const { t } = useT();
  const { request, asked } = props;
  return (
    <li className={cls(styles.req, !asked && styles.off)}>
      <span className={cls(styles.reqico)}>
        <Icon name={ICONS[request]} />
      </span>
      <div className={cls(styles.reqtext)}>
        <p className={cls(styles.reqname)}>{t(`pl.req.${request}`)}</p>
        <p className={cls(styles.muted)}>{t(`pl.req.${request}.text`)}</p>
        {/* Q15 (PL03): the browser's profile folder is not encrypted by OBSYD. */}
        {asked && request === "browser" && (
          <p className={cls(styles.muted)}>{t("pl.req.browser.disk")}</p>
        )}
      </div>
      {asked ? (
        <Pill kind="run" icon="check">
          {t("pl.req.yes")}
        </Pill>
      ) : (
        <Pill>{t("pl.req.no")}</Pill>
      )}
    </li>
  );
}

/** «What it requests» (PL-02): the plugin never sees a key or a secret, then each request with what it means. */
export function RequestsPanel(props: { row: PluginRow }) {
  const { t } = useT();
  const { requests } = props.row;
  return (
    <Panel title={t("pl.req.title")} fit>
      <div className={cls(styles.safe)}>
        <Banner tone="ok" icon="shield" title={t("pl.req.safe.title")}>
          {t("pl.req.safe.text")}
        </Banner>
      </div>
      <ul className={cls(styles.reqs)}>
        {requestRows(requests).map((request) => (
          <RequestItem key={request} request={request} asked={requests.includes(request)} />
        ))}
      </ul>
    </Panel>
  );
}

/** «Manifest»: the fields the check accepted, the whole hash last. */
export function ManifestPanel(props: { row: PluginRow; entry: string }) {
  const { t } = useT();
  const { row } = props;
  const fields: [string, string][] = [
    ["id", row.key],
    ["version", row.version],
    ["description", row.description],
    ["entry", props.entry],
    ["requests", row.requests.join(", ")],
    ["hash", row.hash],
  ];
  return (
    <Panel title={t("pl.man.title")}>
      <dl className={cls(styles.man)}>
        {fields.map(([field, value]) => (
          <div key={field}>
            <dt className={cls(styles.mono, styles.muted)}>{field}</dt>
            <dd className={cls(styles.mono, field === "hash" && styles.hash)}>{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
