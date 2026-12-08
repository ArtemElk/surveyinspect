import { Expo } from 'expo-server-sdk';
import { q } from './db.js';

const expo = new Expo(process.env.EXPO_ACCESS_TOKEN ? { accessToken: process.env.EXPO_ACCESS_TOKEN } : {});

/**
 * Отправить push пользователям.
 * @param {{roles?: string[], userIds?: number[], exceptUserId?: number}} to
 * @param {{title: string, body: string, data?: object}} msg
 */
export async function notify(to, msg) {
  try {
    const conds = [];
    const params = [];
    if (to.roles?.length) { params.push(to.roles); conds.push(`u.role = ANY($${params.length})`); }
    if (to.userIds?.length) { params.push(to.userIds.filter(Boolean)); conds.push(`u.id = ANY($${params.length})`); }
    if (!conds.length) return;
    let sql = `SELECT t.token FROM push_tokens t JOIN users u ON u.id=t.user_id WHERE u.active AND (${conds.join(' OR ')})`;
    if (to.exceptUserId) { params.push(to.exceptUserId); sql += ` AND u.id <> $${params.length}`; }
    const { rows } = await q(sql, params);
    const messages = rows
      .map((r) => r.token)
      .filter((t) => Expo.isExpoPushToken(t))
      .map((token) => ({ to: token, sound: 'default', channelId: 'inspections', priority: 'high', ...msg }));
    for (const chunk of expo.chunkPushNotifications(messages)) {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      // Удаляем токены удалённых приложений
      tickets.forEach((t, i) => {
        if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered') {
          q('DELETE FROM push_tokens WHERE token=$1', [chunk[i].to]).catch(() => {});
        }
      });
    }
  } catch (e) {
    console.error('push error:', e.message);
  }
}
