import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { q, one, migrate } from './db.js';
import { sign, requireAuth, requireAdmin, publicUser } from './auth.js';
import { notify } from './push.js';
import { pushFileToDisk, syncPending, diskEnabled } from './yadisk.js';
import { stampFile, validStamp } from './stamp.js';

for (const k of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[k]) { console.error(`Не задана переменная ${k} (см. .env.example)`); process.exit(1); }
}

const UPLOADS = path.resolve(process.env.UPLOADS_DIR || './uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const STATUS = { new: 'Новая', work: 'В работе', done: 'Выполнена', cancel: 'Отменена' };
const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const shortDate = (d) => { const [, m, day] = d.split('-').map(Number); return `${day} ${MON[m - 1]}`; };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const text = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v));

async function logEvent(inspId, userId, txt) {
  await q('INSERT INTO events (inspection_id, user_id, text) VALUES ($1,$2,$3)', [inspId, userId, txt]);
  await q('UPDATE inspections SET updated_at=now() WHERE id=$1', [inspId]);
}

const INSP_SELECT = `
  SELECT i.*, a.full_name AS assignee_name, c.full_name AS creator_name,
    (SELECT count(*)::int FROM files f WHERE f.inspection_id=i.id AND f.kind='doc')   AS doc_count,
    (SELECT count(*)::int FROM files f WHERE f.inspection_id=i.id AND f.kind='photo') AS photo_count,
    (SELECT count(*)::int FROM comments m WHERE m.inspection_id=i.id)                 AS comment_count
  FROM inspections i
  LEFT JOIN users a ON a.id=i.assignee_id
  LEFT JOIN users c ON c.id=i.created_by`;

const shapeInsp = (r) => ({
  id: r.id, date: r.date, city: r.city, ka: r.ka, cargo: r.cargo, info: r.info, status: r.status,
  assignee: r.assignee_id ? { id: r.assignee_id, fullName: r.assignee_name } : null,
  createdBy: r.creator_name, diskFolder: r.disk_folder,
  docCount: r.doc_count, photoCount: r.photo_count, commentCount: r.comment_count,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

const getInsp = async (id) => { const r = await one(`${INSP_SELECT} WHERE i.id=$1`, [id]); return r && shapeInsp(r); };

// ---------- Авторизация ----------
app.get('/health', (req, res) => res.json({ ok: true, disk: diskEnabled() }));

app.post('/auth/register', wrap(async (req, res) => {
  const { login, password, fullName, invite } = req.body || {};
  if (!process.env.INVITE_CODE || invite !== process.env.INVITE_CODE) return res.status(400).json({ error: 'Неверный код приглашения' });
  const l = text(login, 64).toLowerCase();
  const n = text(fullName, 120);
  if (!/^[a-z0-9._-]{3,64}$/.test(l)) return res.status(400).json({ error: 'Логин: латиница, цифры, . _ -, от 3 символов' });
  if (String(password || '').length < 6) return res.status(400).json({ error: 'Пароль — не короче 6 символов' });
  if (n.split(/\s+/).length < 2) return res.status(400).json({ error: 'Укажите ФИО полностью' });
  if (await one('SELECT 1 FROM users WHERE login=$1', [l])) return res.status(400).json({ error: 'Такой логин уже занят' });
  const user = await one(
    `INSERT INTO users (login, password_hash, full_name, role) VALUES ($1,$2,$3,'expert') RETURNING *`,
    [l, await bcrypt.hash(password, 10), n]);
  notify({ roles: ['admin'] }, { title: 'Новый эксперт', body: `${n} зарегистрировался в приложении` });
  res.json({ token: sign(user), user: publicUser(user) });
}));

app.post('/auth/login', wrap(async (req, res) => {
  const { login, password } = req.body || {};
  const user = await one('SELECT * FROM users WHERE login=$1', [text(login, 64).toLowerCase()]);
  if (!user || !(await bcrypt.compare(String(password || ''), user.password_hash))) return res.status(400).json({ error: 'Неверный логин или пароль' });
  if (!user.active) return res.status(403).json({ error: 'Учётная запись отключена администратором' });
  res.json({ token: sign(user), user: publicUser(user) });
}));

app.get('/me', requireAuth, (req, res) => res.json(publicUser(req.user)));

app.patch('/me', requireAuth, wrap(async (req, res) => {
  const n = text(req.body?.fullName, 120);
  if (n.split(/\s+/).length < 2) return res.status(400).json({ error: 'Укажите ФИО полностью' });
  const u = await one('UPDATE users SET full_name=$1 WHERE id=$2 RETURNING *', [n, req.user.id]);
  res.json(publicUser(u));
}));

app.post('/me/push-token', requireAuth, wrap(async (req, res) => {
  const t = text(req.body?.token, 300);
  if (!t) return res.status(400).json({ error: 'Нет токена' });
  await q(`INSERT INTO push_tokens (token, user_id) VALUES ($1,$2)
           ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id, updated_at=now()`, [t, req.user.id]);
  res.json({ ok: true });
}));

app.post('/me/logout', requireAuth, wrap(async (req, res) => {
  if (req.body?.token) await q('DELETE FROM push_tokens WHERE token=$1', [String(req.body.token)]);
  res.json({ ok: true });
}));

// ---------- Пользователи (админ) ----------
app.get('/users', requireAuth, requireAdmin, wrap(async (req, res) => {
  const { rows } = await q('SELECT id, login, full_name, role, active, created_at FROM users ORDER BY role, full_name');
  res.json(rows.map((u) => ({ ...publicUser(u), active: u.active, createdAt: u.created_at })));
}));

app.patch('/users/:id', requireAuth, requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'Нельзя менять свою учётную запись здесь' });
  const { active, role } = req.body || {};
  if (typeof active === 'boolean') await q('UPDATE users SET active=$1 WHERE id=$2', [active, id]);
  if (role === 'admin' || role === 'expert') await q('UPDATE users SET role=$1 WHERE id=$2', [role, id]);
  if (active === false) await q('DELETE FROM push_tokens WHERE user_id=$1', [id]);
  res.json({ ok: true });
}));

