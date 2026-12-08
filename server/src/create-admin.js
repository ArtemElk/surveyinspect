// Создать или обновить администратора:
//   node src/create-admin.js <логин> <пароль> "Фамилия Имя Отчество"
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool, migrate, one } from './db.js';

const [login, password, ...nameParts] = process.argv.slice(2);
const fullName = nameParts.join(' ').trim();
if (!login || !password || !fullName) {
  console.log('Использование: node src/create-admin.js <логин> <пароль> "Фамилия Имя Отчество"');
  process.exit(1);
}
await migrate();
const hash = await bcrypt.hash(password, 10);
const u = await one(
  `INSERT INTO users (login, password_hash, full_name, role) VALUES ($1,$2,$3,'admin')
   ON CONFLICT (login) DO UPDATE SET password_hash=EXCLUDED.password_hash, full_name=EXCLUDED.full_name, role='admin', active=TRUE
   RETURNING id, login`, [login.toLowerCase(), hash, fullName]);
console.log(`Администратор готов: ${u.login} (id ${u.id})`);
await pool.end();
