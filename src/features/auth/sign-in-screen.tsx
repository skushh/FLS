import { router, type Href } from "expo-router";
import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/feedback";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { ApiError } from "@/lib/api";
import { colors, font, spacing } from "@/theme/tokens";
import { useAuth } from "./auth-context";
import { AuthHeading, AuthLayout } from "./auth-layout";

export default function SignIn() {
  const { signIn } = useAuth();
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ message: string; pending: boolean } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const submit = async () => {
    if (loading) return;
    const next: typeof fieldErrors = {};
    if (!identifier.trim()) next.identifier = "Enter your username or email.";
    if (!password) next.password = "Enter your password.";
    setFieldErrors(next);
    setError(null);
    if (next.identifier || next.password) return;

    setLoading(true);
    try {
      await signIn(identifier.trim(), password);
      // The route guard switches to the app (or the password-change screen).
    } catch (err) {
      setLoading(false);
      setPassword("");
      setError(
        err instanceof ApiError
          ? { message: err.message, pending: err.code === "ACCOUNT_PENDING" }
          : { message: "Sign-in failed. Please try again.", pending: false },
      );
    }
  };

  return (
    <AuthLayout>
      <AuthHeading title="Sign in" subtitle="Welcome to the FRSD File Library System." />

      <View style={styles.fields}>
        {error && <Banner message={error.message} tone={error.pending ? "info" : "danger"} icon={error.pending ? "bell" : "alert"} />}
        <TextField
          label="Username or email"
          icon="user"
          size="lg"
          placeholder="e.g. jdelacruz or juan@cagelco2.com"
          value={identifier}
          onChangeText={(t) => {
            setIdentifier(t);
            setError(null);
            setFieldErrors((f) => ({ ...f, identifier: undefined }));
          }}
          error={fieldErrors.identifier}
          editable={!loading}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          keyboardType="email-address"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          submitBehavior="submit"
        />
        <TextField
          ref={passwordRef}
          label="Password"
          icon="lock"
          size="lg"
          password
          placeholder="Your password"
          value={password}
          onChangeText={(t) => {
            setPassword(t);
            setError(null);
            setFieldErrors((f) => ({ ...f, password: undefined }));
          }}
          error={fieldErrors.password}
          editable={!loading}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="password"
          onSubmitEditing={submit}
        />
        <Button label={loading ? "Signing in…" : "Sign in"} size="lg" onPress={submit} loading={loading} block />
      </View>

      <Pressable onPress={() => setShowHelp((s) => !s)} accessibilityRole="button" style={styles.helpLink}>
        <Text style={styles.link}>Forgot your password?</Text>
      </Pressable>
      {showHelp && (
        <Banner
          tone="info"
          icon="key"
          message="Ask the FRSD Secretary (system administrator) to reset it. You will receive a temporary password and choose a new one when you sign in."
        />
      )}

      <View style={styles.divider} />
      <View style={styles.createRow}>
        <Text style={styles.muted}>New to the system?</Text>
        <Pressable onPress={() => router.push("/sign-up" as Href)} accessibilityRole="link">
          <Text style={styles.link}>Create an account</Text>
        </Pressable>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 18, marginTop: 32 },
  helpLink: { alignSelf: "center", marginTop: 18, marginBottom: 10, padding: 4 },
  link: { color: colors.primary, fontSize: font.size.sm, fontWeight: "600" },
  muted: { color: colors.muted, fontSize: font.size.sm },
  divider: { height: 1, backgroundColor: colors.divider, marginTop: spacing.lg },
  createRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: spacing.lg },
});
