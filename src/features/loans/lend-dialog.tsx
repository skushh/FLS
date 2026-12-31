import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { filesKey, type FileDetail } from "@/features/files/types";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { addDays, dayText, loansKey, useLoanRules, type Borrower } from "./types";

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Finds the borrower by name or employee number. Shows nothing else about them. */
function BorrowerPicker({ value, onChange, error }: { value: Borrower | null; onChange: (b: Borrower | null) => void; error?: string }) {
  const [q, setQ] = useState("");
  const term = useDebounced(q.trim());
  const results = useQuery({
    queryKey: [...loansKey, "borrowers", term],
    queryFn: () => api.get<{ items: Borrower[] }>("/loans/borrowers", { q: term }),
    enabled: term.length >= 2 && !value,
  });

  if (value) {
    return (
      <View style={styles.fieldGap}>
        <Text style={styles.label}>Borrower *</Text>
        <View style={styles.chosen}>
          <Icon name="user" size={18} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.chosenName}>{value.fullName}</Text>
            <Text style={styles.chosenNo}>Employee no. {value.employeeNo}</Text>
          </View>
          <Button label="Change" size="sm" variant="ghost" onPress={() => onChange(null)} />
        </View>
      </View>
    );
  }

  const items = results.data?.items ?? [];
  return (
    <View style={styles.fieldGap}>
      <TextField
        label="Borrower"
        required
        icon="search"
        placeholder="Type the employee's name or employee number"
        value={q}
        onChangeText={setQ}
        autoCapitalize="words"
        error={error}
        hint={term.length < 2 ? "Any CAGELCO II employee. Type at least 2 letters." : undefined}
      />
      {term.length >= 2 && (
        <View style={styles.results}>
          {results.isPending ? (
            <Text style={styles.muted}>Searching…</Text>
          ) : items.length === 0 ? (
            <Text style={styles.muted}>No active employee matches “{term}”. Ask the Administrator to add them to the employee list.</Text>
          ) : (
            items.map((b) => (
              <Pressable key={b.id} onPress={() => onChange(b)} style={({ hovered }: { hovered?: boolean }) => [styles.result, hovered && styles.resultHover]} accessibilityRole="button">
                <Text style={styles.resultName}>{b.fullName}</Text>
                <Text style={styles.resultNo}>{b.employeeNo}</Text>
              </Pressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}

/** Lend a binder to an employee, in a pop-up. Due in 5 days unless changed. */
export function LendDialog({ file, onClose }: { file: FileDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const rules = useLoanRules();
  const [borrower, setBorrower] = useState<Borrower | null>(null);
  // Untouched (null) means the default: today plus the office's usual loan period.
  const [dueInput, setDueDate] = useState<string | null>(null);
  const [purpose, setPurpose] = useState("");
  const [remarks, setRemarks] = useState("");

  const dueDate = dueInput ?? rules.data?.defaultDueDate ?? "";

  const lend = useMutation({
    mutationFn: () => api.post<{ id: number; loanNo: string }>("/loans", { fileId: file.id, borrowerEmployeeId: borrower?.id ?? 0, dueDate: dueDate.trim(), purpose, remarks: remarks.trim() || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: filesKey });
      await queryClient.invalidateQueries({ queryKey: loansKey });
      onClose();
    },
  });
  const errs = lend.error ? formErrors(lend.error) : null;
  const fe = errs?.fields ?? {};
  const r = rules.data;
  const quick = r ? [r.defaultDays, 1, 3, 7, 14].filter((d, i, a) => d <= r.maxDays && a.indexOf(d) === i) : [];

  return (
    <Dialog
      visible
      onClose={onClose}
      width={600}
      title={`Lend ${file.fileCode}`}
      subtitle={file.title}
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
          <Button
            label="Lend binder"
            icon="lend"
            onPress={() => lend.mutate()}
            loading={lend.isPending}
            disabled={!borrower || !purpose.trim() || !dueDate.trim()}
            confirm={{
              title: "Lend this binder?",
              message: `${file.fileCode} will be marked as borrowed by ${borrower?.fullName ?? "the borrower"}, due back on ${dayText(dueDate.trim())}.`,
            }}
          />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}
      <BorrowerPicker value={borrower} onChange={setBorrower} error={fe.borrowerEmployeeId} />

      <View style={styles.fieldGap}>
        <TextField
          label="Due back on"
          required
          placeholder="YYYY-MM-DD"
          value={dueDate}
          onChangeText={setDueDate}
          error={fe.dueDate}
          hint={r ? `${dayText(dueDate.trim()) !== "—" && /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim()) ? `${dayText(dueDate.trim())}. ` : ""}Normally ${r.defaultDays} days; at most ${r.maxDays} days.` : undefined}
        />
        {r && (
          <View style={styles.quick}>
            {quick.map((d) => {
              const date = addDays(r.today, d);
              const on = date === dueDate.trim();
              return (
                <Pressable key={d} onPress={() => setDueDate(date)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{d === 1 ? "1 day" : `${d} days`}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <TextField label="Purpose" required value={purpose} onChangeText={setPurpose} placeholder="e.g. Audit of March disbursements" maxLength={255} error={fe.purpose} />
      <TextField label="Note" multiline value={remarks} onChangeText={setRemarks} placeholder="Optional. e.g. condition when released" error={fe.remarks} />
      <Banner tone="info" icon="lock" message="Only the Administrator and the FRSD Head can see who borrowed a binder. Other staff see only that it is out and when it is due." />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  fieldGap: { gap: spacing.sm },
  label: { fontSize: font.size.sm, fontWeight: "600", color: colors.text },
  muted: { fontSize: font.size.sm, color: colors.muted, padding: spacing.md },
  chosen: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt },
  chosenName: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  chosenNo: { fontSize: font.size.sm, color: colors.muted },
  results: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surface },
  result: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  resultHover: { backgroundColor: colors.surfaceAlt },
  resultName: { fontSize: font.size.md, color: colors.ink, fontWeight: "500" },
  resultNo: { fontSize: font.size.sm, color: colors.muted },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { paddingVertical: 6, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  chipText: { fontSize: font.size.sm, color: colors.text },
  chipTextOn: { color: colors.primary, fontWeight: "600" },
});
