import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Banner, Field } from "@/components/ui/feedback";
import { Select, type Option } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { inheritedFields, useCategories, type Category, type CategoryField } from "@/features/categories/types";
import { useLocations, usePlaceNames } from "@/features/locations/types";
import { useSubOffices } from "@/features/org/queries";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { colors, font, spacing } from "@/theme/tokens";
import { filesKey, MONTHS, type DivisionScope, type FileDetail } from "./types";

type Props =
  | { mode: "create"; createScope: DivisionScope; onClose: () => void }
  | { mode: "edit"; file: FileDetail; onClose: () => void };

type Form = {
  categoryId: number | null;
  subOfficeId: number | null;
  periodYear: string;
  periodMonth: number | null;
  documentDate: string;
  coverageFrom: string;
  coverageTo: string;
  volumeNo: string;
  title: string;
  description: string;
  dateReceived: string;
  locationId: number | null;
  remarks: string;
  metadata: Record<string, string | boolean>;
};

const str = (v: unknown) => (v == null ? "" : String(v));

function initialForm(props: Props): Form {
  if (props.mode === "edit") {
    const f = props.file;
    return {
      categoryId: f.categoryId,
      subOfficeId: f.subOfficeId,
      periodYear: str(f.periodYear),
      periodMonth: f.periodMonth,
      documentDate: str(f.documentDate),
      coverageFrom: str(f.coverageFrom),
      coverageTo: str(f.coverageTo),
      volumeNo: String(f.volumeNo),
      title: f.title,
      description: str(f.description),
      dateReceived: str(f.dateReceived),
      locationId: f.locationId,
      remarks: str(f.remarks),
      metadata: Object.fromEntries(Object.entries(f.metadata ?? {}).map(([k, v]) => [k, typeof v === "boolean" ? v : str(v)])),
    };
  }
  return {
    categoryId: null,
    subOfficeId: null,
    periodYear: String(new Date().getFullYear()),
    periodMonth: null,
    documentDate: "",
    coverageFrom: "",
    coverageTo: "",
    volumeNo: "1",
    title: "",
    description: "",
    dateReceived: "",
    locationId: null,
    remarks: "",
    metadata: {},
  };
}

/** Full category name, root first: "Check Vouchers › Regular". */
function labelOf(cat: Category, byId: Map<number, Category>) {
  const names = [cat.name];
  let p = cat.parentId ? byId.get(cat.parentId) : undefined;
  while (p) {
    names.unshift(p.name);
    p = p.parentId ? byId.get(p.parentId) : undefined;
  }
  return names.join(" › ");
}

/** One extra field defined on the category. */
function MetaInput({ field, value, error, onChange }: { field: CategoryField; value: string | boolean | undefined; error?: string; onChange: (v: string | boolean) => void }) {
  if (field.fieldType === "BOOLEAN") {
    return <Checkbox label={field.label} checked={value === true} onChange={onChange} error={error} />;
  }
  if (field.fieldType === "SELECT") {
    return (
      <Select
        label={field.label}
        required={field.isRequired}
        value={typeof value === "string" && value ? value : null}
        options={(field.options?.choices ?? []).map((c) => ({ value: c, label: c }))}
        onChange={(v) => onChange(v ?? "")}
        clearable={!field.isRequired}
        error={error}
      />
    );
  }
  const range = field.fieldType === "NUMBER" && field.options ? [field.options.min != null ? `from ${field.options.min}` : null, field.options.max != null ? `up to ${field.options.max}` : null].filter(Boolean).join(" ") : "";
  return (
    <TextField
      label={field.label}
      required={field.isRequired}
      value={typeof value === "string" ? value : ""}
      onChangeText={onChange}
      keyboardType={field.fieldType === "NUMBER" ? "decimal-pad" : "default"}
      placeholder={field.fieldType === "DATE" ? "YYYY-MM-DD" : undefined}
      hint={range ? `A number ${range}.` : undefined}
      error={error}
    />
  );
}

/** One titled part of the form. */
function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle && <Text style={styles.sectionSub}>{subtitle}</Text>}
      </View>
      {children}
    </View>
  );
}

