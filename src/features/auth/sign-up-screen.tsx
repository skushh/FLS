import { useMutation, useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { api } from "@/lib/api";
import { formErrors } from "@/lib/form-errors";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { AuthHeading, AuthLayout } from "./auth-layout";

type Options = {
  enabled: boolean;
  departments: { id: number; code: string; name: string }[];
  divisions: { id: number; departmentId: number; name: string }[];
};

/** Suggests a username like "jdelacruz" from "Juan Dela Cruz". */
const suggestUsername = (fullName: string) => {
  const parts = fullName.toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]![0]}${parts.slice(1).join("")}`.slice(0, 32);
};

const toSignIn = () => router.replace("/sign-in" as Href);

function CheckEmail({ email }: { email: string }) {
  const resend = useMutation({ mutationFn: () => api.post("/auth/sign-up/resend", { email }) });
  return (
    <View>
      <View style={styles.successIcon}>
        <Icon name="check" size={26} color={colors.primary} />
      </View>
      <AuthHeading title="Check your email" subtitle={`We sent a confirmation link to ${email}. Open it to confirm your address.`} />
      <View style={styles.steps}>
        {[
          "Open the link in the email we sent you.",
          "The FRSD Secretary reviews your request and assigns your access.",
          "You receive an email when your account is ready, then sign in.",
        ].map((s, i) => (
          <View key={s} style={styles.step}>
            <View style={styles.stepNo}>
              <Text style={styles.stepNoText}>{i + 1}</Text>
            </View>
            <Text style={styles.stepText}>{s}</Text>
          </View>
        ))}
      </View>
      {resend.isSuccess && <Banner tone="success" icon="check" message="If a request is waiting for confirmation, a new link has been sent." />}
      <View style={styles.actions}>
        <Button label="Back to sign in" onPress={toSignIn} size="lg" block />
        <Button label="Resend the email" variant="ghost" onPress={() => resend.mutate()} loading={resend.isPending} block
          confirm={{ title: "Send the email again?", message: `A new confirmation link goes to ${email}. Earlier links stop working.`, confirmLabel: "Send again" }} />
      </View>
    </View>
  );
}

export default function SignUpScreen() {
  const options = useQuery({ queryKey: ["sign-up-options"], queryFn: () => api.get<Options>("/auth/sign-up/options") });
  const [form, setForm] = useState({
    fullName: "",
    employeeNo: "",
    departmentId: null as number | null,
    divisionId: null as number | null,
    position: "",
    email: "",
    username: "",
    password: "",
    confirm: "",
  });
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = useMutation({
    mutationFn: () => {
      const { confirm: _confirm, ...body } = form;
      return api.post<{ email: string }>("/auth/sign-up", { ...body, departmentId: form.departmentId ?? 0 });
    },
  });
  const errs = submit.error ? formErrors(submit.error) : null;
  const divisions = (options.data?.divisions ?? []).filter((d) => d.departmentId === form.departmentId);

  const onSubmit = () => {
    if (form.password !== form.confirm) {
      setConfirmError("The passwords do not match.");
      return;
    }
    setConfirmError("");
    submit.mutate();
  };

  if (submit.isSuccess) {
    return (
      <AuthLayout formWidth={420}>
        <CheckEmail email={submit.data.email} />
      </AuthLayout>
    );
  }

  const closed = !!options.data && !options.data.enabled;

  // The heading and the submit button stay put; only the fields scroll inside the card.
  return (
    <AuthLayout
      formWidth={460}
      header={
        <>
          <Pressable onPress={toSignIn} style={styles.back} accessibilityRole="link">
            <Icon name="chevronLeft" size={16} color={colors.primary} />
            <Text style={styles.backText}>Back to sign in</Text>
          </Pressable>
          <AuthHeading
            title="Create an account"
            subtitle="For CAGELCO II employees. After you confirm your email, the FRSD Secretary reviews your request and assigns your access."
          />
        </>
      }
      footer={
        closed ? null : (
          <>
            <Button label="Request account" size="lg" onPress={onSubmit} loading={submit.isPending} block
              confirm={{ title: "Send your account request?", message: `Please check your details first. A confirmation link will be sent to ${form.email || "your email address"}.`, confirmLabel: "Send request" }} />
            <Text style={styles.note}>Your request is recorded. Signing up does not give access until it is approved.</Text>
          </>
        )
      }
    >
      {closed ? (
        <View style={styles.section}>
          <Banner tone="warning" message="Account requests are currently turned off. Please contact the FRSD Secretary." />
        </View>
      ) : (
        <View style={styles.section}>
          {errs && <Banner message={errs.message} />}

          <Text style={styles.group}>About you</Text>
          <TextField label="Full name" required autoCapitalize="words" value={form.fullName} error={errs?.fields.fullName}
            onChangeText={(v) => setForm((f) => ({ ...f, fullName: v, username: usernameTouched ? f.username : suggestUsername(v) }))} />
          <View style={styles.row}>
            <View style={styles.col}>
              <TextField label="Employee ID" required autoCapitalize="characters" value={form.employeeNo} onChangeText={(v) => set("employeeNo", v)} error={errs?.fields.employeeNo} />
            </View>
            <View style={styles.col}>
              <TextField label="Position" value={form.position} onChangeText={(v) => set("position", v)} placeholder="Optional" error={errs?.fields.position} />
            </View>
          </View>
          <Select
            label="Department"
            required
            value={form.departmentId}
            placeholder={options.isPending ? "Loading…" : "Choose your department"}
            options={(options.data?.departments ?? []).map((d) => ({ value: d.id, label: d.name, hint: d.code }))}
            onChange={(v) => setForm((f) => ({ ...f, departmentId: v, divisionId: null }))}
            error={errs?.fields.departmentId}
          />
          {divisions.length > 0 && (
            <Select label="Division" value={form.divisionId} clearable options={divisions.map((d) => ({ value: d.id, label: d.name }))}
              onChange={(v) => set("divisionId", v)} error={errs?.fields.divisionId} />
          )}

          <Text style={styles.group}>Your sign-in</Text>
          <TextField label="Email address" required keyboardType="email-address" autoCapitalize="none" autoComplete="email"
            value={form.email} onChangeText={(v) => set("email", v)} hint="We send a confirmation link here." error={errs?.fields.email} />
          <TextField label="Username" required autoCapitalize="none" autoCorrect={false} value={form.username}
            onChangeText={(v) => { setUsernameTouched(true); set("username", v.toLowerCase()); }}
            hint="Letters, numbers, dots, dashes or underscores." error={errs?.fields.username} />
          <View style={styles.row}>
            <View style={styles.col}>
              <TextField label="Password" required password autoCapitalize="none" autoComplete="new-password" value={form.password}
                onChangeText={(v) => set("password", v)} hint="At least 10 characters, letters and numbers." error={errs?.fields.password} />
            </View>
            <View style={styles.col}>
              <TextField label="Confirm password" required password autoCapitalize="none" autoComplete="new-password" value={form.confirm}
                onChangeText={(v) => set("confirm", v)} error={confirmError} onSubmitEditing={onSubmit} />
            </View>
          </View>

        </View>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginBottom: spacing.lg },
  backText: { color: colors.primary, fontSize: font.size.sm, fontWeight: "600" },
  section: { gap: spacing.lg },
  group: { fontSize: font.size.xs, fontWeight: "600", color: colors.muted, letterSpacing: 0.6, textTransform: "uppercase", marginTop: spacing.xs },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  col: { flexGrow: 1, flexBasis: 180 },
  note: { color: colors.subtle, fontSize: font.size.xs, textAlign: "center", lineHeight: 17 },
  successIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  steps: { gap: spacing.md, marginVertical: spacing.xl, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  step: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  stepNo: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  stepNoText: { color: colors.onPrimary, fontSize: 11, fontWeight: "700" },
  stepText: { flex: 1, fontSize: font.size.sm, color: colors.text, lineHeight: 20 },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});
