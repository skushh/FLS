import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { DataTable, Pagination, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Banner, ErrorView, Field, IdentityCell, LoadingView, type Tone } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { api, type Page } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { formErrors } from "@/lib/form-errors";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { RoleScopeFields, type RoleScope } from "./role-scope-fields";

export type AccountRequest = {
  id: number;
  employeeNo: string;
  fullName: string;
  email: string;
  username: string;
  position: string | null;
  status: "PENDING_VERIFICATION" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "EXPIRED";
  requestedAt: string;
  emailVerifiedAt: string | null;
  decidedAt: string | null;
  decisionRemarks: string | null;
  departmentName: string;
  divisionId: number | null;
  divisionName: string | null;
  existingEmployeeId: number | null;
  existingEmployeeName: string | null;
  existingEmployeeActive: boolean | null;
  existingAccountId: number | null;
};

const STATUS: Record<AccountRequest["status"], { label: string; tone: Tone }> = {
  PENDING_VERIFICATION: { label: "Email not confirmed", tone: "neutral" },
  PENDING_APPROVAL: { label: "Waiting for approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "neutral" },
};

const columns: Column<AccountRequest>[] = [
  { key: "name", label: "Applicant", flex: 2.2, render: (r) => <IdentityCell name={r.fullName} detail={`${r.email} · @${r.username}`} /> },
  { key: "emp", label: "Employee ID", render: (r) => r.employeeNo },
  { key: "dept", label: "Department", flex: 1.5, render: (r) => (r.divisionName ? `${r.departmentName} · ${r.divisionName}` : r.departmentName), hideOnNarrow: true },
  { key: "when", label: "Requested", flex: 1.3, render: (r) => formatDateTime(r.requestedAt) },
  { key: "status", label: "Status", flex: 1.3, render: (r) => <Badge label={STATUS[r.status].label} tone={STATUS[r.status].tone} /> },
];

function ReviewDialog({ request, onClose }: { request: AccountRequest; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"review" | "reject">("review");
  const [grant, setGrant] = useState<RoleScope>({ roleId: null, scopeType: "GLOBAL", scopeId: null });
  const [remarks, setRemarks] = useState("");
  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: ["account-requests"] });
    await queryClient.invalidateQueries({ queryKey: ["users"] });
    await queryClient.invalidateQueries({ queryKey: ["employees"] });
    onClose();
  };
  const approve = useMutation({
    mutationFn: () => api.post(`/account-requests/${request.id}/approve`, { roleId: grant.roleId ?? 0, scopeType: grant.scopeType, scopeId: grant.scopeId }),
    onSuccess: done,
  });
  const reject = useMutation({ mutationFn: () => api.post(`/account-requests/${request.id}/reject`, { remarks }), onSuccess: done });
  const errs = approve.error ? formErrors(approve.error) : reject.error ? formErrors(reject.error) : null;
  const decidable = request.status === "PENDING_APPROVAL" || request.status === "PENDING_VERIFICATION";
  const canApprove = request.status === "PENDING_APPROVAL";

  return (
    <Dialog
      visible
      onClose={onClose}
      width={600}
      title={request.fullName}
      subtitle={`Account request · ${STATUS[request.status].label}`}
      footer={
        !decidable ? (
          <Button label="Close" variant="secondary" onPress={onClose} />
        ) : mode === "reject" ? (
          <>
            <Button label="Back" variant="secondary" onPress={() => setMode("review")} />
            <Button label="Reject request" variant="danger" onPress={() => reject.mutate()} loading={reject.isPending}
              confirm={{ title: "Reject this request?", message: `${request.fullName} will get an email with your reason. This cannot be undone.`, danger: true }} />
          </>
        ) : (
          <>
            <Button label="Reject…" variant="danger" onPress={() => setMode("reject")} />
            <Button label="Approve and create account" onPress={() => approve.mutate()} loading={approve.isPending} disabled={!canApprove}
              confirm={{ title: "Approve and create the account?", message: `${request.fullName} can sign in right away with the role you chose, and gets an email.`, confirmLabel: "Approve" }} />
          </>
        )
      }
    >
      {errs && <Banner message={errs.message} />}
      <View style={styles.fields}>
        <Field label="Employee ID" value={request.employeeNo} />
        <Field label="Email" value={request.email} />
        <Field label="Username" value={`@${request.username}`} />
        <Field label="Department" value={request.divisionName ? `${request.departmentName} · ${request.divisionName}` : request.departmentName} />
        <Field label="Position" value={request.position} />
        <Field label="Requested" value={formatDateTime(request.requestedAt)} />
      </View>

      {request.existingAccountId ? (
        <Banner tone="danger" message="This employee ID already has a system account. This request should be rejected." />
      ) : request.existingEmployeeId ? (
        <Banner
          tone={request.existingEmployeeName?.toLowerCase() === request.fullName.toLowerCase() ? "info" : "warning"}
          icon="idCard"
          message={`Employee ID ${request.employeeNo} is already in the directory as "${request.existingEmployeeName}". Approving links the account to that record.${
            request.existingEmployeeName?.toLowerCase() !== request.fullName.toLowerCase() ? " The names differ — confirm this is the same person." : ""
          }`}
        />
      ) : (
        <Banner tone="info" icon="idCard" message="This employee ID is not in the directory yet. Approving also adds them to Employees." />
      )}

      {request.status === "PENDING_VERIFICATION" && (
        <Banner tone="warning" icon="bell" message="The applicant has not confirmed their email yet, so the request cannot be approved. You can still reject it." />
      )}
      {!decidable && request.decisionRemarks && <Field label="Decision remarks" value={request.decisionRemarks} />}

      {decidable && mode === "review" && canApprove && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Access to give</Text>
          <RoleScopeFields value={grant} onChange={setGrant} errors={errs?.fields} />
        </View>
      )}
      {decidable && mode === "reject" && (
        <TextField
          label="Reason (sent to the applicant)"
          required
          multiline
          value={remarks}
          onChangeText={setRemarks}
          placeholder="e.g. Not a CAGELCO II employee"
          error={errs?.fields.remarks}
        />
      )}
    </Dialog>
  );
}