/** Register a binder, or edit one, in a pop-up. The category and location cannot change here. */
export function FileFormDialog(props: Props) {
  const queryClient = useQueryClient();
  const editing = props.mode === "edit" ? props.file : null;
  const [form, setForm] = useState<Form>(() => initialForm(props));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const { data: allCategories = [] } = useCategories(false);
  const { data: subOffices = [] } = useSubOffices();
  const locations = useLocations(false);

  const byId = useMemo(() => new Map(allCategories.map((c) => [c.id, c])), [allCategories]);
  const scope = props.mode === "create" ? props.createScope : "ALL";
  const categoryOptions: Option<number>[] = useMemo(() => {
    const allowed = allCategories.filter((c) => scope === "ALL" || scope.includes(c.divisionId));
    const divisions = new Set(allowed.map((c) => c.divisionId));
    return allowed
      .map((c) => ({ value: c.id, label: labelOf(c, byId), hint: divisions.size > 1 ? c.divisionName : c.code }))
      .sort((a, b) => (a.hint ?? "").localeCompare(b.hint ?? "") || a.label.localeCompare(b.label));
  }, [allCategories, byId, scope]);

  const category = form.categoryId ? byId.get(form.categoryId) : undefined;
  const granularity = editing?.category.periodGranularity ?? category?.periodGranularity ?? "NONE";
  const requiresSub = editing?.category.requiresSubOffice ?? category?.requiresSubOffice ?? false;
  const fields: CategoryField[] = editing
    ? editing.fields.filter((f) => !f.archived).map((f) => ({ ...f, sortOrder: 0, archivedAt: null }))
    : category
      ? [...inheritedFields(category, allCategories), ...category.fields.filter((f) => !f.archivedAt)]
      : [];

  const place = usePlaceNames();
  const placeOptions: Option<number>[] = (locations.data ?? [])
    .filter((l) => l.canHoldFiles && !l.archivedAt)
    .map((l) => ({
      value: l.id,
      label: place.full(l.path),
      hint: l.capacity != null ? `${l.fileCount} of ${l.capacity} binders` : undefined,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

  const subName = subOffices.find((s) => s.id === form.subOfficeId)?.code ?? null;
  const vol = Number(form.volumeNo) || 1;
  const periodPreview =
    granularity === "MONTH" && form.periodMonth && form.periodYear
      ? `${MONTHS[form.periodMonth - 1]} ${form.periodYear}`
      : granularity === "YEAR" && form.periodYear
        ? form.periodYear
        : granularity === "DAY"
          ? form.documentDate
          : "";
  const suggestedTitle = category ? [labelOf(category, byId), subName, periodPreview, vol > 1 ? `Vol. ${vol}` : null].filter(Boolean).join(" · ") : "";

  const body = () => {
    const num = (s: string) => (s.trim() ? Number(s) : null);
    const metadata = Object.fromEntries(fields.map((f) => [f.fieldKey, form.metadata[f.fieldKey] ?? null]));
    const common = {
      subOfficeId: form.subOfficeId,
      periodYear: granularity === "MONTH" || granularity === "YEAR" ? num(form.periodYear) : null,
      periodMonth: granularity === "MONTH" ? form.periodMonth : null,
      documentDate: granularity === "DAY" ? form.documentDate.trim() || null : null,
      coverageFrom: form.coverageFrom.trim() || null,
      coverageTo: form.coverageTo.trim() || null,
      volumeNo: vol,
      description: form.description.trim() || null,
      dateReceived: form.dateReceived.trim() || null,
      remarks: form.remarks.trim() || null,
      metadata,
    };
    return editing
      ? { ...common, version: editing.version, title: form.title }
      : { ...common, categoryId: form.categoryId ?? 0, locationId: form.locationId ?? 0, title: form.title.trim() || null };
  };

  const save = useMutation({
    mutationFn: () =>
      editing ? api.patch<{ ok: true }>(`/files/${editing.id}`, body()).then(() => ({ id: editing.id })) : api.post<{ id: number; fileCode: string }>("/files", body()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: filesKey });
      await queryClient.invalidateQueries({ queryKey: ["locations"] });
      props.onClose();
    },
  });
  const errs = save.error ? formErrors(save.error) : null;
  const fe = errs?.fields ?? {};

  const chosen = placeOptions.find((o) => o.value === form.locationId);
  const confirmMessage = editing
    ? "The change is saved in this binder's history."
    : `${form.title.trim() || suggestedTitle || "This binder"} will be registered${chosen ? ` at ${chosen.label}` : ""}. A file code is assigned when you confirm.`;

  return (
    <Dialog
      visible
      onClose={props.onClose}
      width={760}
      title={editing ? `Edit ${editing.fileCode}` : "Register a binder"}
      subtitle={editing ? editing.title : "Record a physical binder: what it holds, the period it covers and where it is kept."}
      footer={
        <>
          <Text style={styles.note}>Fields marked * are required.</Text>
          <Button label="Cancel" variant="secondary" onPress={props.onClose} />
          <Button
            label={editing ? "Save changes" : "Register binder"}
            icon={editing ? "check" : "plus"}
            onPress={() => save.mutate()}
            loading={save.isPending}
            disabled={!editing && !form.categoryId}
            confirm={{ title: editing ? "Save changes to this binder?" : "Register this binder?", message: confirmMessage }}
          />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}

      <Section title="What binder is this?" subtitle={editing ? "The category is fixed once registered: the file code was built from it." : "The category decides which period and details are asked for."}>
        {editing ? (
          <View style={styles.facts}>
            <Field label="Category" value={editing.categoryLabel} />
            <Field label="Division" value={editing.divisionName} />
            <Field label="File code" value={editing.fileCode} />
          </View>
        ) : (
          <Select
            label="Category"
            required
            value={form.categoryId}
            options={categoryOptions}
            placeholder="Choose a category"
            onChange={(v) => setForm((f) => ({ ...f, categoryId: v, metadata: {} }))}
            error={fe.categoryId}
          />
        )}

        {(category || editing) && (
          <>
            <View style={styles.row}>
              {granularity === "MONTH" && (
                <View style={styles.col}>
                  <Select
                    label="Month"
                    required
                    value={form.periodMonth}
                    options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))}
                    placeholder="Choose the month"
                    onChange={(v) => set("periodMonth", v)}
                    error={fe.periodMonth}
                  />
                </View>
              )}
              {(granularity === "MONTH" || granularity === "YEAR") && (
                <View style={styles.colSmall}>
                  <TextField label="Year" required keyboardType="number-pad" value={form.periodYear} maxLength={4}
                    onChangeText={(v) => set("periodYear", v.replace(/[^0-9]/g, ""))} error={fe.periodYear} />
                </View>
              )}
              {granularity === "DAY" && (
                <View style={styles.col}>
                  <TextField label="Date" required placeholder="YYYY-MM-DD" value={form.documentDate} onChangeText={(v) => set("documentDate", v)} error={fe.documentDate} />
                </View>
              )}
              <View style={styles.colSmall}>
                <TextField label="Volume" keyboardType="number-pad" value={form.volumeNo} maxLength={3}
                  onChangeText={(v) => set("volumeNo", v.replace(/[^0-9]/g, ""))} hint="2, 3… when one period fills more than one binder." error={fe.volumeNo} />
              </View>
            </View>

            <Select
              label={requiresSub ? "Sub-office" : "Sub-office (optional)"}
              required={requiresSub}
              value={form.subOfficeId}
              options={subOffices.filter((s) => s.isActive || s.id === form.subOfficeId).map((s) => ({ value: s.id, label: s.name, hint: s.code }))}
              placeholder="Choose the sub-office"
              clearable={!requiresSub}
              onChange={(v) => set("subOfficeId", v)}
              error={fe.subOfficeId}
            />

            {granularity === "NONE" && (
              <View style={styles.row}>
                <View style={styles.col}>
                  <TextField label="Covers from" placeholder="YYYY-MM-DD" value={form.coverageFrom} onChangeText={(v) => set("coverageFrom", v)} error={fe.coverageFrom} />
                </View>
                <View style={styles.col}>
                  <TextField label="Covers to" placeholder="YYYY-MM-DD" value={form.coverageTo} onChangeText={(v) => set("coverageTo", v)} error={fe.coverageTo} />
                </View>
              </View>
            )}

            <TextField
              label="Title"
              required={!!editing}
              value={form.title}
              onChangeText={(v) => set("title", v)}
              placeholder={suggestedTitle || "Title on the binder's spine"}
              hint={editing ? undefined : "Leave empty to use the suggested title shown."}
              error={fe.title}
            />
          </>
        )}
      </Section>

      {fields.length > 0 && (
        <Section title="Details for this category" subtitle="Set up by the Administrator under Categories.">
          {fields.map((f) => (
            <MetaInput key={f.fieldKey} field={f} value={form.metadata[f.fieldKey]} error={fe[`metadata.${f.fieldKey}`]}
              onChange={(v) => setForm((s) => ({ ...s, metadata: { ...s.metadata, [f.fieldKey]: v } }))} />
          ))}
        </Section>
      )}

      <Section title="Where it is kept" subtitle={editing ? "Moving a binder is done with a transfer, so its history stays complete." : "Only cabinets, shelves, boxes and folders hold binders."}>
        {editing ? (
          <Field label="Current location" value={place.full(editing.locationPath)} />
        ) : placeOptions.length || locations.isPending ? (
          <Select label="Storage location" required value={form.locationId} options={placeOptions} placeholder="Choose a cabinet, shelf, box or folder"
            onChange={(v) => set("locationId", v)} error={fe.locationId} />
        ) : (
          <Banner tone="warning" message="No place can hold binders yet. Rooms only contain other locations; binders go on a shelf or row (or in a cabinet, box or folder). Ask the Administrator to add a shelf inside a room under Storage Locations." />
        )}
        <View style={styles.row}>
          <View style={styles.col}>
            <TextField label="Date received" placeholder="YYYY-MM-DD" value={form.dateReceived} onChangeText={(v) => set("dateReceived", v)} error={fe.dateReceived} />
          </View>
        </View>
        <TextField label="Description" multiline value={form.description} onChangeText={(v) => set("description", v)} placeholder="Optional. What is inside, e.g. check numbers covered." error={fe.description} />
        <TextField label="Remarks" multiline value={form.remarks} onChangeText={(v) => set("remarks", v)} placeholder="Optional. e.g. condition of the binder" error={fe.remarks} />
      </Section>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.lg, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.divider },
  sectionTitle: { fontSize: font.size.md, fontWeight: "700", color: colors.ink },
  sectionSub: { fontSize: font.size.sm, color: colors.muted, marginTop: 2 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  col: { flexBasis: 220, flexGrow: 2 },
  colSmall: { flexBasis: 120, flexGrow: 1 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xl, padding: spacing.lg, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  note: { marginRight: "auto", alignSelf: "center", fontSize: font.size.sm, color: colors.muted },
});
