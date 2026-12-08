import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as DocumentPicker from 'expo-document-picker';
import { uploadFile } from './api';

const MAX_SIDE = 2000;

/** Уменьшить фото до 2000 px по длинной стороне и сжать в JPEG — быстрее грузится по мобильной сети. */
async function prepareImage(asset, i) {
  const base = (asset.fileName || `foto_${Date.now()}_${i}`).replace(/\.[^.]+$/, '');
  try {
    const w = asset.width || 0, h = asset.height || 0;
    let ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(w, h) > MAX_SIDE) ctx = ctx.resize(w >= h ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.8 });
    return { uri: out.uri, name: `${base}.jpg`, type: 'image/jpeg' };
  } catch {
    return { uri: asset.uri, name: asset.fileName || `${base}.jpg`, type: asset.mimeType || 'image/jpeg' };
  }
}

export async function takePhoto() {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Нет доступа к камере. Разрешите его в настройках телефона.');
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (r.canceled) return [];
  return Promise.all(r.assets.map(prepareImage));
}

export async function pickImages() {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 30, quality: 1 });
  if (r.canceled) return [];
  return Promise.all(r.assets.map(prepareImage));
}

/** Фото инспекции из галереи: сырые кадры с EXIF, чтобы впечатать дату съёмки. */
export async function pickPhotoAssets() {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 50, quality: 1, exif: true });
  return r.canceled ? [] : r.assets;
}

export async function pickPdf() {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], multiple: true, copyToCacheDirectory: true });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ uri: a.uri, name: a.name || 'документ.pdf', type: a.mimeType || 'application/pdf' }));
}

/** Загрузить файлы по одному; onProgress(done, total). Возвращает число неудачных. */
export async function uploadAll(inspectionId, kind, files, onProgress) {
  let failed = 0;
  for (let i = 0; i < files.length; i++) {
    onProgress?.(i, files.length);
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try { await uploadFile(inspectionId, kind, files[i]); ok = true; }
      catch { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); }
    }
    if (!ok) failed++;
  }
  onProgress?.(files.length, files.length);
  return failed;
}
