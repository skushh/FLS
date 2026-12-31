import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Banner } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/text-field";
import { useDepartments } from "@/features/org/queries";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { colors, font, spacing } from "@/theme/tokens";

/** Lists cooperative departments and adds new ones (borrowers can come from any department). */
export function DepartmentsDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: departments = [] } = useDepartments();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const add = useMutation({
    mutationFn: () => api.post("/org/departments", { code, name }),
    onSuccess: async () => {
      setCode("");
      setName("");
      await queryClient.invalidateQueries({ queryKey: ["org", "departments"] });
    },
  });
  const toggle = useMutation({
    mutationFn: (d: { id: number; isActive: boolean }) => api.patch(`/org/departments/${d.id}`, { isActive: !d.isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["org", "departments"] }),
  });
  const errs = add.error ? formErrors(add.error) : null;

  return (
    <Dialog visible={visible} onClose={onClose} title="Departments" subtitle="Departments of the cooperative that employees belong to." footer={<Button label="Done" onPress={onClose} />}>
      <View style={styles.list}>
        {departments.map((d) => (
          <View key={d.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{d.name}</Text>
              <Text style={styles.code}>{d.code}</Text>
            </View>
            {!d.isActive && <Badge label="Inactive" />}
            <Button size="sm" variant="ghost" label={d.isActive ? "Deactivate" : "Activate"} onPress={() => toggle.mutate(d)} disabled={toggle.isPending}
              confirm={{
                title: `${d.isActive ? "Deactivate" : "Activate"} ${d.name}?`,
                message: d.isActive ? "It can no longer be chosen for employees. Employees already in it are not changed." : "It can be chosen for employees again.",
                danger: d.isActive,
              }} />
          </View>
        ))}
      </View>
      <Text style={styles.heading}>Add a department</Text>
      {errs && <Banner message={errs.message} />}
      <TextField label="Code" value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="e.g. TSD" error={errs?.fields.code} />
      <TextField label="Name" value={name} onChangeText={setName} placeholder="e.g. Technical Services Department" error={errs?.fields.name} />
      <Button label="Add department" icon="plus" variant="secondary" onPress={() => add.mutate()} loading={add.isPending}
        confirm={{ title: "Add this department?", message: `"${name.trim() || "New department"}" will be added to the list.` }} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: 1, borderColor: colors.divider, borderRadius: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { fontSize: font.size.md, color: colors.text, fontWeight: font.weight.medium },
  code: { fontSize: font.size.xs, color: colors.muted },
  heading: { fontSize: font.size.base, fontWeight: font.weight.bold, color: colors.ink },
});
