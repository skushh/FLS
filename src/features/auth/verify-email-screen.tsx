import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { api, ApiError } from "@/lib/api";
import { colors, spacing } from "@/theme/tokens";
import { useAuth } from "./auth-context";
import { AuthHeading, AuthLayout } from "./auth-layout";

/** Opened from the link in the sign-up email. Confirms the address exactly once. */
export default function VerifyEmailScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  // The link can be opened in a browser where someone is already signed in. The
  // sign-in and sign-up pages are closed to signed-in users, so send them home instead.
  // A signed-in account with a password change due can only open the change-password page.
  const { status, user } = useAuth();
  const signedIn = status === "signedIn";
  const mustChange = signedIn && !!user?.mustChangePassword;
  const leave = () => router.replace((mustChange ? "/change-password" : signedIn ? "/" : "/sign-in") as Href);
  const leaveLabel = mustChange ? "Continue to set your password" : signedIn ? "Go to the dashboard" : "Back to sign in";
  const verify = useQuery({
    queryKey: ["verify-email", token],
    queryFn: () => api.post<{ fullName: string }>("/auth/sign-up/verify", { token }),
    enabled: !!token,
    // The link can be used only once: never refetch automatically.
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const failed = !token || verify.isError;
  const expired = verify.error instanceof ApiError && verify.error.code === "LINK_EXPIRED";

  return (
    <AuthLayout formWidth={420}>
      {verify.isPending && !!token ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <AuthHeading title="Confirming your email…" />
        </View>
      ) : failed ? (
        <View>
          <View style={[styles.icon, { backgroundColor: colors.dangerSoft }]}>
            <Icon name="alert" size={26} color={colors.danger} />
          </View>
          <AuthHeading
            title={expired ? "This link has expired" : "This link can't be used"}
            subtitle={
              expired
                ? "Confirmation links are valid for a limited time. Please submit a new account request."
                : "It may have been used already or copied incompletely. If you already confirmed your email, your request is waiting for approval."
            }
          />
          <View style={styles.actions}>
            {signedIn ? (
              <Button label={leaveLabel} onPress={leave} size="lg" block />
            ) : (
              <>
                <Button label="Create a new request" onPress={() => router.replace("/sign-up" as Href)} size="lg" block />
                <Button label={leaveLabel} variant="ghost" onPress={leave} block />
              </>
            )}
          </View>
        </View>
      ) : (
        <View>
          <View style={styles.icon}>
            <Icon name="check" size={26} color={colors.primary} />
          </View>
          <AuthHeading
            title="Email confirmed"
            subtitle={`Thank you, ${verify.data?.fullName ?? ""}. Your request is now with the FRSD Secretary. You will receive an email as soon as your account is approved.`}
          />
          <View style={styles.actions}>
            <Button label={leaveLabel} onPress={leave} size="lg" block />
          </View>
        </View>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", gap: spacing.lg },
  icon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  actions: { gap: spacing.sm, marginTop: spacing.xxl },
});
