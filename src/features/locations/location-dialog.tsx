import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Banner, Field } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { colors, font, spacing } from "@/theme/tokens";
import { binderTotal, locationsKey, prettyPath, type LocationType, type StorageLocation } from "./types";

export type LocationDialogTarget = { mode: "create"; parent: StorageLocation | null } | { mode: "edit"; location: StorageLocation };

/** Add a location (at the top, or inside another) or view/edit one. */
export function LocationDialog({
  target,
  all,
  types,
  canManage,
  onClose,
  onAddInside,
}: {
  target: LocationDialogTarget;
  all: StorageLocation[];
  types: LocationType[];
  canManage: boolean;
  onClose: () => void;
  onAddInside: (parent: StorageLocation) => void;
}) {
  const queryClient = useQueryClient();
  const editing = target.mode === "edit" ? target.location : null;
  const parent = target.mode === "create" ? target.parent : editing?.parentId ? (all.find((l) => l.id === editing.parentId) ?? null) : null;
  const archived = !!editing?.archivedAt;
  const readOnly = !canManage || archived;

  // Which kinds of location may go here.
  const allowedTypes = types.filter((t) => (parent ? t.parentTypeIds.includes(parent.typeId) : t.isRoot));
  const [form, setForm] = useState({
    typeId: editing?.typeId ?? allowedTypes[0]?.id ?? null,
    code: editing?.code ?? "",
    name: editing?.name ?? "",
    capacity: editing?.capacity != null ? String(editing.capacity) : "",
    description: editing?.description ?? "",
  });
  const [confirmArchive, setConfirmArchive] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const refresh = () => queryClient.invalidateQueries({ queryKey: locationsKey });

  const capacity = form.capacity.trim() ? Number(form.capacity) : null;
  const save = useMutation({
    mutationFn: () => {
      const body = { code: form.code, name: form.name, capacity, description: form.description.trim() || null };
      return editing ? api.patch(`/locations/${editing.id}`, body) : api.post("/locations", { ...body, typeId: form.typeId ?? 0, parentId: parent?.id ?? null });
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const restore = useMutation({
    mutationFn: () => api.post(`/locations/${editing!.id}/restore`, {}),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const errs = save.error ? formErrors(save.error) : restore.error ? formErrors(restore.error) : null;

  const type = types.find((t) => t.id === (editing?.typeId ?? form.typeId));
  const childTypes = editing ? types.filter((t) => t.parentTypeIds.includes(editing.typeId)) : [];
  const address = editing ? editing.path : parent ? `${parent.path}/${form.code.toUpperCase() || "…"}` : form.code.toUpperCase() || "…";
  const total = editing ? binderTotal(editing, all) : 0;

  const footer = readOnly ? (
    <>
      <Button label="Close" variant="secondary" onPress={onClose} />
      {archived && canManage && (
        <Button label="Restore location" icon="restore" onPress={() => restore.mutate()} loading={restore.isPending}
          confirm={{ title: `Restore ${editing?.name}?`, message: "Binders can be placed here again." }} />
      )}
    </>
  ) : (
    <>
      {editing && <Button label="Archive…" variant="danger" icon="archive" onPress={() => setConfirmArchive(true)} />}
      {editing && childTypes.length > 0 && <Button label="Add inside" variant="secondary" icon="plus" onPress={() => onAddInside(editing)} />}
      <Button label="Cancel" variant="secondary" onPress={onClose} />
      <Button
        label={editing ? "Save changes" : "Add location"}
        onPress={() => save.mutate()}
        loading={save.isPending}
        disabled={!editing && !form.typeId}
        confirm={
          editing
            ? {
                title: "Save changes to this location?",
                message:
                  form.code.toUpperCase() !== editing.code
                    ? `The code changes, so this address and every address inside it change to start with ${prettyPath(editing.path.slice(0, editing.path.length - editing.code.length) + form.code.toUpperCase())}. Reprint their labels.`
                    : "The change is recorded in the audit log.",
              }
            : { title: `Add this ${type?.name.toLowerCase() ?? "location"}?`, message: `"${form.name.trim() || "New location"}" will be added at ${prettyPath(address)}.` }
        }
      />
    </>
  );

  return (
    <Dialog
      visible
      onClose={onClose}
      width={600}
      title={editing ? editing.name : `New ${type?.name.toLowerCase() ?? "location"}`}
      subtitle={editing ? `${editing.typeName} · ${prettyPath(editing.path)}` : parent ? `Inside ${parent.name} (${prettyPath(parent.path)})` : "At the top level"}
      footer={footer}
    >
      {errs && <Banner message={errs.message} />}
      {archived && <Banner tone="warning" icon="archive" message="This location is archived. Binders cannot be placed here until it is restored." />}

      {editing && (
        <View style={styles.facts}>
          <Field label="Binders here" value={String(editing.fileCount)} />
          <Field label="Including inside" value={String(total)} />
          <Field label="Capacity" value={editing.capacity != null ? `${editing.capacity} binders` : "Not tracked"} />
          <Field label="Holds binders" value={editing.canHoldFiles ? "Yes" : "No, only other locations"} />
        </View>
      )}

      {!editing && (
        allowedTypes.length ? (
          <Select
            label="Kind of location"
            required
            value={form.typeId}
            options={allowedTypes.map((t) => ({ value: t.id, label: t.name }))}
            onChange={(v) => v && set("typeId", v)}
            error={errs?.fields.typeId}
          />
        ) : (
          <Banner tone="warning" message="Nothing can be placed inside this kind of location." />
        )
      )}

      <View style={styles.row}>
        <View style={styles.codeCol}>
          <TextField label="Code" required autoCapitalize="characters" value={form.code} onChangeText={(v) => set("code", v.toUpperCase())}
            placeholder="e.g. C02" editable={!readOnly} hint="Short label used in the address." error={errs?.fields.code} />
        </View>
        <View style={styles.nameCol}>
          <TextField label="Name" required value={form.name} onChangeText={(v) => set("name", v)} placeholder="e.g. Cabinet 2 (steel, 4 drawers)"
            editable={!readOnly} error={errs?.fields.name} />
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.codeCol}>
          <TextField label="Capacity" keyboardType="number-pad" value={form.capacity} onChangeText={(v) => set("capacity", v.replace(/[^0-9]/g, ""))}
            placeholder="Optional" editable={!readOnly} hint="Binders that fit here." error={errs?.fields.capacity} />
        </View>
        <View style={styles.nameCol}>
          <View style={styles.address}>
            <Text style={styles.addressLabel}>Address</Text>
            <Text style={styles.addressValue}>{prettyPath(address)}</Text>
          </View>
        </View>
      </View>
      <TextField label="Description" multiline value={form.description} onChangeText={(v) => set("description", v)}
        placeholder="Optional. e.g. Left wall, beside the window" editable={!readOnly} error={errs?.fields.description} />

      {confirmArchive && editing && (
        <ConfirmDialog
          visible
          title={`Archive ${editing.name}?`}
          message="It disappears from the lists and binders can no longer be placed here. It must be empty first. You can restore it later."
          confirmLabel="Archive location"
          danger
          withRemarks
          onConfirm={async (remarks) => {
            await api.post(`/locations/${editing.id}/archive`, { remarks: remarks || null });
            await refresh();
            onClose();
          }}
          onClose={() => setConfirmArchive(false)}
        />
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  facts: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, padding: spacing.lg, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  codeCol: { flexBasis: 150, flexGrow: 1 },
  nameCol: { flexBasis: 260, flexGrow: 3 },
  address: { paddingTop: 2 },
  addressLabel: { fontSize: font.size.sm, fontWeight: "500", color: colors.text, marginBottom: 8 },
  addressValue: { fontSize: font.size.md, fontWeight: "600", color: colors.primary, paddingVertical: 10 },
});
