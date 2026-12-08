import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from './api';

let currentToken = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPush() {
  if (Platform.OS === 'android') {
    // Канал должен совпадать с channelId, который шлёт сервер
    await Notifications.setNotificationChannelAsync('inspections', {
      name: 'Заявки на инспекции',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#E2541C',
    });
  }
  if (!Device.isDevice) return null;
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) { console.warn('Нет EAS projectId: выполните eas init'); return null; }
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  currentToken = data;
  await api('/me/push-token', { method: 'POST', body: { token: data } });
  return data;
}

export async function unregisterPush() {
  if (currentToken) await api('/me/logout', { method: 'POST', body: { token: currentToken } });
  currentToken = null;
}
