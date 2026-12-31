import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { PressState } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Banner } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { CATEGORY_FIELD_TYPES, PERIOD_GRANULARITIES, type CategoryFieldType, type PeriodGranularity } from "@shared/domain";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { categoriesKey, FIELD_TYPE_LABELS, inheritedFields, PERIOD_LABELS, type Category, type CategoryField } from "./types";

export type CategoryDialogTarget =
  | { mode: "create"; divisionId: number; divisionName: string; parent?: Category }
  | { mode: "edit"; category: Category };

/**
 * Create a category or subcategory, or edit one: its name, filing rules and
 * the extra fields asked for when a binder is registered.
 */
export function CategoryDialog({
  target,
  all,
  canManage,
  onClose,
  onAddSubcategory,
}: {
  target: CategoryDialogTarget;
  all: Category[];
  canManage: boolean;
  onClose: () => void;
  onAddSubcategory: (parent: Category) => void;
}) {
  const queryClient = useQueryClient();
  const editing = target.mode === "edit" ? target.category : null;
  const parent = target.mode === "create" ? target.parent : editing?.parentId ? all.find((c) => c.id === editing.parentId) : undefined;
  const archived = !!editing?.archivedAt;
  const readOnly = !canManage || archived;
  const locked = (editing?.fileCount ?? 0) > 0; // binders exist: code and filing rules are fixed

  const [form, setForm] = useState({
    code: editing?.code ?? "",
    name: editing?.name ?? "",
    description: editing?.description ?? "",
    periodGranularity: (editing?.periodGranularity ?? parent?.periodGranularity ?? "MONTH") as PeriodGranularity,
    requiresSubOffice: editing?.requiresSubOffice ?? parent?.requiresSubOffice ?? false,
  });
  const [confirm, setConfirm] = useState<"archive" | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: categoriesKey });

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, description: form.description.trim() || null };
      if (editing) {
        const { code, periodGranularity, requiresSubOffice, ...rest } = body;
        return api.patch(`/categories/${editing.id}`, locked ? rest : { ...rest, code, periodGranularity, requiresSubOffice });
      }
      const divisionId = target.mode === "create" ? target.divisionId : 0;
      return api.post("/categories", { ...body, divisionId, parentId: parent?.id ?? null });
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const restore = useMutation({
    mutationFn: () => api.post(`/categories/${editing!.id}/restore`, {}),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const errs = save.error ? formErrors(save.error) : restore.error ? formErrors(restore.error) : null;
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const divisionName = target.mode === "create" ? target.divisionName : target.category.divisionName;
  const title = editing ? editing.name : parent ? "New subcategory" : "New category";
  const subtitle = editing
    ? [divisionName, parent?.name, `${editing.fileCount} binder${editing.fileCount === 1 ? "" : "s"}`].filter(Boolean).join(" · ")
    : parent
      ? `Under ${parent.name} · ${divisionName}`
      : divisionName;

  const footer = readOnly ? (
    <>
      <Button label="Close" variant="secondary" onPress={onClose} />
      {archived && canManage && (
        <Button label="Restore category" icon="restore" onPress={() => restore.mutate()} loading={restore.isPending}
          confirm={{ title: `Restore ${editing?.name}?`, message: "New binders can use this category again." }} />
      )}
    </>
  ) : (
    <>
      {editing && <Button label="Archive…" variant="danger" icon="archive" onPress={() => setConfirm("archive")} />}
      {editing && <Button label="Add subcategory" variant="secondary" icon="plus" onPress={() => onAddSubcategory(editing)} />}
      <Button label="Cancel" variant="secondary" onPress={onClose} />
      <Button
        label={editing ? "Save changes" : "Create"}
        onPress={() => save.mutate()}
        loading={save.isPending}
        confirm={
          editing
            ? { title: "Save changes to this category?", message: "The changes apply to every binder filed here and are recorded in the audit log." }
            : { title: parent ? "Create this subcategory?" : "Create this category?", message: `"${form.name.trim() || "This category"}" will be added to ${parent ? parent.name : divisionName}.` }
        }
      />
    </>
  );

  return (
    <Dialog visible onClose={onClose} width={640} title={title} subtitle={subtitle} footer={footer}>
      {errs && <Banner message={errs.message} />}
      {archived && <Banner tone="warning" icon="archive" message="This category is archived. New binders cannot use it; existing binders keep it." />}
      {locked && !archived && canManage && (
        <Banner
          tone="info"
          icon="lock"
          message={`${editing!.fileCount} binder${editing!.fileCount === 1 ? " is" : "s are"} filed here, so the code, period and sub-office rule are locked. You can still rename it and change its fields.`}
        />
      )}

      <View style={styles.row}>
        <View style={styles.codeCol}>
          <TextField label="Code" required autoCapitalize="characters" value={form.code} onChangeText={(v) => set("code", v.toUpperCase())}
            placeholder="e.g. PR" editable={!readOnly && !locked} error={errs?.fields.code} />
        </View>
        <View style={styles.nameCol}>
          <TextField label="Name" required value={form.name} onChangeText={(v) => set("name", v)} placeholder="e.g. Purchase Requests"
            editable={!readOnly} error={errs?.fields.name} />
        </View>
      </View>
      <TextField label="Description" multiline value={form.description} onChangeText={(v) => set("description", v)}
        placeholder="Optional. What goes into these binders?" editable={!readOnly} error={errs?.fields.description} />
      <Select
        label="Binder period"
        value={form.periodGranularity}
        options={PERIOD_GRANULARITIES.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))}
        onChange={(v) => v && set("periodGranularity", v)}
        disabled={readOnly || locked}
        error={errs?.fields.periodGranularity}
      />
      <Checkbox
        label="Each binder belongs to a sub-office"
        hint="For reports kept per office, such as daily cash reports (Aparri, Gonzaga, Magapit…)."
        checked={form.requiresSubOffice}
        onChange={(v) => set("requiresSubOffice", v)}
        disabled={readOnly || locked}
        error={errs?.fields.requiresSubOffice}
      />

      {editing && <FieldsSection category={editing} all={all} readOnly={readOnly} />}
      {!editing && (
        <Text style={styles.note}>After creating it, open the category to add extra fields (for example a check number range).</Text>
      )}

      {confirm === "archive" && editing && (
        <ConfirmDialog
          visible
          title={`Archive ${editing.name}?`}
          message="New binders can no longer use this category. Binders already filed here keep it, and you can restore it later."
          confirmLabel="Archive category"
          danger
          withRemarks
          onConfirm={async (remarks) => {
            await api.post(`/categories/${editing.id}/archive`, { remarks: remarks || null });
            await refresh();
            onClose();
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Extra fields
// ---------------------------------------------------------------------------

type FieldDraft = { id?: number; label: string; fieldType: CategoryFieldType; isRequired: boolean; choices: string };

const draftOf = (f?: CategoryField): FieldDraft => ({
  id: f?.id,
  label: f?.label ?? "",
  fieldType: f?.fieldType ?? "TEXT",
  isRequired: f?.isRequired ?? false,
  choices: f?.options?.choices?.join(", ") ?? "",
});

function FieldsSection({ category, all, readOnly }: { category: Category; all: Category[]; readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<FieldDraft | null>(null);
  const [confirmField, setConfirmField] = useState<CategoryField | null>(null);
  const inherited = inheritedFields(category, all);
  const own = category.fields;
  const refresh = () => queryClient.invalidateQueries({ queryKey: categoriesKey });

  const saveField = useMutation({
    mutationFn: (d: FieldDraft) => {
      const options = d.fieldType === "SELECT" ? { choices: d.choices.split(",").map((s) => s.trim()).filter(Boolean) } : null;
      return d.id
        ? api.patch(`/categories/fields/${d.id}`, { label: d.label, isRequired: d.isRequired, ...(d.fieldType === "SELECT" ? { options } : {}) })
        : api.post(`/categories/${category.id}/fields`, { label: d.label, fieldType: d.fieldType, isRequired: d.isRequired, options });
    },
    onSuccess: async () => {
      setDraft(null);
      await refresh();
    },
  });
  const toggleArchive = useMutation({
    mutationFn: (f: CategoryField) => api.post(`/categories/fields/${f.id}/${f.archivedAt ? "restore" : "archive"}`, {}),
    onSuccess: refresh,
  });
  const errs = saveField.error ? formErrors(saveField.error) : toggleArchive.error ? formErrors(toggleArchive.error) : null;

  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>Extra fields</Text>
          <Text style={styles.sectionHint}>Asked when a binder is registered in this category. Subcategories inherit them.</Text>
        </View>
        {!readOnly && !draft && <Button label="Add field" size="sm" variant="secondary" icon="plus" onPress={() => { saveField.reset(); setDraft(draftOf()); }} />}
      </View>
      {errs && !draft && <Banner message={errs.message} />}

      {inherited.length === 0 && own.length === 0 && !draft && <Text style={styles.empty}>No extra fields. Binders here only need the standard details.</Text>}

      {inherited.map((f) => (
        <View key={`i${f.id}`} style={[styles.fieldRow, styles.fieldInherited]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.fieldLabel}>{f.label}</Text>
            <Text style={styles.fieldMeta}>{FIELD_TYPE_LABELS[f.fieldType]} · from {f.from.name}</Text>
          </View>
          {f.isRequired && <Badge label="Required" tone="info" dot={false} />}
        </View>
      ))}

      {own.map((f) =>
        draft?.id === f.id ? (
          <FieldEditor key={f.id} draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={() => saveField.mutate(draft)}
            saving={saveField.isPending} errors={errs} editingExisting />
        ) : (
          <View key={f.id} style={[styles.fieldRow, f.archivedAt && styles.fieldArchived]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{f.label}</Text>
              <Text style={styles.fieldMeta}>
                {FIELD_TYPE_LABELS[f.fieldType]}
                {f.fieldType === "SELECT" && f.options?.choices ? `: ${f.options.choices.join(", ")}` : ""}
              </Text>
            </View>
            {f.archivedAt ? <Badge label="Archived" /> : f.isRequired && <Badge label="Required" tone="info" dot={false} />}
            {!readOnly && (
              <View style={styles.fieldActions}>
                {!f.archivedAt && <IconButton icon="edit" label={`Edit ${f.label}`} onPress={() => { saveField.reset(); setDraft(draftOf(f)); }} />}
                <IconButton icon={f.archivedAt ? "restore" : "archive"} label={`${f.archivedAt ? "Restore" : "Archive"} ${f.label}`}
                  onPress={() => setConfirmField(f)} />
              </View>
            )}
          </View>
        ),
      )}

      {confirmField && (
        <ConfirmDialog
          visible
          title={`${confirmField.archivedAt ? "Restore" : "Archive"} "${confirmField.label}"?`}
          message={
            confirmField.archivedAt
              ? "New binders are asked for this field again."
              : "New binders are no longer asked for it. Values already saved on binders are kept."
          }
          confirmLabel={confirmField.archivedAt ? "Restore field" : "Archive field"}
          danger={!confirmField.archivedAt}
          onConfirm={async () => {
            await toggleArchive.mutateAsync(confirmField);
          }}
          onClose={() => setConfirmField(null)}
        />
      )}

      {draft && !draft.id && (
        <FieldEditor draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={() => saveField.mutate(draft)} saving={saveField.isPending} errors={errs} />
      )}
    </View>
  );
}

function FieldEditor({
  draft,
  onChange,
  onCancel,
  onSave,
  saving,
  errors,
  editingExisting,
}: {
  draft: FieldDraft;
  onChange: (d: FieldDraft) => void;
  onCancel: () => void;
  onSave: () => void;
  saving: boolean;
  errors: ReturnType<typeof formErrors> | null;
  editingExisting?: boolean;
}) {
  return (
    <View style={styles.editor}>
      {errors && <Banner message={errors.message} />}
      <View style={styles.row}>
        <View style={styles.nameCol}>
          <TextField label="Label" required value={draft.label} onChangeText={(v) => onChange({ ...draft, label: v })} placeholder="e.g. Check No. range"
            error={errors?.fields.label ?? errors?.fields.fieldKey} />
        </View>
        <View style={styles.typeCol}>
          <Select
            label="Type"
            value={draft.fieldType}
            options={CATEGORY_FIELD_TYPES.map((t) => ({ value: t, label: FIELD_TYPE_LABELS[t] }))}
            onChange={(v) => v && onChange({ ...draft, fieldType: v })}
            disabled={editingExisting}
          />
        </View>
      </View>
      {draft.fieldType === "SELECT" && (
        <TextField label="Choices" required value={draft.choices} onChangeText={(v) => onChange({ ...draft, choices: v })}
          placeholder="Separate with commas, e.g. General Fund, Trust Fund" error={errors?.fields.options} />
      )}
      <Checkbox label="Required" hint="A binder cannot be registered here without it." checked={draft.isRequired}
        onChange={(v) => onChange({ ...draft, isRequired: v })} />
      {editingExisting && <Text style={styles.note}>The type cannot change after a field is created, because binders store their values under it.</Text>}
      <View style={styles.editorActions}>
        <Button label="Cancel" size="sm" variant="secondary" onPress={onCancel} />
        <Button label={editingExisting ? "Save field" : "Add field"} size="sm" onPress={onSave} loading={saving}
          confirm={{ title: editingExisting ? "Save this field?" : "Add this field?", message: `Binders registered from now on are asked for "${draft.label.trim() || "this field"}".` }} />
      </View>
    </View>
  );
}

function IconButton({ icon, label, onPress }: { icon: "edit" | "archive" | "restore"; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={(s: PressState) => [styles.iconButton, (s.hovered || s.pressed) && styles.iconButtonHover]}>
      <Icon name={icon} size={16} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  codeCol: { flexBasis: 130, flexGrow: 1 },
  nameCol: { flexBasis: 260, flexGrow: 3 },
  typeCol: { flexBasis: 160, flexGrow: 1 },
  note: { fontSize: font.size.sm, color: colors.muted, lineHeight: 19 },
  section: { gap: spacing.sm, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.divider },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.xs },
  sectionTitle: { fontSize: font.size.base, fontWeight: "600", color: colors.ink },
  sectionHint: { fontSize: font.size.sm, color: colors.muted, marginTop: 2 },
  empty: { fontSize: font.size.sm, color: colors.muted, paddingVertical: spacing.sm },
  fieldRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 10, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.surface },
  fieldInherited: { backgroundColor: colors.surfaceAlt, borderStyle: "dashed" },
  fieldArchived: { opacity: 0.6 },
  fieldLabel: { fontSize: font.size.md, fontWeight: "500", color: colors.ink },
  fieldMeta: { fontSize: font.size.sm, color: colors.muted, marginTop: 1 },
  fieldActions: { flexDirection: "row", gap: 2 },
  iconButton: { width: 32, height: 32, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  iconButtonHover: { backgroundColor: colors.surfaceAlt },
  editor: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.primaryTint, borderWidth: 1, borderColor: colors.primarySoft },
  editorActions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
});
