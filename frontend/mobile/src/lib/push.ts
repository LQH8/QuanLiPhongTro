import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import { mutations } from "@smarthost/api-client";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode } from "./env";
import { STORAGE_KEYS } from "./storage-keys";
import { supabase } from "./supabase";

const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

/**
 * Push needs an installed build of the app (Expo Go cannot receive it on Android) that belongs to an EAS project.
 * Everywhere else the switch is hidden. Setup: docs/PUSH_NOTIFICATIONS.md.
 */
export const isPushAvailable =
  !isDemoMode && !!supabase && !!projectId && (Platform.OS === "android" || Platform.OS === "ios") && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

/** Loaded on demand: importing the module in Expo Go on Android already reports an error. */
export const loadNotifications = () => import("expo-notifications");

const failed = (message: string): ActionResult<never> => ({ ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message } });

async function registerToken(): Promise<ActionResult<{ id: string }>> {
  const Notifications = await loadNotifications();
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const result = await mutations.saveAppPushToken(supabase!, token);
  if (result.ok) await AsyncStorage.setItem(STORAGE_KEYS.pushToken, token);
  return result;
}

export async function isPushOn(): Promise<boolean> {
  if (!isPushAvailable || !(await AsyncStorage.getItem(STORAGE_KEYS.pushToken))) return false;
  const Notifications = await loadNotifications();
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Asks permission, then saves this phone for the signed-in renter. */
export async function turnPushOn(): Promise<ActionResult<{ id: string }>> {
  try {
    const Notifications = await loadNotifications();
    // Android 13+ shows the permission question only once a channel exists
    if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "Thông báo Homi", importance: Notifications.AndroidImportance.HIGH });
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return { ok: false, error: { code: "FORBIDDEN", message: "Điện thoại đang chặn thông báo của Homi. Mở Cài đặt của máy, chọn Homi rồi cho phép thông báo." } };
    return await registerToken();
  } catch {
    return failed("Chưa bật được thông báo. Kiểm tra kết nối mạng rồi thử lại.");
  }
}

export async function turnPushOff(): Promise<ActionResult<null>> {
  const token = await AsyncStorage.getItem(STORAGE_KEYS.pushToken);
  if (!token || !supabase) return { ok: true, data: null };
  try {
    const result = await mutations.removePushDevice(supabase, token);
    if (result.ok) await AsyncStorage.removeItem(STORAGE_KEYS.pushToken);
    return result;
  } catch {
    return failed("Chưa tắt được thông báo. Vui lòng thử lại.");
  }
}

/** The system can replace the token (reinstall, restore): save the current one again when the app opens. */
export async function refreshPushToken(): Promise<void> {
  try {
    if (await isPushOn()) await registerToken();
  } catch {
    // offline: tried again at the next start
  }
}

/** Call while still signed in. Never keeps someone from signing out: gives up after 3 seconds. */
export async function forgetPushOnSignOut(): Promise<void> {
  await Promise.race([turnPushOff().catch(() => null), new Promise((resolve) => setTimeout(resolve, 3000))]);
}
