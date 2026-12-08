import * as ImageManipulator from 'expo-image-manipulator';
import { ImageFormat, Skia, matchFont } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';

const MAX_SIDE = 2000;
const pad = (n) => String(n).padStart(2, '0');

export const stampText = (d) =>
  `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Дата из EXIF «2026:12:08 14:47:05» → Date или null */
export function exifDate(exif) {
  const v = exif?.DateTimeOriginal || exif?.DateTime;
  const m = typeof v === 'string' && v.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

/** Повернуть по EXIF, уменьшить до 2000 px и сохранить JPEG (ImageManipulator учитывает ориентацию). */
async function normalize(uri, width, height) {
  let ctx = ImageManipulator.manipulate(uri);
  if (Math.max(width || 0, height || 0) > MAX_SIDE) {
    ctx = ctx.resize((width || 0) >= (height || 0) ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE });
  }
  const img = await ctx.renderAsync();
  return img.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.92 });
}

/**
 * Подготовить фото к загрузке: уменьшить и впечатать дату и время в правый нижний угол.
 * Если впечатать не удалось, возвращает просто уменьшенное фото.
 */
export async function preparePhoto({ uri, width, height, fileName }, date) {
  const base = (fileName || `foto_${Date.now()}`).replace(/\.[^.]+$/, '');
  const norm = await normalize(uri, width, height);
  if (!date) return { uri: norm.uri, name: `${base}.jpg`, type: 'image/jpeg' };
  try {
    const data = await Skia.Data.fromURI(norm.uri);
    const img = Skia.Image.MakeImageFromEncoded(data);
    if (!img) throw new Error('decode');
    const w = img.width();
    const h = img.height();
    const surface = Skia.Surface.MakeOffscreen(w, h);
    if (!surface) throw new Error('surface');
    const canvas = surface.getCanvas();
    canvas.drawImage(img, 0, 0);

    const text = stampText(date);
    const size = Math.max(18, Math.round(Math.min(w, h) * 0.045));
    const font = matchFont({ fontFamily: 'sans-serif', fontSize: size, fontWeight: 'bold' });
    const tw = font.measureText(text).width;
    const padX = Math.round(size * 0.45);
    const padY = Math.round(size * 0.3);
    const margin = Math.round(size * 0.6);
    const boxW = tw + padX * 2;
    const boxH = size + padY * 2;
    const x = w - margin - boxW;
    const y = h - margin - boxH;

    const bg = Skia.Paint();
    bg.setColor(Skia.Color('rgba(0,0,0,0.55)'));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, boxW, boxH), size * 0.2, size * 0.2), bg);
    const fg = Skia.Paint();
    fg.setColor(Skia.Color('#FFD54A'));
    canvas.drawText(text, x + padX, y + padY + size * 0.82, fg, font);

    surface.flush();
    const bytes = surface.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 88);
    const out = new File(Paths.cache, `stamp_${Date.now()}_${Math.round(Math.random() * 1e6)}.jpg`);
    out.create({ overwrite: true });
    await out.write(bytes);
    return { uri: out.uri, name: `${base}.jpg`, type: 'image/jpeg' };
  } catch (e) {
    console.warn('stamp failed:', e?.message);
    return { uri: norm.uri, name: `${base}.jpg`, type: 'image/jpeg' };
  }
}