export function AccountRequestsPanel() {
  const [status, setStatus] = useState<string>("PENDING_APPROVAL");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AccountRequest | null>(null);
  const list = useQuery({
    queryKey: ["account-requests", { status, page }],
    queryFn: () => api.get<Page<AccountRequest>>("/account-requests", { status, page }),
    placeholderData: keepPreviousData,
  });

  return (
    <View>
      <View style={styles.filters}>
        <View style={styles.filter}>
          <Select
            value={status}
            options={[
              { value: "PENDING_APPROVAL", label: "Waiting for approval" },
              { value: "PENDING_VERIFICATION", label: "Email not confirmed" },
              { value: "APPROVED", label: "Approved" },
              { value: "REJECTED", label: "Rejected" },
              { value: "EXPIRED", label: "Expired" },
            ]}
            onChange={(v) => {
              setStatus(v ?? "PENDING_APPROVAL");
              setPage(1);
            }}
          />
        </View>
        <Text style={styles.hint}>Employees request an account from the sign-in page. Review each request before giving access.</Text>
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
            keyOf={(r) => r.id}
            onRowPress={setOpen}
            emptyTitle={status === "PENDING_APPROVAL" ? "No requests waiting" : "No requests here"}
            emptyMessage={status === "PENDING_APPROVAL" ? "New account requests appear here after the applicant confirms their email." : undefined}
          />
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
        </>
      )}
      {open && <ReviewDialog key={open.id} request={open} onClose={() => setOpen(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.lg, padding: spacing.lg },
  filter: { flexBasis: 240, flexGrow: 0 },
  hint: { flex: 1, minWidth: 220, color: colors.muted, fontSize: font.size.sm, lineHeight: 19 },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  section: { gap: spacing.md },
  sectionTitle: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
});
