import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Where the session token lives.
 * - Native (APK): the device's encrypted secure storage.
 * - Web: nowhere in JavaScript. The server sets an httpOnly cookie that page
 *   scripts cannot read, so these functions are no-ops there.
 */
const KEY = "fls.session";
const isWeb = Platform.OS === "web";

export const tokenStore = {
  get: async (): Promise<string | null> => (isWeb ? null : SecureStore.getItemAsync(KEY)),
  set: async (token: string) => {
    if (!isWeb) await SecureStore.setItemAsync(KEY, token);
  },
  clear: async () => {
    if (!isWeb) await SecureStore.deleteItemAsync(KEY);
  },
};
