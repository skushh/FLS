import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";

import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/text-field";
import { api, ApiError } from "@/lib/api";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { useAuth } from "./auth-context";

/** Shown after sign-in while the account still has a temporary password. */
export default function ChangePasswordScreen() {
  const { user, refresh, signOut } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!current) e.currentPassword = "Enter your current (temporary) password.";
    if (next.length < 10) e.newPassword = "Use at least 10 characters.";
    else if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) e.newPassword = "Use both letters and numbers.";
    if (confirm !== next) e.confirm = "The passwords do not match.";
    setErrors(e);
    setMessage("");
    if (Object.keys(e).length) return;

    setSaving(true);
    try {
      await api.post("/auth/change-password", { currentPassword: current, newPassword: next });
      await refresh(); // mustChangePassword becomes false → the guard opens the app
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage(err.message);
      } else setMessage("Could not change the password. Please try again.");
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            Choose a new password
          </Text>
          <Text style={styles.subtitle}>
            Hello {user?.fullName}. Your account is using a temporary password. Choose your own before continuing.
          </Text>
          {!!message && <Banner message={message} />}
          <TextField label="Current (temporary) password" value={current} onChangeText={setCurrent} password autoCapitalize="none" error={errors.currentPassword} />
          <TextField
            label="New password"
            value={next}
            onChangeText={setNext}
            password
            autoCapitalize="none"
            hint="At least 10 characters, with letters and numbers."
            error={errors.newPassword}
          />
          <TextField label="Confirm new password" value={confirm} onChangeText={setConfirm} password autoCapitalize="none" error={errors.confirm} onSubmitEditing={submit} />
          <Button label="Save and continue" onPress={submit} loading={saving} block
            confirm={{ title: "Change your password?", message: "From now on you sign in with the new password.", confirmLabel: "Change password" }} />
          <Button label="Sign out" variant="ghost" onPress={() => void signOut()} block
            confirm={{ title: "Sign out?", message: "Your password is not changed. You will need to sign in again." }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1, justifyContent: "center", padding: spacing.lg },
  card: { width: "100%", maxWidth: 440, alignSelf: "center", backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.divider, padding: spacing.xxl, gap: spacing.lg },
  title: { fontSize: font.size.xl, fontWeight: font.weight.heavy, color: colors.ink },
  subtitle: { fontSize: font.size.md, color: colors.muted, lineHeight: 20, marginTop: -spacing.sm },
});
