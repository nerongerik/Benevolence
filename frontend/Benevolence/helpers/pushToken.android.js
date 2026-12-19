import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { ANDROID_NOTIFICATION_CHANNEL_ID } from '../constants/notifications';
import { isNotificationChannelEnabled } from './notificationSync.mjs';
import { classifyNativeTokenError } from './pushTokenDiagnostics.mjs';
import { withRequestTimeout } from './requestTimeout.mjs';

const ensureChannel = () => Notifications.setNotificationChannelAsync(ANDROID_NOTIFICATION_CHANNEL_ID, {
    name: 'Wisdom / Мудрост',
    importance: Notifications.AndroidImportance.HIGH,
    enableVibrate: true,
    vibrationPattern: [0, 250, 200, 250],
    sound: null,
  });

const permissionState = permission => permission?.granted
  ? 'granted'
  : permission?.canAskAgain ? 'prompt' : 'denied';

export const getNotificationPermission = async () => {
  if (!Device.isDevice) return 'unavailable';
  try {
    return await withRequestTimeout(async () => {
      await ensureChannel();
      const permission = permissionState(await Notifications.getPermissionsAsync());
      if (permission !== 'granted') return permission;
      const channel = await Notifications.getNotificationChannelAsync(ANDROID_NOTIFICATION_CHANNEL_ID);
      return isNotificationChannelEnabled(channel) ? 'granted' : 'denied';
    }, { timeoutMs: 10000 });
  } catch {
    return 'unavailable';
  }
};

export const requestNotificationPermission = async () => {
  if (!Device.isDevice) return 'unavailable';
  try {
    return await withRequestTimeout(async () => {
      await ensureChannel();
      const current = await Notifications.getPermissionsAsync();
      const result = current.granted ? current : await Notifications.requestPermissionsAsync();
      if (!result.granted) return 'denied';
      const channel = await Notifications.getNotificationChannelAsync(ANDROID_NOTIFICATION_CHANNEL_ID);
      return isNotificationChannelEnabled(channel) ? 'granted' : 'denied';
    }, { timeoutMs: 10000 });
  } catch {
    return 'unavailable';
  }
};

export const getNativeFcmToken = async () => {
  if (!Device.isDevice) return { status: 'unavailable', token: null };
  try {
    return await withRequestTimeout(async () => {
      await ensureChannel();
      if (permissionState(await Notifications.getPermissionsAsync()) !== 'granted') {
        return { status: 'denied', token: null };
      }
      const token = await Notifications.getDevicePushTokenAsync();
      return token?.type === 'android' && typeof token.data === 'string' && token.data.trim()
        ? { status: 'ready', token: token.data.trim() }
        : { status: 'failed', token: null };
    }, { timeoutMs: 10000 });
  } catch (error) {
    const reason = classifyNativeTokenError(error);
    console.warn(`[notifications] Native token acquisition failed (${reason}).`);
    return { status: 'failed', token: null, reason };
  }
};

export const addNativeFcmTokenListener = callback => Notifications.addPushTokenListener(token => {
  if (token?.type === 'android' && typeof token.data === 'string' && token.data.trim()) callback(token.data.trim());
});

export const acquireNativeFcmToken = async () => {
  const permission = await requestNotificationPermission();
  return permission === 'granted'
    ? getNativeFcmToken()
    : { status: permission === 'denied' ? 'denied' : 'unavailable', token: null };
};
