import fs from 'node:fs/promises';
import sharp from 'sharp';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Допустимый текст штампа: «08.12.2026 15:28» (присылает телефон, в его часовом поясе). */
export const validStamp = (v) => (typeof v === 'string' && /^[0-9.:\- ]{8,25}$/.test(v.trim()) ? v.trim() : null);

/**
 * Впечатать дату и время в правый нижний угол фото. Перезаписывает файл, возвращает новый размер.
 * Фото поворачивается по EXIF, чтобы штамп оказался в правильном углу.
 */
export async function stampFile(path, text) {
  const { data, info } = await sharp(path).rotate().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const size = Math.max(18, Math.round(Math.min(w, h) * 0.045));
  const charW = size * 0.62; // моноширинный шрифт: ширина предсказуема
  const padX = Math.round(size * 0.45);
  const padY = Math.round(size * 0.3);
  const margin = Math.round(size * 0.6);
  const boxW = Math.round(text.length * charW + padX * 2);
  const boxH = Math.round(size + padY * 2);
  const x = w - margin - boxW;
  const y = h - margin - boxH;
  const r = Math.round(size * 0.2);
  const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
  <rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="${r}" fill="#000" fill-opacity="0.55"/>
  <text x="${x + boxW - padX}" y="${y + padY + size * 0.82}" text-anchor="end"
        font-family="DejaVu Sans Mono" font-weight="bold" font-size="${size}" fill="#FFD54A">${esc(text)}</text>
</svg>`;
  const out = await sharp(data).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 88 }).toBuffer();
  await fs.writeFile(path, out);
  return out.length;
}
