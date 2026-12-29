import { Slot } from "expo-router";

import { AppShell } from "@/features/shell/app-shell";

/** Every signed-in screen renders under the floating top menu. */
export default function AppLayout() {
  return (
    <AppShell>
      <Slot />
    </AppShell>
  );
}
