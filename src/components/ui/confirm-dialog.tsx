import { useState, type ReactNode } from "react";
import { Text } from "@/components/ui/text";

import { colors, font } from "@/theme/tokens";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Banner } from "./feedback";
import { TextField } from "./text-field";

type Props = {
  visible: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Ask for a reason that is saved in the audit log. */
  withRemarks?: boolean;
  /** The reason must be filled in before confirming. */
  remarksRequired?: boolean;
  remarksLabel?: string;
  onConfirm: (remarks: string) => Promise<unknown> | void;
  onClose: () => void;
};

/** In-app confirmation (browser confirm() is not used anywhere). */
export function ConfirmDialog({ visible, title, message, confirmLabel, danger, withRemarks, remarksRequired, remarksLabel, onConfirm, onClose }: Props) {
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      await onConfirm(remarks.trim());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      visible={visible}
      title={title}
      onClose={onClose}
      width={460}
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} disabled={busy} />
          <Button label={confirmLabel} variant={danger ? "danger" : "primary"} onPress={run} loading={busy} disabled={withRemarks && remarksRequired && !remarks.trim()} />
        </>
      }
    >
      {typeof message === "string" ? <Text style={{ color: colors.text, fontSize: font.size.md, lineHeight: 21 }}>{message}</Text> : message}
      {withRemarks && (
        <TextField label={remarksLabel ?? "Reason (saved in the audit log)"} required={remarksRequired} value={remarks} onChangeText={setRemarks} multiline />
      )}
      {!!error && <Banner message={error} />}
    </Dialog>
  );
}
