import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useDepartments, useDivisions } from "@/features/org/queries";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import type { Employee } from "./types";

type Props = { visible: boolean; onClose: () => void; employee?: Employee | null };

/** Create or edit an employee. Remounted per open (keyed by the caller), so state starts fresh. */
export function EmployeeFormDialog({ visible, onClose, employee }: Props) {
  const queryClient = useQueryClient();
  const { data: departments = [] } = useDepartments();
  const { data: divisions = [] } = useDivisions();
  const editing = !!employee;

  const [form, setForm] = useState({
    employeeNo: employee?.employeeNo ?? "",
    fullName: employee?.fullName ?? "",
    position: employee?.position ?? "",
    email: employee?.email ?? "",
    contactNo: employee?.contactNo ?? "",
    departmentId: employee?.departmentId ?? null,
    divisionId: employee?.divisionId ?? null,
    isActive: employee?.isActive ?? true,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, departmentId: form.departmentId ?? 0 };
      return editing ? api.patch(`/employees/${employee.id}`, body) : api.post("/employees", body);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      onClose();
    },
  });
  const errs = save.error ? formErrors(save.error) : null;
  const divisionOptions = divisions.filter((d) => d.departmentId === form.departmentId).map((d) => ({ value: d.id, label: d.name }));

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title={editing ? "Edit employee" : "Add employee"}
      subtitle="Employees can borrow binders and can be given a system account."
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
          <Button label={editing ? "Save changes" : "Add employee"} onPress={() => save.mutate()} loading={save.isPending}
            confirm={editing
              ? { title: "Save changes to this employee?", message: "The change is recorded in the audit log." }
              : { title: "Add this employee?", message: "They can then borrow binders and be given a system account." }} />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}
      <TextField label="Employee ID" required value={form.employeeNo} onChangeText={(v) => set("employeeNo", v)} autoCapitalize="characters" error={errs?.fields.employeeNo} />
      <TextField label="Full name" required value={form.fullName} onChangeText={(v) => set("fullName", v)} autoCapitalize="words" error={errs?.fields.fullName} />
      <TextField label="Position" value={form.position} onChangeText={(v) => set("position", v)} error={errs?.fields.position} />
      <Select
        label="Department"
        required
        value={form.departmentId}
        options={departments.filter((d) => d.isActive || d.id === form.departmentId).map((d) => ({ value: d.id, label: d.name, hint: d.code }))}
        onChange={(v) => setForm((f) => ({ ...f, departmentId: v, divisionId: null }))}
        error={errs?.fields.departmentId}
      />
      {divisionOptions.length > 0 && (
        <Select label="Division" value={form.divisionId} options={divisionOptions} onChange={(v) => set("divisionId", v)} clearable error={errs?.fields.divisionId} />
      )}
      <TextField label="Email" value={form.email} onChangeText={(v) => set("email", v)} keyboardType="email-address" autoCapitalize="none" error={errs?.fields.email} />
      <TextField label="Contact number" value={form.contactNo} onChangeText={(v) => set("contactNo", v)} keyboardType="phone-pad" error={errs?.fields.contactNo} />
      {editing && (
        <Select
          label="Status"
          value={form.isActive ? "active" : "inactive"}
          options={[
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive (left the cooperative)" },
          ]}
          onChange={(v) => set("isActive", v !== "inactive")}
        />
      )}
    </Dialog>
  );
}
