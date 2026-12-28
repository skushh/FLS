import React, { useRef, useState, useSyncExternalStore } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle, Path, Rect, Text as SvgText } from "react-native-svg";

import { breakpoints, colors } from "@/theme/tokens";

const subscribeNoop = () => () => {};

export type Role = "admin" | "staff";

export interface AuthUser {
  username: string;
  role: Role;
}

interface SignInProps {
  onSignIn?: (user: AuthUser) => void;
  onForgotPassword?: () => void;
}

// TEMPORARY accounts — removed in Phase 2 when sign-in calls the API server.
// Never ship credentials in the client bundle.
const TEMP_ACCOUNTS: Record<string, { password: string; role: Role }> = {
  admin: { password: "admin123", role: "admin" },
  staff: { password: "staff123", role: "staff" },
};

// Page palette, derived from the shared design tokens.
const C = {
  primary: colors.primary,
  primaryDark: colors.primaryPressed,
  ink: colors.ink,
  accent: colors.primary,
  panel: colors.primaryTint,
  white: colors.surface,
  border: colors.border,
  text: colors.text,
  muted: colors.muted,
  danger: colors.danger,
  dangerBg: colors.dangerSoft,
  // Binder spine colors for the shelf illustration.
  green: "#22A05A",
  blue: "#3F6E5A",
  amber: "#A3B18A",
  shelf: "#8B9A90",
  markLight: "#86EFAC",
  markPaper: "#F0FDF4",
};

type IconName = "user" | "lock" | "eye" | "eyeOff";

function Icon({ name, color = C.muted, size = 20 }: { name: IconName; color?: string; size?: number }) {
  const p = {
    stroke: color,
    strokeWidth: 1.8,
    fill: "none",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "user" && (
        <>
          <Circle cx={12} cy={8} r={4} {...p} />
          <Path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" {...p} />
        </>
      )}
      {name === "lock" && (
        <>
          <Rect x={5} y={11} width={14} height={10} rx={2} {...p} />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" {...p} />
        </>
      )}
      {(name === "eye" || name === "eyeOff") && (
        <>
          <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" {...p} />
          <Circle cx={12} cy={12} r={3} {...p} />
        </>
      )}
      {name === "eyeOff" && <Path d="M4 4l16 16" {...p} />}
    </Svg>
  );
}

function Mark({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 44 44">
      <Rect x={0} y={0} width={44} height={44} rx={11} fill={C.ink} />
      <Rect x={9} y={11} width={14} height={7} rx={2} fill={C.accent} />
      <Rect x={9} y={15} width={26} height={19} rx={2.5} fill={C.markLight} />
      <Rect x={9} y={20} width={26} height={14} rx={2.5} fill={C.markPaper} />
    </Svg>
  );
}

type Box = { w: number; h: number; c: string; lift?: number; tag?: string };

const ROW_TOP: Box[] = [
  { w: 36, h: 92, c: C.primary },
  { w: 36, h: 100, c: C.ink },
  { w: 36, h: 88, c: C.accent },
  { w: 36, h: 96, c: C.green },
  { w: 36, h: 102, c: C.blue, lift: 18, tag: "B-3" },
  { w: 36, h: 90, c: C.ink },
  { w: 36, h: 98, c: C.primary },
  { w: 36, h: 86, c: C.amber },
  { w: 36, h: 94, c: C.green },
];

const ROW_BOTTOM: Box[] = [
  { w: 40, h: 96, c: C.ink },
  { w: 40, h: 88, c: C.blue },
  { w: 40, h: 100, c: C.accent },
  { w: 40, h: 92, c: C.primary },
  { w: 40, h: 98, c: C.green },
  { w: 40, h: 86, c: C.ink },
  { w: 40, h: 94, c: C.amber },
  { w: 40, h: 100, c: C.primary },
];

function boxElements(boxes: Box[], base: number, startX: number, keyPrefix: string) {
  let x = startX;
  return boxes.map((b, i) => {
    const bx = x;
    x += b.w + 6;
    const y = base - b.h - (b.lift ?? 0);
    return (
      <React.Fragment key={`${keyPrefix}${i}`}>
        <Rect x={bx} y={y} width={b.w} height={b.h} rx={3} fill={b.c} />
        <Rect x={bx + 5} y={y + 12} width={b.w - 10} height={22} rx={1.5} fill={C.white} />
        {b.tag ? (
          <SvgText x={bx + b.w / 2} y={y + 27} fontSize={10} fontWeight="700" fill={C.ink} textAnchor="middle">
            {b.tag}
          </SvgText>
        ) : (
          <>
            <Rect x={bx + 8} y={y + 20} width={b.w - 16} height={2} fill="#c9d1e0" />
            <Rect x={bx + 8} y={y + 25} width={(b.w - 16) * 0.6} height={2} fill="#c9d1e0" />
          </>
        )}
        <Circle cx={bx + b.w / 2} cy={y + b.h - 18} r={4.5} fill="rgba(0,0,0,0.25)" />
      </React.Fragment>
    );
  });
}

