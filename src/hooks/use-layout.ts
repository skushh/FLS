import { useSyncExternalStore } from "react";
import { useWindowDimensions } from "react-native";

import { breakpoints } from "@/theme/tokens";

const noopSubscribe = () => () => {};

/**
 * True after hydration on web, always true on native. The web server render
 * uses the narrow layout so the first client render matches it.
 */
export const useIsClient = () => useSyncExternalStore(noopSubscribe, () => true, () => false);

/** Desktop/tablet layout (full menu labels, tables) vs. phone layout (icon menu, cards). */
export function useIsWide() {
  const { width } = useWindowDimensions();
  return useIsClient() && width >= breakpoints.wide;
}
