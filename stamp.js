import * as ImageManipulator from 'expo-image-manipulator';

const MAX_SIDE = 2000;
const pad = (n) => String(n).padStart(2, '0');

/** Текст штампа: «08.12.2026 15:28» — по времени телефона. */
export const stampText = (d) =>
  `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Дата из EXIF «2026:12:08 14:47:05» → Date или null */
export function exifDate(exif) {
  const v = exif?.DateTimeOriginal || exif?.DateTime;
  const m = typeof v === 'string' && v.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

/**
 * Подготовить фото к загрузке: повернуть по EXIF, уменьшить до 2000 px, сжать в JPEG.
 * Дату и время в угол фото впечатывает сервер — сюда передаём только текст штампа.
 */
export async function preparePhoto({ uri, width, height, fileName }, date) {
  const base = (fileName || `foto_${Date.now()}`).replace(/\.[^.]+$/, '');
  const stamp = date ? stampText(date) : undefined;
  try {
    let ctx = ImageManipulator.manipulate(uri);
    if (Math.max(width || 0, height || 0) > MAX_SIDE) {
      ctx = ctx.resize((width || 0) >= (height || 0) ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE });
    }
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.85 });
    return { uri: out.uri, name: `${base}.jpg`, type: 'image/jpeg', stamp };
  } catch {
    return { uri, name: `${base}.jpg`, type: 'image/jpeg', stamp };
  }
}
