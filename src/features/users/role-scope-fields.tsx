import { View } from "react-native";
import { Text } from "@/components/ui/text";

import { Select } from "@/components/ui/select";
import { canGrantRank, useAuth } from "@/features/auth/auth-context";
import { useDivisions, useSubOffices } from "@/features/org/queries";
import { colors, font, spacing } from "@/theme/tokens";
import { useRoles } from "./queries";

export type RoleScope = { roleId: number | null; scopeType: "GLOBAL" | "DIVISION" | "SUB_OFFICE"; scopeId: number | null };

/** Recommended scope per role: staff work within one division, admins across all. */
const DEFAULT_SCOPE: Record<string, RoleScope["scopeType"]> = { FRSD_STAFF: "DIVISION" };

type Props = {
  value: RoleScope;
  onChange: (v: RoleScope) => void;
  errors?: Record<string, string>;
};

export function RoleScopeFields({ value, onChange, errors = {} }: Props) {
  const { user } = useAuth();
  const { data: roles = [] } = useRoles();
  const { data: divisions = [] } = useDivisions();
  const { data: subOffices = [] } = useSubOffices();
  const selected = roles.find((r) => r.id === value.roleId);
  const grantable = roles.filter((r) => canGrantRank(user, r.rank));

  const scopeOptions =
    value.scopeType === "DIVISION"
      ? divisions.map((d) => ({ value: d.id, label: d.name }))
      : subOffices.map((s) => ({ value: s.id, label: `${s.code} – ${s.name}` }));

  return (
    <View style={{ gap: spacing.lg }}>
      <Select
        label="Role"
        required
        value={value.roleId}
        options={grantable.map((r) => ({ value: r.id, label: r.name, hint: r.description ?? undefined }))}
        onChange={(roleId) => {
          const role = roles.find((r) => r.id === roleId);
          onChange({ roleId, scopeType: (role && DEFAULT_SCOPE[role.code]) ?? "GLOBAL", scopeId: null });
        }}
        error={errors.roleId ?? errors["roles.0.roleId"]}
      />
      {selected && (
        <Select
          label="Applies to"
          value={value.scopeType}
          options={[
            { value: "GLOBAL", label: "All divisions and sub-offices" },
            { value: "DIVISION", label: "One division only" },
            { value: "SUB_OFFICE", label: "One sub-office only" },
          ]}
          onChange={(scopeType) => onChange({ ...value, scopeType: scopeType ?? "GLOBAL", scopeId: null })}
        />
      )}
      {selected && value.scopeType !== "GLOBAL" && (
        <Select
          label={value.scopeType === "DIVISION" ? "Division" : "Sub-office"}
          required
          value={value.scopeId}
          options={scopeOptions}
          onChange={(scopeId) => onChange({ ...value, scopeId })}
          error={errors.scopeId ?? errors["roles.0.scopeId"]}
        />
      )}
      {selected?.code === "FRSD_STAFF" && value.scopeType === "GLOBAL" && (
        <Text style={{ color: colors.warning, fontSize: font.size.xs }}>
          FRSD employees usually work within one division. Giving access to all divisions lets them manage Finance and CAET records.
        </Text>
      )}
    </View>
  );
}
