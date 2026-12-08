import jwt from 'jsonwebtoken';
import { one } from './db.js';

const SECRET = () => process.env.JWT_SECRET;

export const sign = (user) => jwt.sign({ uid: user.id }, SECRET(), { expiresIn: '180d' });

export async function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Нужен вход' });
  try {
    const { uid } = jwt.verify(token, SECRET());
    const user = await one('SELECT id, login, full_name, role, active FROM users WHERE id=$1', [uid]);
    if (!user || !user.active) return res.status(401).json({ error: 'Пользователь отключён' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Сессия истекла, войдите снова' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Только для администратора' });
  next();
}

export const publicUser = (u) => ({ id: u.id, login: u.login, fullName: u.full_name, role: u.role });
