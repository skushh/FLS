import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner, Field } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { filesKey } from "@/features/files/types";
import { useLocations, usePlaceNames } from "@/features/locations/types";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import type { ReturnCondition } from "@shared/domain";
import { CONDITION_LABELS, dayText, dueText, loansKey, type Loan } from "./types";

type Props = {
  loan: Pick<Loan, "id" | "loanNo" | "dueDate" | "overdue" | "daysOverdue" | "borrower">;
  fileCode: string;
  fileTitle: string;
  /** Where the binder lives; it goes back there unless another place is chosen. */
  homePath: string | null;
  onClose: () => void;
};

/** Receive a borrowed binder back, in a pop-up. */
export function ReturnDialog({ loan, fileCode, fileTitle, homePath, onClose }: Props) {
  const queryClient = useQueryClient();
  const { data: places = [] } = useLocations(false);
  const [condition, setCondition] = useState<ReturnCondition>("GOOD");
  const [locationId, setLocationId] = useState<number | null>(null);
  const [remarks, setRemarks] = useState("");

  const receive = useMutation({
    mutationFn: () => api.post(`/loans/${loan.id}/return`, { condition, locationId, remarks: remarks.trim() || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: filesKey });
      await queryClient.invalidateQueries({ queryKey: loansKey });
      await queryClient.invalidateQueries({ queryKey: ["locations"] });
      onClose();
    },
  });
  const errs = receive.error ? formErrors(receive.error) : null;
  const fe = errs?.fields ?? {};
  const needsNote = condition !== "GOOD";
  const names = usePlaceNames();
  const options = places
    .filter((l) => l.canHoldFiles && !l.archivedAt)
    .map((l) => ({ value: l.id, label: names.full(l.path), hint: l.capacity != null ? `${l.fileCount} of ${l.capacity} binders` : undefined }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const target = locationId ? options.find((o) => o.value === locationId)?.label : homePath ? names.full(homePath) : null;

  return (
    <Dialog
      visible
      onClose={onClose}
      width={560}
      title={`Receive ${fileCode}`}
      subtitle={fileTitle}
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
          <Button
            label="Receive binder"
            icon="receive"
            onPress={() => receive.mutate()}
            loading={receive.isPending}
            disabled={needsNote && !remarks.trim()}
            confirm={{ title: "Receive this binder?", message: `${fileCode} becomes available again${target ? ` at ${target}` : ""}.` }}
          />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}
      {loan.overdue && <Banner tone="warning" icon="clock" message={`It was due on ${dayText(loan.dueDate)} (${dueText(loan)}).`} />}
      {loan.borrower && <Field label="Borrowed by" value={`${loan.borrower.fullName} · ${loan.borrower.employeeNo}`} />}

      <Select<ReturnCondition>
        label="Condition"
        required
        value={condition}
        options={(Object.keys(CONDITION_LABELS) as ReturnCondition[]).map((c) => ({ value: c, label: CONDITION_LABELS[c] }))}
        onChange={(v) => setCondition(v ?? "GOOD")}
      />
      <Select
        label="Put it back at"
        value={locationId}
        options={options}
        placeholder={homePath ? `Its own place: ${names.full(homePath)}` : "Its own place"}
        clearable
        onChange={setLocationId}
        error={fe.locationId}
      />
      <TextField
        label={needsNote ? "What is damaged or missing?" : "Note"}
        required={needsNote}
        multiline
        value={remarks}
        onChangeText={setRemarks}
        placeholder={needsNote ? "Saved in the binder's history" : "Optional"}
        error={fe.remarks}
      />
    </Dialog>
  );
}