// ---------- Заявки ----------
app.get('/inspections', requireAuth, wrap(async (req, res) => {
  const { status } = req.query;
  let where = '';
  if (status === 'active') where = `WHERE i.status IN ('new','work')`;
  else if (STATUS[status]) where = `WHERE i.status='${status}'`;
  const order = status === 'done' || status === 'cancel' ? 'i.date DESC, i.id DESC' : 'i.date ASC, i.id ASC';
  const { rows } = await q(`${INSP_SELECT} ${where} ORDER BY ${order} LIMIT 500`);
  const counts = await one(`SELECT
      count(*) FILTER (WHERE status='new')::int AS new,
      count(*) FILTER (WHERE status='work')::int AS work,
      count(*) FILTER (WHERE status<>'cancel' AND date=$1::date)::int AS today
    FROM inspections`, [req.query.today && isDate(req.query.today) ? req.query.today : new Date().toISOString().slice(0, 10)]);
  res.json({ items: rows.map(shapeInsp), counts });
}));

app.post('/inspections', requireAuth, requireAdmin, wrap(async (req, res) => {
  const b = req.body || {};
  if (!isDate(b.date)) return res.status(400).json({ error: 'Укажите дату' });
  const v = { city: text(b.city, 120), ka: text(b.ka, 200), cargo: text(b.cargo, 300), info: text(b.info, 4000) };
  if (!v.city || !v.ka || !v.cargo) return res.status(400).json({ error: 'Заполните город, КА и груз' });
  const r = await one(
    `INSERT INTO inspections (date, city, ka, cargo, info, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [b.date, v.city, v.ka, v.cargo, v.info, req.user.id]);
  await logEvent(r.id, req.user.id, 'Заявка создана');
  const insp = await getInsp(r.id);
  notify({ roles: ['expert'], exceptUserId: req.user.id }, {
    title: 'Новая инспекция', body: `${shortDate(insp.date)} · ${insp.city} · ${insp.ka} · ${insp.cargo}`, data: { inspectionId: insp.id },
  });
  res.json(insp);
}));

app.get('/inspections/:id', requireAuth, wrap(async (req, res) => {
  const insp = await getInsp(Number(req.params.id));
  if (!insp) return res.status(404).json({ error: 'Заявка не найдена' });
  const files = (await q(`SELECT f.id, f.kind, f.original_name, f.mime, f.size, f.disk_status, f.created_at, u.full_name
      FROM files f LEFT JOIN users u ON u.id=f.uploaded_by WHERE f.inspection_id=$1 ORDER BY f.id`, [insp.id])).rows
    .map((f) => ({ id: f.id, kind: f.kind, name: f.original_name, mime: f.mime, size: f.size, diskStatus: f.disk_status, by: f.full_name, createdAt: f.created_at }));
  const comments = (await q(`SELECT c.id, c.text, c.created_at, c.user_id, u.full_name
      FROM comments c LEFT JOIN users u ON u.id=c.user_id WHERE c.inspection_id=$1 ORDER BY c.id`, [insp.id])).rows
    .map((c) => ({ id: c.id, text: c.text, by: c.full_name || 'Удалённый пользователь', userId: c.user_id, createdAt: c.created_at }));
  const events = (await q(`SELECT e.text, e.created_at, u.full_name FROM events e LEFT JOIN users u ON u.id=e.user_id
      WHERE e.inspection_id=$1 ORDER BY e.id DESC LIMIT 30`, [insp.id])).rows
    .map((e) => ({ text: e.text, by: e.full_name, createdAt: e.created_at }));
  res.json({ ...insp, files, comments, events });
}));

app.patch('/inspections/:id', requireAuth, requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const cur = await getInsp(id);
  if (!cur) return res.status(404).json({ error: 'Заявка не найдена' });
  const b = req.body || {};
  const v = {
    date: isDate(b.date) ? b.date : cur.date, city: text(b.city ?? cur.city, 120), ka: text(b.ka ?? cur.ka, 200),
    cargo: text(b.cargo ?? cur.cargo, 300), info: text(b.info ?? cur.info, 4000),
  };
  if (!v.city || !v.ka || !v.cargo) return res.status(400).json({ error: 'Заполните город, КА и груз' });
  await q('UPDATE inspections SET date=$1, city=$2, ka=$3, cargo=$4, info=$5 WHERE id=$6', [v.date, v.city, v.ka, v.cargo, v.info, id]);
  await logEvent(id, req.user.id, 'Заявка изменена');
  const insp = await getInsp(id);
  const to = insp.assignee ? { userIds: [insp.assignee.id] } : insp.status === 'new' ? { roles: ['expert'] } : null;
  if (to) notify({ ...to, exceptUserId: req.user.id }, { title: 'Заявка изменена', body: `${shortDate(insp.date)} · ${insp.city} · ${insp.ka}`, data: { inspectionId: id } });
  res.json(insp);
}));

app.delete('/inspections/:id', requireAuth, requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await q('SELECT stored_name FROM files WHERE inspection_id=$1', [id]);
  await q('DELETE FROM inspections WHERE id=$1', [id]);
  rows.forEach((f) => fs.rm(path.join(UPLOADS, f.stored_name), { force: true }, () => {}));
  res.json({ ok: true });
}));

app.post('/inspections/:id/take', requireAuth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  // Атомарно: взять может только один
  const r = await one(`UPDATE inspections SET status='work', assignee_id=$1, updated_at=now()
                       WHERE id=$2 AND status='new' RETURNING id`, [req.user.id, id]);
  if (!r) {
    const cur = await getInsp(id);
    if (!cur) return res.status(404).json({ error: 'Заявка не найдена' });
    return res.status(409).json({ error: cur.assignee ? `Заявку уже взял(а) ${cur.assignee.fullName}` : 'Заявку нельзя взять в этом статусе' });
  }
  await logEvent(id, req.user.id, `${req.user.full_name} взял(а) в работу`);
  const insp = await getInsp(id);
  notify({ roles: ['admin'], exceptUserId: req.user.id }, { title: 'Заявка в работе', body: `${req.user.full_name}: ${insp.ka}, ${shortDate(insp.date)}`, data: { inspectionId: id } });
  res.json(insp);
}));

app.post('/inspections/:id/status', requireAuth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!STATUS[status]) return res.status(400).json({ error: 'Неизвестный статус' });
  const cur = await getInsp(id);
  if (!cur) return res.status(404).json({ error: 'Заявка не найдена' });
  const isAdmin = req.user.role === 'admin';
  const isAssignee = cur.assignee?.id === req.user.id;
  if (!isAdmin && !isAssignee) return res.status(403).json({ error: 'Статус меняет исполнитель заявки' });
  if (status === 'work' && !cur.assignee) return res.status(400).json({ error: 'Сначала нужно взять заявку в работу' });
  const assignee = status === 'new' ? null : cur.assignee?.id ?? null;
  await q('UPDATE inspections SET status=$1, assignee_id=$2 WHERE id=$3', [status, assignee, id]);
  await logEvent(id, req.user.id, `Статус: ${STATUS[status]}`);
  const insp = await getInsp(id);
  notify({ roles: ['admin'], userIds: [cur.assignee?.id], exceptUserId: req.user.id },
    { title: `${STATUS[status]}: ${insp.ka}`, body: `${req.user.full_name} · ${shortDate(insp.date)} · ${insp.city}`, data: { inspectionId: id } });
  if (status === 'new') notify({ roles: ['expert'], exceptUserId: req.user.id }, { title: 'Заявка снова свободна', body: `${shortDate(insp.date)} · ${insp.city} · ${insp.ka}`, data: { inspectionId: id } });
  res.json(insp);
}));

app.post('/inspections/:id/comments', requireAuth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const t = text(req.body?.text, 4000);
  if (!t) return res.status(400).json({ error: 'Пустой комментарий' });
  const cur = await getInsp(id);
  if (!cur) return res.status(404).json({ error: 'Заявка не найдена' });
  await q('INSERT INTO comments (inspection_id, user_id, text) VALUES ($1,$2,$3)', [id, req.user.id, t]);
  await q('UPDATE inspections SET updated_at=now() WHERE id=$1', [id]);
  notify({ roles: ['admin'], userIds: [cur.assignee?.id], exceptUserId: req.user.id },
    { title: `Комментарий: ${cur.ka}`, body: `${req.user.full_name}: ${t.slice(0, 140)}`, data: { inspectionId: id } });
  res.json({ ok: true });
}));

// ---------- Файлы ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex')),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 30 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype) || file.mimetype === 'application/pdf'),
});

app.post('/inspections/:id/files', requireAuth, upload.array('files', 30), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const kind = req.body?.kind === 'doc' ? 'doc' : 'photo';
  const cur = await getInsp(id);
  const files = req.files || [];
  if (!cur) { files.forEach((f) => fs.rm(f.path, { force: true }, () => {})); return res.status(404).json({ error: 'Заявка не найдена' }); }
  if (!files.length) return res.status(400).json({ error: 'Нет файлов (допустимы фото и PDF)' });
  const ids = [];
  const stamp = kind === 'photo' ? validStamp(req.body?.stamp) : null;
  for (const f of files) {
    const name = Buffer.from(f.originalname, 'latin1').toString('utf8');
    let { mimetype, size } = f;
    // Дата и время съёмки в правом нижнем углу фото
    if (stamp && /^image\//.test(mimetype)) {
      try { size = await stampFile(f.path, stamp); mimetype = 'image/jpeg'; } catch (e) { console.error('stamp:', e.message); }
    }
    const r = await one(`INSERT INTO files (inspection_id, kind, original_name, mime, size, stored_name, uploaded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [id, kind, name, mimetype, size, f.filename, req.user.id]);
    ids.push(r.id);
  }
  await logEvent(id, req.user.id, `${kind === 'doc' ? 'Документы' : 'Фото'}: +${files.length}`);
  res.json({ ok: true, ids });
  // Выгрузка на Яндекс Диск — после ответа, чтобы телефон не ждал
  for (const fid of ids) await pushFileToDisk(fid, UPLOADS);
  if (kind === 'photo') notify({ roles: ['admin'], exceptUserId: req.user.id },
    { title: `Фото: ${cur.ka}`, body: `${req.user.full_name} загрузил(а) ${files.length} фото`, data: { inspectionId: id } });
}));

