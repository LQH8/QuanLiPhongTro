import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Supabase auth storage backed by the OS keystore (iOS Keychain / Android Keystore via expo-secure-store) — SEC-016.
 * The refresh token is no longer kept in plain AsyncStorage.
 *
 * SecureStore values have a practical size limit (~2 KB on some platforms) while a Supabase session JSON can be
 * larger, so values are split into chunks under `<key>.<n>` plus a `<key>.count` entry. No extra dependency is needed
 * (the "LargeSecureStore" AES pattern would require aes-js; chunking keeps everything inside the keystore instead).
 * Web builds (demo/export only) fall back to AsyncStorage because SecureStore is native-only.
 */
const CHUNK = 1800;
const native = Platform.OS === "ios" || Platform.OS === "android";

async function removeChunks(key: string): Promise<void> {
  const count = Number((await SecureStore.getItemAsync(`${key}.count`)) ?? "0");
  for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  await SecureStore.deleteItemAsync(`${key}.count`);
}

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    if (!native) return AsyncStorage.getItem(key);
    const count = Number((await SecureStore.getItemAsync(`${key}.count`)) ?? "0");
    if (!count) {
      // one-time migration from the old AsyncStorage location, then remove the plaintext copy
      const legacy = await AsyncStorage.getItem(key);
      if (legacy) {
        await this.setItem(key, legacy);
        await AsyncStorage.removeItem(key);
      }
      return legacy;
    }
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(`${key}.${i}`);
      if (part === null) return null; // incomplete write → treat as signed out
      parts.push(part);
    }
    return parts.join("");
  },
  async setItem(key: string, value: string): Promise<void> {
    if (!native) return AsyncStorage.setItem(key, value);
    await removeChunks(key);
    const n = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${key}.count`, String(n));
  },
  async removeItem(key: string): Promise<void> {
    if (!native) return AsyncStorage.removeItem(key);
    await removeChunks(key);
    await AsyncStorage.removeItem(key);
  },
};