function Illustration({ width }: { width: number }) {
  return (
    <Svg width={width} height={(width * 300) / 400} viewBox="0 0 400 300">
      {boxElements(ROW_TOP, 140, 34, "t")}
      <Rect x={14} y={140} width={372} height={10} rx={2} fill={C.shelf} />
      {boxElements(ROW_BOTTOM, 290, 22, "b")}
      <Rect x={14} y={290} width={372} height={10} rx={2} fill={C.shelf} />
    </Svg>
  );
}

export default function SignIn({ onSignIn, onForgotPassword }: SignInProps) {
  const { width } = useWindowDimensions();
  // The server render (web) always uses the narrow layout; the client switches
  // after hydration, so both first renders match (avoids a hydration error).
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const wide = isClient && width >= breakpoints.wide;

  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<"username" | "password" | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (loading) return;

    const nextErrors: { username?: string; password?: string } = {};
    if (!username.trim()) nextErrors.username = "Enter your username.";
    if (!password) nextErrors.password = "Enter your password.";
    setFieldErrors(nextErrors);
    setError("");
    if (nextErrors.username || nextErrors.password) return;

    setLoading(true);
    // Simulated check. Replace with a real request to your server later.
    await new Promise((resolve) => setTimeout(resolve, 700));

    const account = TEMP_ACCOUNTS[username.trim().toLowerCase()];
    if (!account || account.password !== password) {
      setLoading(false);
      setError("Username or password is incorrect. Check both and try again.");
      return;
    }
    onSignIn?.({ username: username.trim(), role: account.role });
  };

  const usernameInvalid = !!fieldErrors.username || !!error;
  const passwordInvalid = !!fieldErrors.password || !!error;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.page, wide && styles.pageWide]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Left: illustration panel (wide screens only) */}
        {wide && (
          <View style={styles.panel}>
            <View style={styles.panelBrand}>
              <Mark />
              <Text style={styles.panelBrandText}>FRSD</Text>
            </View>

            <View style={styles.panelMiddle}>
              <Illustration width={Math.min(460, width * 0.38)} />
            </View>

            <View style={styles.panelBottom}>
              <View style={styles.accentBar} />
              <Text style={styles.panelTitle}>Every File in Its Place</Text>
              <Text style={styles.panelText}>
                Find where a file is kept, and follow it as it moves from one
                shelf to another.
              </Text>
              <Text style={styles.panelFoot}>CAGELCO II. Authorized personnel only.</Text>
            </View>
          </View>
        )}

        {/* Right: form */}
        <View style={[styles.formSide, wide && styles.formSideWide]}>
          {!wide && (
            <View style={styles.mobileBrand}>
              <Mark />
              <View>
                <Text style={styles.mobileOrg}>FRSD</Text>
                <Text style={styles.mobileSystem}>File Library System</Text>
              </View>
            </View>
          )}

          <View style={styles.form}>
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Sign in to find and track your files.
            </Text>

            <Text style={styles.label}>Username</Text>
            <View>
              <View style={styles.leadIcon} pointerEvents="none">
                <Icon name="user" color={focused === "username" ? C.primary : C.muted} />
              </View>
              <TextInput
                style={[
                  styles.input,
                  focused === "username" && styles.inputFocused,
                  usernameInvalid && styles.inputInvalid,
                ]}
                placeholder="Your username"
                placeholderTextColor="#98a2b6"
                value={username}
                onChangeText={(t) => {
                  setUsername(t);
                  setError("");
                  setFieldErrors((f) => ({ ...f, username: undefined }));
                }}
                onFocus={() => setFocused("username")}
                onBlur={() => setFocused(null)}
                editable={!loading}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                blurOnSubmit={false}
              />
            </View>
            {!!fieldErrors.username && (
              <Text style={styles.fieldError}>{fieldErrors.username}</Text>
            )}

            <Text style={[styles.label, styles.labelGap]}>Password</Text>
            <View>
              <View style={styles.leadIcon} pointerEvents="none">
                <Icon name="lock" color={focused === "password" ? C.primary : C.muted} />
              </View>
              <TextInput
                ref={passwordRef}
                style={[
                  styles.input,
                  styles.passwordInput,
                  focused === "password" && styles.inputFocused,
                  passwordInvalid && styles.inputInvalid,
                ]}
                placeholder="Your password"
                placeholderTextColor="#98a2b6"
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  setError("");
                  setFieldErrors((f) => ({ ...f, password: undefined }));
                }}
                onFocus={() => setFocused("password")}
                onBlur={() => setFocused(null)}
                editable={!loading}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                onSubmitEditing={handleSubmit}
              />
              <Pressable
                style={styles.eye}
                onPress={() => setShowPassword((s) => !s)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
              >
                <Icon name={showPassword ? "eyeOff" : "eye"} />
              </Pressable>
            </View>
            {!!fieldErrors.password && (
              <Text style={styles.fieldError}>{fieldErrors.password}</Text>
            )}

            {!!error && (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            )}

            <Pressable
              style={({ pressed }) => [
                styles.submit,
                pressed && styles.submitPressed,
                loading && styles.submitDisabled,
              ]}
              onPress={handleSubmit}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading, busy: loading }}
            >
              <Text style={styles.submitText}>{loading ? "Signing in…" : "Sign in"}</Text>
            </Pressable>

            <View style={styles.linkRow}>
              <Text style={styles.linkMuted}>{"Can't get in? "}</Text>
              <Pressable onPress={() => onForgotPassword?.()}>
                <Text style={styles.link}>Reset your password</Text>
              </Pressable>
            </View>
          </View>

          {!wide && <Text style={styles.footer}>Authorized personnel only.</Text>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: C.white },
  page: { flexGrow: 1, backgroundColor: C.white },
  pageWide: { flexDirection: "row" },

  /* left panel */
  panel: { flex: 1, backgroundColor: C.panel, padding: 40, justifyContent: "space-between" },
  panelBrand: { flexDirection: "row", alignItems: "center", gap: 12 },
  panelBrandText: { color: C.ink, fontWeight: "700", fontSize: 20, letterSpacing: 1 },
  panelMiddle: { alignItems: "center", paddingVertical: 24 },
  panelBottom: { maxWidth: 440 },
  accentBar: { width: 48, height: 3, backgroundColor: C.accent, marginBottom: 18 },
  panelTitle: { color: C.ink, fontWeight: "800", fontSize: 34, lineHeight: 40 },
  panelText: { color: C.muted, fontSize: 16, lineHeight: 24, marginTop: 10 },
  panelFoot: { color: "#8590a6", fontSize: 13, marginTop: 28 },

  /* right side */
  formSide: { flexGrow: 1, padding: 24, paddingTop: 48 },
  formSideWide: { flex: 1, padding: 48, justifyContent: "center" },
  mobileBrand: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 32 },
  mobileOrg: { color: C.accent, fontSize: 12, letterSpacing: 2.5, fontWeight: "700" },
  mobileSystem: { color: C.ink, fontWeight: "700", fontSize: 18, marginTop: 2 },

  form: { width: "100%", maxWidth: 420, alignSelf: "center" },
  title: { color: C.ink, fontWeight: "800", fontSize: 32 },
  subtitle: { color: C.muted, fontSize: 15, lineHeight: 22, marginTop: 6, marginBottom: 30 },

  label: { color: C.ink, fontWeight: "600", fontSize: 14, marginBottom: 8 },
  labelGap: { marginTop: 20 },
  leadIcon: { position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center", zIndex: 1 },
  input: {
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.border,
    borderRadius: 10,
    paddingLeft: 44,
    paddingRight: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: C.text,
  },
  passwordInput: { paddingRight: 48 },
  inputFocused: { borderColor: C.primary },
  inputInvalid: { borderColor: C.danger },
  eye: { position: "absolute", right: 6, top: 0, bottom: 0, width: 40, alignItems: "center", justifyContent: "center" },
  fieldError: { color: C.danger, fontSize: 13, marginTop: 6 },

  error: {
    color: C.danger,
    backgroundColor: C.dangerBg,
    borderLeftWidth: 3,
    borderLeftColor: C.danger,
    borderRadius: 4,
    padding: 10,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 18,
  },
  submit: {
    backgroundColor: C.primary,
    paddingVertical: 15,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 28,
  },
  submitPressed: { backgroundColor: C.primaryDark },
  submitDisabled: { opacity: 0.7 },
  submitText: { color: C.white, fontWeight: "700", fontSize: 16, letterSpacing: 0.3 },

  linkRow: { flexDirection: "row", alignItems: "center", marginTop: 22 },
  linkMuted: { color: C.muted, fontSize: 14 },
  link: { color: C.primary, fontSize: 14, fontWeight: "600" },
  footer: { color: C.muted, fontSize: 13, textAlign: "center", marginTop: 32 },
});