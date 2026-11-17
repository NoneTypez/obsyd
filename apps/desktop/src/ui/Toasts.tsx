import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { Button } from "./Button";
import { cls } from "./cls";
import { Icon, type IconName } from "./Icon";
import styles from "./Toasts.module.css";

export type ToastKind = "success" | "error" | "warning" | "info";

export interface ToastData {
  kind: ToastKind;
  title: string;
  text: string;
  /** Defaults by kind; a finished or failed run shows the runs icon. */
  icon?: IconName;
}

const ICONS: Record<ToastKind, IconName> = {
  success: "check",
  error: "alert",
  warning: "alert",
  info: "runs",
};

/** One toast: a status message that never takes the focus, closed by its button. */
export function Toast(props: ToastData & { onClose: () => void }) {
  const { t } = useT();
  return (
    <div role="status" className={cls(styles.toast)} data-kind={props.kind}>
      <Icon name={props.icon ?? ICONS[props.kind]} className={styles.kindIcon} />
      <div>
        <p className={cls(styles.title)}>{props.title}</p>
        <p className={cls(styles.text)}>{props.text}</p>
      </div>
      <Button
        kind="ghost"
        iconOnly
        icon="x"
        aria-label={t("common.button.close")}
        onClick={props.onClose}
      />
    </div>
  );
}

/** The stack of toasts in the corner over the status bar. */
export function ToastStack(props: { children: ReactNode }) {
  return <div className={cls(styles.toasts)}>{props.children}</div>;
}

interface Shown extends ToastData {
  key: number;
}

interface ToastApi {
  show: (toast: ToastData) => void;
}

const ToastContext = createContext<ToastApi>({ show: () => undefined });

/** Shows the toasts of the application; `useToasts().show(...)` adds one. */
export function ToastProvider(props: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown[]>([]);
  const [next, setNext] = useState(1);
  const show = useCallback(
    (toast: ToastData) => {
      setShown((list) => [...list, { ...toast, key: next }]);
      setNext((key) => key + 1);
    },
    [next],
  );
  const api = useMemo(() => ({ show }), [show]);
  const close = (key: number) => setShown((list) => list.filter((toast) => toast.key !== key));
  return (
    <ToastContext.Provider value={api}>
      {props.children}
      {shown.length > 0 ? (
        <ToastStack>
          {shown.map(({ key, ...toast }) => (
            <Toast key={key} {...toast} onClose={() => close(key)} />
          ))}
        </ToastStack>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToasts(): ToastApi {
  return useContext(ToastContext);
}
