import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Banner, Card, ErrorView, Field, LoadingView, PageHeader } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/text-field";
import { canGrantRank, useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { api } from "@/lib/api";
import { formatDateTime, scopeText } from "@/lib/format";
import { formErrors } from "@/lib/form-errors";
import { colors, font, spacing } from "@/theme/tokens";
import { RoleScopeFields, type RoleScope } from "./role-scope-fields";
import { isLocked, type Grant, type UserRow } from "./types";
import { UserStatusBadge } from "./users-screen";

type Pending =
  | { kind: "status"; to: "ACTIVE" | "DISABLED" }
  | { kind: "unlock" }
  | { kind: "revoke"; grant: Grant }
  | { kind: "reset" }
  | { kind: "grant" }
  | null;

function ResetPasswordDialog({ userId, onClose }: { userId: number; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const reset = useMutation({ mutationFn: () => api.post(`/users/${userId}/reset-password`, { temporaryPassword: pw }), onSuccess: onClose });
  const errs = reset.error ? formErrors(reset.error) : null;
  return (
    <Dialog
      visible
      onClose={onClose}
      title="Reset password"
      subtitle="The user is signed out everywhere and must choose a new password at the next sign-in."
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
          <Button label="Set temporary password" onPress={() => reset.mutate()} loading={reset.isPending}
            confirm={{ title: "Set this temporary password?", message: "Their current password stops working. They must choose a new one when they next sign in.", danger: true }} />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}
      <TextField label="Temporary password" value={pw} onChangeText={setPw} password autoCapitalize="none" hint="At least 10 characters with letters and numbers." error={errs?.fields.temporaryPassword} />
    </Dialog>
  );
}

function GrantRoleDialog({ userId, onClose, onDone }: { userId: number; onClose: () => void; onDone: () => void }) {
  const [grant, setGrant] = useState<RoleScope>({ roleId: null, scopeType: "GLOBAL", scopeId: null });
  const add = useMutation({
    mutationFn: () => api.post(`/users/${userId}/roles`, { roleId: grant.roleId ?? 0, scopeType: grant.scopeType, scopeId: grant.scopeId }),
    onSuccess: () => {
      onDone();
      onClose();
    },
  });
  const errs = add.error ? formErrors(add.error) : null;
  return (
    <Dialog
      visible
      onClose={onClose}
      title="Add a role"
      subtitle="The FRSD Head is notified of role changes."
      footer={
        <>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
          <Button label="Add role" onPress={() => add.mutate()} loading={add.isPending}
            confirm={{ title: "Give this role?", message: "They get the role's permissions right away. The FRSD Head is notified." }} />
        </>
      }
    >
      {errs && <Banner message={errs.message} />}
      <RoleScopeFields value={grant} onChange={setGrant} errors={errs?.fields} />
    </Dialog>
  );
}

function UserDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = Number(id);
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Pending>(null);

  const detail = useQuery({ queryKey: ["users", userId], queryFn: () => api.get<UserRow>(`/users/${userId}`), enabled: Number.isFinite(userId) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["users"] });

  if (detail.isPending) return <LoadingView />;
  if (detail.isError) return <ErrorView error={detail.error} onRetry={() => detail.refetch()} />;
  const u = detail.data;
  const isSelf = me?.id === u.id;
  const targetRank = Math.max(0, ...u.roles.map((r) => r.rank));
  const canManage = !isSelf && canGrantRank(me, targetRank);
  const close = () => setPending(null);

  return (
    <View style={{ gap: spacing.xl }}>
      <View>
        <Link href={"/users" as Href} style={styles.back}>
          ← All users
        </Link>
        <PageHeader
          title={u.fullName}
          subtitle={`@${u.username} · ${u.employeeNo}`}
          actions={
            canManage && (
              <>
                {isLocked(u) && <Button label="Unlock" icon="unlock" variant="secondary" onPress={() => setPending({ kind: "unlock" })} />}
                <Button label="Reset password" icon="key" variant="secondary" onPress={() => setPending({ kind: "reset" })} />
                {u.status === "ACTIVE" ? (
                  <Button label="Disable account" variant="danger" onPress={() => setPending({ kind: "status", to: "DISABLED" })} />
                ) : (
                  <Button label="Enable account" onPress={() => setPending({ kind: "status", to: "ACTIVE" })} />
                )}
              </>
            )
          }
        />
      </View>

      {isSelf && <Banner tone="info" icon="user" message="This is your own account. Another administrator must change its access." />}
      {!isSelf && !canManage && <Banner tone="warning" icon="lock" message="This account has a role equal to or higher than yours, so you can view it but not change it." />}

      <Card>
        <View style={styles.fields}>
          <Field label="Status" value={<UserStatusBadge user={u} />} />
          <Field label="Email" value={u.email} />
          <Field label="Department" value={u.departmentName} />
          <Field label="Position" value={u.position} />
          <Field label="Last sign-in" value={formatDateTime(u.lastLoginAt)} />
          <Field label="Account created" value={formatDateTime(u.createdAt)} />
          {isLocked(u) && <Field label="Locked until" value={formatDateTime(u.lockedUntil)} />}
        </View>
      </Card>

      <Card>
        <View style={styles.rolesHead}>
          <Text style={styles.sectionTitle}>Roles</Text>
          {canManage && <Button label="Add role" size="sm" icon="plus" variant="secondary" onPress={() => setPending({ kind: "grant" })} />}
        </View>
        {u.roles.length === 0 && <Text style={styles.muted}>This account has no role and cannot use any module.</Text>}
        {u.roles.map((g) => (
          <View key={g.userRoleId} style={styles.grant}>
            <View style={{ flex: 1 }}>
              <Text style={styles.grantName}>{g.name}</Text>
              <Text style={styles.muted}>
                {scopeText(g.scopeType, g.scopeName)} · since {formatDateTime(g.grantedAt)}
              </Text>
            </View>
            {canManage && canGrantRank(me, g.rank) && (
              <Button label="Remove" size="sm" variant="danger" onPress={() => setPending({ kind: "revoke", grant: g })} />
            )}
          </View>
        ))}
      </Card>

      {pending?.kind === "status" && (
        <ConfirmDialog
          visible
          title={pending.to === "DISABLED" ? "Disable this account?" : "Enable this account?"}
          message={
            pending.to === "DISABLED"
              ? `${u.fullName} will be signed out immediately and cannot sign in until the account is enabled again. Their records and history stay intact.`
              : `${u.fullName} will be able to sign in again.`
          }
          confirmLabel={pending.to === "DISABLED" ? "Disable account" : "Enable account"}
          danger={pending.to === "DISABLED"}
          withRemarks
          onConfirm={async (remarks) => {
            await api.patch(`/users/${u.id}/status`, { status: pending.to, remarks: remarks || undefined });
            await refresh();
          }}
          onClose={close}
        />
      )}
      {pending?.kind === "unlock" && (
        <ConfirmDialog
          visible
          title="Unlock this account?"
          message="The account was locked after too many failed sign-in attempts. Unlock it only if you have confirmed the attempts were made by the employee."
          confirmLabel="Unlock"
          onConfirm={async () => {
            await api.post(`/users/${u.id}/unlock`);
            await refresh();
          }}
          onClose={close}
        />
      )}
      {pending?.kind === "revoke" && (
        <ConfirmDialog
          visible
          title="Remove this role?"
          message={`${u.fullName} will lose the ${pending.grant.name} role (${scopeText(pending.grant.scopeType, pending.grant.scopeName)}). The FRSD Head will be notified.`}
          confirmLabel="Remove role"
          danger
          onConfirm={async () => {
            await api.delete(`/users/${u.id}/roles/${pending.grant.userRoleId}`);
            await refresh();
          }}
          onClose={close}
        />
      )}
      {pending?.kind === "reset" && <ResetPasswordDialog userId={u.id} onClose={() => { close(); void refresh(); }} />}
      {pending?.kind === "grant" && <GrantRoleDialog userId={u.id} onClose={close} onDone={() => void refresh()} />}
    </View>
  );
}

export default function UserDetailScreen() {
  return (
    <RequirePermission anyOf={["user.manage"]}>
      <UserDetail />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  back: { color: colors.primary, fontSize: font.size.sm, fontWeight: font.weight.semibold, marginBottom: spacing.md },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xl },
  rolesHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  sectionTitle: { fontSize: font.size.base, fontWeight: font.weight.bold, color: colors.ink },
  grant: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider },
  grantName: { fontSize: font.size.md, fontWeight: font.weight.semibold, color: colors.text },
  muted: { fontSize: font.size.sm, color: colors.muted, marginTop: 2 },
});
