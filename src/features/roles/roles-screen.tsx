import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";

import { Button } from "@/components/ui/button";
import { Badge, Banner, Card, ErrorView, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { useRoles } from "@/features/users/queries";
import type { Role } from "@/features/users/types";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { colors, font, radius, spacing } from "@/theme/tokens";

type Permission = { id: number; code: string; module: string; description: string };

const MODULE_NAMES: Record<string, string> = {
  dashboard: "Dashboard",
  file: "File Registry",
  loan: "Borrowing & Returning",
  transfer: "File Transfers",
  movement: "Movement History",
  category: "Categories",
  location: "Storage Locations",
  employee: "Employees",
  reshuffle: "Reshuffling",
  report: "Reports",
  user: "User Management",
  role: "Roles & Permissions",
  audit: "Audit Logs",
  settings: "Settings",
  backup: "Backup & Recovery",
};

function RoleEditor({ role, permissions, editable, isTopRole }: { role: Role; permissions: Permission[]; editable: boolean; isTopRole: boolean }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(() => new Set(role.permissions));
  const dirty = selected.size !== role.permissions.length || role.permissions.some((p) => !selected.has(p));

  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) map.set(p.module, [...(map.get(p.module) ?? []), p]);
    return [...map.entries()];
  }, [permissions]);

  const save = useMutation({
    mutationFn: () => api.put(`/roles/${role.id}/permissions`, { permissions: [...selected] }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roles"] }),
  });
  const errs = save.error ? formErrors(save.error) : null;
  const canEdit = editable && !isTopRole;

  const toggle = (code: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });

  return (
    <Card>
      <View style={styles.roleHead}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={styles.roleName}>{role.name}</Text>
          {role.description && <Text style={styles.muted}>{role.description}</Text>}
        </View>
        <Badge label={`${role.userCount} user${role.userCount === 1 ? "" : "s"}`} />
        <Badge label={`${role.permissions.length} permissions`} tone="success" />
      </View>
      {isTopRole && <Banner tone="info" icon="shield" message="This role always has every permission, so the system can never be left without full access." />}
      {errs && <Banner message={errs.message} />}

      <View style={styles.modules}>
        {grouped.map(([module, perms]) => (
          <View key={module} style={styles.module}>
            <Text style={styles.moduleTitle}>{MODULE_NAMES[module] ?? module}</Text>
            {perms.map((p) => {
              const on = selected.has(p.code);
              return (
                <Pressable
                  key={p.code}
                  onPress={canEdit ? () => toggle(p.code) : undefined}
                  disabled={!canEdit}
                  style={styles.perm}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: !canEdit }}
                  accessibilityLabel={p.description}
                >
                  <View style={[styles.box, on && styles.boxOn, !canEdit && styles.boxLocked]}>{on && <Icon name="check" size={14} color={colors.onPrimary} />}</View>
                  <Text style={[styles.permText, !on && styles.permOff]}>{p.description}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {canEdit && dirty && (
        <View style={styles.saveBar}>
          <Text style={styles.muted}>Unsaved changes. Users with this role get the new permissions on their next request.</Text>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <Button label="Discard" variant="secondary" onPress={() => setSelected(new Set(role.permissions))}
              confirm={{ title: "Discard your changes?", message: "The permission changes you made are not saved.", danger: true }} />
            <Button label="Save permissions" onPress={() => save.mutate()} loading={save.isPending}
              confirm={{ title: `Save permissions for ${role.name}?`, message: "Everyone with this role gets the new permissions right away. The change is recorded in the audit log." }} />
          </View>
        </View>
      )}
    </Card>
  );
}

function RolesList() {
  const { can } = useAuth();
  const roles = useRoles();
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => api.get<{ items: Permission[] }>("/roles/permissions"),
    select: (d) => d.items,
  });

  if (roles.isPending || permissions.isPending) return <LoadingView />;
  if (roles.isError) return <ErrorView error={roles.error} onRetry={() => roles.refetch()} />;
  if (permissions.isError) return <ErrorView error={permissions.error} onRetry={() => permissions.refetch()} />;
  const topRank = Math.max(...roles.data.map((r) => r.rank));

  return (
    <View style={{ gap: spacing.xl }}>
      <PageHeader
        title="Roles & Permissions"
        subtitle={
          can("role.manage")
            ? "Choose what each role can do. Changes take effect immediately and are recorded in the audit log."
            : "What each role can do. Only the FRSD Head can change role permissions."
        }
      />
      {roles.data.map((role) => (
        // Keyed by the permission list so the editor resets after a save.
        <RoleEditor key={`${role.id}:${role.permissions.join(",")}`} role={role} permissions={permissions.data} editable={can("role.manage")} isTopRole={role.rank >= topRank} />
      ))}
    </View>
  );
}

export default function RolesScreen() {
  return (
    <RequirePermission anyOf={["role.manage", "user.manage"]}>
      <RolesList />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  roleHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm, marginBottom: spacing.lg },
  roleName: { fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors.ink },
  muted: { fontSize: font.size.sm, color: colors.muted, marginTop: 3, lineHeight: 19, flexShrink: 1 },
  modules: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, marginTop: spacing.md },
  module: { flexGrow: 1, flexBasis: 260, gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  moduleTitle: { fontSize: font.size.xs, fontWeight: font.weight.bold, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  perm: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 5 },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  boxLocked: { opacity: 0.7 },
  permText: { flex: 1, fontSize: font.size.sm, color: colors.text },
  permOff: { color: colors.subtle },
  saveBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: spacing.md, marginTop: spacing.lg, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.divider },
});
