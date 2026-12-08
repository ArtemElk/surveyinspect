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
  form.append('files', { uri: file.uri, name: file.name, type: file.type });
  let res;
  try {
    res = await fetch(`${API_URL}/inspections/${inspectionId}/files`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: form,
    });
  } catch {
    throw new ApiError('Нет связи с сервером');
  }
  return handle(res);
}

export const fileSource = (id) => ({ uri: `${API_URL}/files/${id}`, headers: { Authorization: `Bearer ${token}` } });
