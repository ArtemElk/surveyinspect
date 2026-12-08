import fs from 'node:fs';
import { q, one } from './db.js';

const API = 'https://cloud-api.yandex.net/v1/disk';
const token = () => process.env.YADISK_TOKEN;
export const diskEnabled = () => Boolean(token());
const ROOT = () => (process.env.YADISK_ROOT || 'disk:/Инспекции').replace(/\/+$/, '');

const clean = (s) => String(s || '').replace(/[\\/:*?"<>|«»]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'без названия';

export function folderFor(insp) {
  return `${ROOT()}/${insp.date}_${clean(insp.city)}_${clean(insp.ka)}_№${insp.id}`;
}

async function api(method, url, opts = {}) {
  const res = await fetch(API + url, { method, ...opts, headers: { Authorization: `OAuth ${token()}`, ...(opts.headers || {}) } });
  return res;
}

async function ensureFolder(path) {
  // Создаём каждый уровень пути; 409 = уже существует
  const parts = path.replace(/^disk:\//, '').split('/');
  let cur = 'disk:';
  for (const p of parts) {
    cur += '/' + p;
    const r = await api('PUT', `/resources?path=${encodeURIComponent(cur)}`);
    if (!r.ok && r.status !== 409) throw new Error(`Диск: не создать папку ${cur} (${r.status})`);
  }
}

async function uploadOne(localPath, diskPath) {
  const r = await api('GET', `/resources/upload?path=${encodeURIComponent(diskPath)}&overwrite=true`);
  if (!r.ok) throw new Error(`Диск: нет ссылки на загрузку (${r.status})`);
  const { href, method } = await r.json();
  const body = fs.readFileSync(localPath);
  const put = await fetch(href, { method: method || 'PUT', body });
  if (!put.ok) throw new Error(`Диск: загрузка не удалась (${put.status})`);
}

/** Выгрузить файл заявки на Яндекс Диск. Ошибки пишутся в files.disk_status, повтор — syncPending(). */
export async function pushFileToDisk(fileId, uploadsDir) {
  if (!diskEnabled()) {
    await q(`UPDATE files SET disk_status='off' WHERE id=$1`, [fileId]);
    return;
  }
  const f = await one(
    `SELECT f.*, i.date, i.city, i.ka, i.disk_folder, i.id AS insp_id
       FROM files f JOIN inspections i ON i.id=f.inspection_id WHERE f.id=$1`, [fileId]);
  if (!f) return;
  try {
    const folder = f.disk_folder || folderFor({ id: f.insp_id, date: f.date, city: f.city, ka: f.ka });
    const sub = `${folder}/${f.kind === 'doc' ? 'Документы' : 'Фото'}`;
    await ensureFolder(sub);
    if (!f.disk_folder) await q('UPDATE inspections SET disk_folder=$1 WHERE id=$2', [folder, f.insp_id]);
    const ext = (f.original_name.match(/\.[a-z0-9]{2,5}$/i) || [''])[0] || (f.mime === 'application/pdf' ? '.pdf' : '.jpg');
    const diskPath = `${sub}/${String(f.id).padStart(5, '0')}_${clean(f.original_name.replace(/\.[^.]+$/, ''))}${ext}`;
    await uploadOne(`${uploadsDir}/${f.stored_name}`, diskPath);
    await q(`UPDATE files SET disk_status='done', disk_path=$1 WHERE id=$2`, [diskPath, fileId]);
  } catch (e) {
    console.error('yadisk:', e.message);
    await q(`UPDATE files SET disk_status='error' WHERE id=$1`, [fileId]);
  }
}

/** Повторить выгрузку файлов, которые не ушли (нет связи, ошибка Диска). */
export async function syncPending(uploadsDir) {
  if (!diskEnabled()) return;
  const { rows } = await q(`SELECT id FROM files WHERE disk_status IN ('pending','error') ORDER BY id LIMIT 50`);
  for (const r of rows) await pushFileToDisk(r.id, uploadsDir);
}
