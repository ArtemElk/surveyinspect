import Constants from 'expo-constants';

export const API_URL = String(Constants.expoConfig?.extra?.apiUrl || '').replace(/\/+$/, '');

let token = null;
let onUnauthorized = () => {};
export const setToken = (t) => { token = t; };
export const getToken = () => token;
export const setOnUnauthorized = (fn) => { onUnauthorized = fn; };

export class ApiError extends Error {}

async function handle(res) {
  let body = null;
  try { body = await res.json(); } catch {}
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new ApiError(body?.error || `Ошибка сервера (${res.status})`);
  return body;
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Нет связи с сервером. Проверьте интернет.');
  }
  return handle(res);
}

/** Загрузить один файл ({uri, name, type}) к заявке. */
export async function uploadFile(inspectionId, kind, file) {
  const form = new FormData();
  form.append('kind', kind);
  if (file.stamp) form.append('stamp', file.stamp); // дату на фото впечатает сервер
  form.append('files', { uri: file.uri, name: file.name, type: file.type });
  // Глобальный fetch в Expo не умеет отправлять файлы вида {uri, name, type},
  // поэтому загрузку делаем через XMLHttpRequest React Native — он это поддерживает.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}/inspections/${inspectionId}/files`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = 120000;
    xhr.onload = () => {
      let body = null;
      try { body = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 401 && token) onUnauthorized();
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new ApiError(body?.error || `Ошибка сервера (${xhr.status})`));
    };
    xhr.onerror = () => reject(new ApiError('Нет связи с сервером'));
    xhr.ontimeout = () => reject(new ApiError('Сервер не ответил вовремя'));
    xhr.send(form);
  });
}

export const fileSource = (id) => ({ uri: `${API_URL}/files/${id}`, headers: { Authorization: `Bearer ${token}` } });
