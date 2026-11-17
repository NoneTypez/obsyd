import { useId, useState } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { Button } from "./Button";
import { Dialog, DialogClose, type OpenProps } from "./Dialog";
import { TextField } from "./TextField";

export interface TypedConfirmProps extends OpenProps {
  title: string;
  body: string;
  /** The label of the field: what to type. */
  prompt: string;
  /** The word or number that has to be typed exactly. */
  expected: string;
  /** The destructive action. */
  action: string;
  onConfirm: () => void;
  autoFocus?: boolean;
  /** What the field holds when the dialog opens (the reference shows the word already typed). */
  initialValue?: string;
}

/** A heavy confirmation: the destructive button opens only when `expected` is typed exactly (05-Interactions). */
export function TypedConfirmDialog(props: TypedConfirmProps) {
  const { t } = useT();
  const id = useId();
  const [typed, setTyped] = useState(props.initialValue ?? "");
  const matches = typed === props.expected;
  return (
    <Dialog
      {...props}
      tone="danger"
      icon="alert"
      footer={
        <>
          <DialogClose>
            <Button kind="ghost">{t("common.button.cancel")}</Button>
          </DialogClose>
          <DialogClose>
            <Button kind="danger" disabled={!matches} onClick={props.onConfirm}>
              {props.action}
            </Button>
          </DialogClose>
        </>
      }
    >
      <TextField
        id={id}
        label={props.prompt}
        mono
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        data-typed={props.expected}
      />
    </Dialog>
  );
}