// Короткая ссылка на файл (10 минут) — чтобы открыть PDF во внешнем просмотрщике без заголовка авторизации
app.get('/files/:id/link', requireAuth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const sig = jwt.sign({ fid: id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  res.json({ path: `/files/${id}?sig=${sig}` });
}));

const fileAuth = (req, res, next) => {
  if (req.query.sig) {
    try { const { fid } = jwt.verify(String(req.query.sig), process.env.JWT_SECRET); if (fid === Number(req.params.id)) return next(); } catch {}
    return res.status(401).json({ error: 'Ссылка устарела' });
  }
  return requireAuth(req, res, next);
};

app.get('/files/:id', fileAuth, wrap(async (req, res) => {
  const f = await one('SELECT * FROM files WHERE id=$1', [Number(req.params.id)]);
  if (!f) return res.status(404).json({ error: 'Файл не найден' });
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.original_name)}`);
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.sendFile(path.join(UPLOADS, f.stored_name));
}));

app.delete('/files/:id', requireAuth, wrap(async (req, res) => {
  const f = await one('SELECT * FROM files WHERE id=$1', [Number(req.params.id)]);
  if (!f) return res.status(404).json({ error: 'Файл не найден' });
  if (req.user.role !== 'admin' && f.uploaded_by !== req.user.id) return res.status(403).json({ error: 'Удалить может только загрузивший или админ' });
  await q('DELETE FROM files WHERE id=$1', [f.id]);
  fs.rm(path.join(UPLOADS, f.stored_name), { force: true }, () => {});
  await logEvent(f.inspection_id, req.user.id, 'Файл удалён');
  res.json({ ok: true });
}));

// ---------- Ошибки ----------
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 25 МБ' : 'Ошибка загрузки файла' });
  console.error(err);
  res.status(500).json({ error: 'Ошибка сервера' });
});

await migrate();
const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => console.log(`Сервер инспекций: порт ${PORT}, Яндекс Диск: ${diskEnabled() ? 'включён' : 'выключен'}`));
setInterval(() => syncPending(UPLOADS).catch((e) => console.error(e)), 5 * 60 * 1000);
