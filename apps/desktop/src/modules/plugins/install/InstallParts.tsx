import { useT } from "../../../core/i18n/I18nProvider";
import type {
  CheckedPackage,
  PackageProblem,
  PluginFolderInfo,
} from "../../../core/plugins-service";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { KeyValue } from "../../../ui/KeyValue";
import { Pill } from "../../../ui/Pill";
import { Spinner } from "../../../ui/Spinner";
import styles from "./Install.module.css";
import { problemPlace, problemText } from "./problem-text";

// prototype plugins.js `REQ_ICON`
const REQUEST_ICON = {
  network: "wifi",
  browser: "layout",
  signing: "edit",
  exchange: "exchanges",
} as const;

/** The chosen folder and its files (prototype `.filerow`). */
export function FolderRow(props: { folder: PluginFolderInfo }) {
  const { plural } = useT();
  return (
    <div className={cls(styles.file)}>
      <Icon name="folder" />
      <span className={cls(styles.name)}>{props.folder.name}</span>
      <span className={cls(styles.muted)}>{plural("pl.inst.files", props.folder.files)}</span>
    </div>
  );
}

/** The three parts of the check; a still of the reference shows two done, otherwise all run until the answer. */
export function Checks(props: { done: number }) {
  const { t } = useT();
  return (
    <ul className={cls(styles.checks)}>
      {(["manifest", "hash", "requests"] as const).map((part, index) => {
        const done = index < props.done;
        return (
          <li key={part} className={cls(styles.check)} data-state={done ? "done" : "run"}>
            {done ? <Icon name="check" size="sm" /> : <Spinner />}
            <span>{t(`pl.inst.check.${part}`)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Every problem of a refused package: where it is and its catalog line (prototype `.rejects`). */
export function Problems(props: { problems: PackageProblem[]; folder: string; changed: boolean }) {
  const { t } = useT();
  return (
    <ul className={cls(styles.rejects)}>
      {props.changed ? (
        <li className={cls(styles.reject)}>
          <span className={cls(styles.place)}>{props.folder}</span>
          <span>{t("pl.inst.err.changed")}</span>
        </li>
      ) : null}
      {props.problems.map((problem, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the check's order is the identity of a problem
        <li key={index} className={cls(styles.reject)}>
          <span className={cls(styles.place)}>{problemPlace(problem, props.folder)}</span>
          <span>{problemText(t, problem)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The entered and the computed hash, whole (prototype `.kv.pl__cmp`). */
export function Hashes(props: { entered: string; computed: string }) {
  const { t } = useT();
  const value = (hash: string) => <span className={cls(styles.mono, styles.anywhere)}>{hash}</span>;
  return (
    <KeyValue
      rows={[
        { key: t("pl.inst.err.expected"), value: value(props.entered) },
        { key: t("pl.inst.err.computed"), value: value(props.computed) },
      ]}
    />
  );
}

/** What passed: the banner, the plugin and its version, the whole hash and what it asks for. */
export function Passed(props: { package: CheckedPackage }) {
  const { t } = useT();
  const pkg = props.package;
  const text = pkg.expected
    ? `${t("pl.inst.ok.manifest")}. ${t("pl.inst.ok.hash")}.`
    : `${t("pl.inst.ok.manifest")}.`;
  return (
    <>
      <Banner tone="ok" title={t("pl.inst.ok.title")}>
        {text}
      </Banner>
      <dl className={cls(styles.manifest)}>
        <div>
          <dt className={cls(styles.muted)}>{t("pl.col.plugin")}</dt>
          <dd className={cls(styles.mono)}>{`${pkg.name} v${pkg.version}`}</dd>
        </div>
        <div>
          <dt className={cls(styles.muted)}>{t("pl.inst.hash")}</dt>
          <dd className={cls(styles.mono, styles.hash)}>{pkg.hash}</dd>
        </div>
        <div>
          <dt className={cls(styles.muted)}>{t("pl.inst.requests")}</dt>
          <dd className={cls(styles.pills)}>
            {pkg.requests.map((request) => (
              <Pill key={request} kind="run" icon={REQUEST_ICON[request]}>
                {t(`pl.req.${request}`)}
              </Pill>
            ))}
          </dd>
        </div>
      </dl>
      {/* Q15 (PL03): the browser's profile folder is not encrypted by OBSYD. */}
      {pkg.requests.includes("browser") && (
        <Banner tone="caution">{t("pl.req.browser.disk")}</Banner>
      )}
    </>
  );
}
