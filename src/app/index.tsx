import { useState } from "react";
import { Text, View } from "react-native";
import SignIn, { type AuthUser } from "@/features/auth/sign-in-screen";

export default function Index() {
  const [user, setUser] = useState<AuthUser | null>(null);

  if (!user) {
    return <SignIn onSignIn={setUser} onForgotPassword={() => {}} />;
  }

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Welcome, {user.username} ({user.role})</Text>
    </View>
  );
}