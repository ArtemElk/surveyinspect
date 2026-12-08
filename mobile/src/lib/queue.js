import { useEffect, useState } from 'react';
import { uploadFile } from './api';

/**
 * Очередь загрузки фото: кадры уходят на сервер по одному в фоне,
 * пока эксперт продолжает снимать. Каждое задание — функция, которая готовит файл.
 */
const jobs = [];
const failed = {}; // inspectionId -> [{kind, make}]
const pending = {}; // inspectionId -> число
const lastError = {};
const listeners = new Set();
let running = false;

const emit = (inspectionId, uploaded = false) => listeners.forEach((fn) => fn(String(inspectionId), uploaded));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function enqueue(inspectionId, kind, makers) {
  const id = String(inspectionId);
  for (const make of makers) jobs.push({ id, kind, make });
  pending[id] = (pending[id] || 0) + makers.length;
  emit(id);
  run();
}

export function retryFailed(inspectionId) {
  const id = String(inspectionId);
  const list = failed[id] || [];
  failed[id] = [];
  lastError[id] = '';
  for (const j of list) { jobs.push({ id, kind: j.kind, make: j.make }); pending[id] = (pending[id] || 0) + 1; }
  emit(id);
  run();
}

async function run() {
  if (running) return;
  running = true;
  while (jobs.length) {
    const job = jobs.shift();
    let ok = false;
    let file = null;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        file = file || (await job.make());
        await uploadFile(job.id, job.kind, file);
        ok = true;
      } catch (e) {
        lastError[job.id] = e?.message || 'Ошибка загрузки';
        await sleep(1500 * (attempt + 1));
      }
    }
    pending[job.id] = Math.max(0, (pending[job.id] || 1) - 1);
    if (ok) { lastError[job.id] = ''; } else { (failed[job.id] ||= []).push({ kind: job.kind, make: async () => file || job.make() }); }
    emit(job.id, ok);
  }
  running = false;
}

/** Состояние очереди для заявки; onUploaded вызывается после каждого успешно загруженного файла. */
export function useUploadQueue(inspectionId, onUploaded) {
  const id = String(inspectionId);
  const snap = () => ({ pending: pending[id] || 0, failed: (failed[id] || []).length, error: lastError[id] || '' });
  const [state, setState] = useState(snap);
  useEffect(() => {
    const fn = (changed, uploaded) => {
      if (changed !== id) return;
      setState(snap());
      if (uploaded) onUploaded?.();
    };
    listeners.add(fn);
    setState(snap());
    return () => listeners.delete(fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, onUploaded]);
  return state;
}
