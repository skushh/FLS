import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { SplashScreen, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { AuthProvider, useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { colors, fontFamily } from "@/theme/tokens";

SplashScreen.preventAutoHideAsync();

// Only the four weights the design uses (importing the package index would bundle all 18).
const FONTS = {
  [fontFamily.regular]: require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
  [fontFamily.medium]: require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf"),
  [fontFamily.semibold]: require("@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf"),
  [fontFamily.bold]: require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
};

/**
 * Route guards (Expo Router protected routes):
 * - signed out                     → sign-in, sign-up (account request)
 * - signed in, password change due → change-password
 * - signed in                      → the app
 * - anyone                         → verify-email (link from the sign-up email)
 *
 * Nothing is routed until the session check finishes. Evaluating the guards
 * earlier would treat everyone as signed out and bounce a refreshed page
 * (e.g. /users) to the start screen.
 */
function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { status, user } = useAuth();

  if (status === "loading" || !fontsReady) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  SplashScreen.hide();

  const signedIn = status === "signedIn" && !!user;
  const mustChange = signedIn && user.mustChangePassword;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn && !mustChange}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={mustChange}>
        <Stack.Screen name="change-password" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
      </Stack.Protected>
      {/* Opened from the emailed link, whether or not someone is signed in on this device. */}
      <Stack.Screen name="verify-email" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Don't retry permission or validation errors; they won't fix themselves.
            retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <StatusBar style="dark" />
        {/* If a font fails to load, carry on with the system font rather than blocking the app. */}
        <RootNavigator fontsReady={fontsLoaded || !!fontError} />
      </AuthProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
});
