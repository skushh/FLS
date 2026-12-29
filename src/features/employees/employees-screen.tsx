import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { DataTable, Pagination, type Column } from "@/components/ui/data-table";
import { Badge, Card, ErrorView, IdentityCell, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { useDepartments } from "@/features/org/queries";
import { api, type Page } from "@/lib/api";
import { spacing } from "@/theme/tokens";
import { DepartmentsDialog } from "./departments-dialog";
import { EmployeeFormDialog } from "./employee-form-dialog";
import type { Employee } from "./types";

const columns: Column<Employee>[] = [
  { key: "name", label: "Name", flex: 2.2, render: (e) => <IdentityCell name={e.fullName} detail={e.position ? `${e.employeeNo} · ${e.position}` : e.employeeNo} /> },

  { key: "dept", label: "Department", flex: 1.6, render: (e) => (e.divisionName ? `${e.departmentName} · ${e.divisionName}` : e.departmentName) },

  { key: "account", label: "System account", render: (e) => (e.username ? <Badge label={e.username} tone="success" /> : <Badge label="None" />) },
  { key: "status", label: "Status", render: (e) => (e.isActive ? <Badge label="Active" tone="success" /> : <Badge label="Inactive" />) },
];

function EmployeesList() {
  const { can } = useAuth();
  const canManage = can("employee.manage");
  const { data: departments = [] } = useDepartments();
  const [q, setQ] = useState("");
  const [departmentId, setDepartmentId] = useState<number | null>(null);
  const [active, setActive] = useState<"true" | "false" | "all">("true");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Employee | null | "new">(null);
  const [deptOpen, setDeptOpen] = useState(false);

  const list = useQuery({
    queryKey: ["employees", { q, departmentId, active, page }],
    queryFn: () => api.get<Page<Employee>>("/employees", { q, departmentId, active, page }),
    placeholderData: keepPreviousData,
  });

  return (
    <View>
      <PageHeader
        title="Employees"
        subtitle="Cooperative employees who can borrow binders or be given a system account."
        actions={
          canManage && (
            <>
              <Button label="Departments" variant="secondary" icon="building" onPress={() => setDeptOpen(true)} />
              <Button label="Add employee" icon="plus" onPress={() => setEditing("new")} />
            </>
          )
        }
      />
      <Card padded={false}>
        <View style={styles.filters}>
          <View style={styles.search}>
            <TextField icon="search" placeholder="Search name or employee ID" value={q} onChangeText={(v) => { setQ(v); setPage(1); }} />
          </View>
          <View style={styles.filter}>
            <Select
              value={departmentId}
              placeholder="All departments"
              clearable
              options={departments.map((d) => ({ value: d.id, label: d.name }))}
              onChange={(v) => { setDepartmentId(v); setPage(1); }}
            />
          </View>
          <View style={styles.filter}>
            <Select
              value={active}
              options={[
                { value: "true", label: "Active only" },
                { value: "false", label: "Inactive only" },
                { value: "all", label: "All employees" },
              ]}
              onChange={(v) => { setActive(v ?? "true"); setPage(1); }}
            />
          </View>
        </View>
        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={list.data.items}
              keyOf={(e) => e.id}
              onRowPress={canManage ? (e) => setEditing(e) : undefined}
              emptyTitle="No employees found"
              emptyMessage={q ? "Try a different search." : canManage ? "Add the first employee to get started." : undefined}
            />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>

      {editing && (
        <EmployeeFormDialog key={editing === "new" ? "new" : editing.id} visible onClose={() => setEditing(null)} employee={editing === "new" ? null : editing} />
      )}
      {deptOpen && <DepartmentsDialog visible onClose={() => setDeptOpen(false)} />}
    </View>
  );
}

export default function EmployeesScreen() {
  return (
    <RequirePermission anyOf={["employee.view", "employee.manage"]}>
      <EmployeesList />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, padding: spacing.lg },
  search: { flexGrow: 2, flexBasis: 260 },
  filter: { flexGrow: 1, flexBasis: 180 },
});
