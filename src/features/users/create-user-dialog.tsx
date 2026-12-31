import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import type { Employee } from "@/features/employees/types";
import { api, type Page } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { RoleScopeFields, type RoleScope } from "./role-scope-fields";

/** Suggests a username like "jdelacruz" from "Juan Dela Cruz". */
const suggestUsername = (fullName: string) => {
  const parts = fullName.toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return `${parts[0]![0]}${parts.slice(1).join("")}`.slice(0, 32);
};

export function CreateUserDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [grant, setGrant] = useState<RoleScope>({ roleId: null, scopeType: "GLOBAL", scopeId: null });

  // Employees without an account (first 100; the list is searchable).
  const candidates = useQuery({
    queryKey: ["employees", "without-account"],
    queryFn: () => api.get<Page<Employee>>("/employees", { withoutAccount: "true", pageSize: 100 }),
  });

  const create = useMutation({
    mutationFn: () =>
      api.post<{ id: number }>("/users", {
        employeeId: employeeId ?? 0,
        username,
        email,
        temporaryPassword,
        roles: [{ roleId: grant.roleId ?? 0, scopeType: grant.scopeType, scopeId: grant.scopeId }],
      }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      onClose();
      router.push(`/users/${res.id}` as Href);
    },
  });
  const errs = create.error ? formErrors(create.error) : null;
  const employees = candidates.data?.items ?? [];

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title="New user account"
      subtitle="Give an employee access to the system. They must choose their own password at first sign-in."
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
          <Button label="Create account" onPress={() => create.mutate()} loading={create.isPending}
            confirm={{ title: "Create this account?", message: "The person signs in with the temporary password and must choose their own." }} />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}
      <Select
        label="Employee"
        required
        value={employeeId}
        placeholder={candidates.isPending ? "Loading employees…" : "Choose an employee"}
        options={employees.map((e) => ({ value: e.id, label: e.fullName, hint: `${e.employeeNo} · ${e.departmentName}` }))}
        onChange={(id) => {
          setEmployeeId(id);
          const emp = employees.find((e) => e.id === id);
          if (emp && !username) setUsername(suggestUsername(emp.fullName));
          if (emp?.email && !email) setEmail(emp.email);
        }}
        error={errs?.fields.employeeId}
      />
      <TextField
        label="Username"
        required
        value={username}
        onChangeText={(v) => setUsername(v.toLowerCase())}
        autoCapitalize="none"
        autoCorrect={false}
        hint="Letters, numbers, dots, dashes or underscores."
        error={errs?.fields.username}
      />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        hint="Optional. Lets them sign in with their email too."
        error={errs?.fields.email}
      />
      <TextField
        label="Temporary password"
        required
        value={temporaryPassword}
        onChangeText={setTemporaryPassword}
        password
        autoCapitalize="none"
        hint="At least 10 characters with letters and numbers. Give it to the employee in person."
        error={errs?.fields.temporaryPassword}
      />
      <RoleScopeFields value={grant} onChange={setGrant} errors={errs?.fields} />
    </Dialog>
  );
}
