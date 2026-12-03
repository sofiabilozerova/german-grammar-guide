import { neon } from '@neondatabase/serverless';
import { verifyPassword, createToken, parseBody } from './_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { login, password } = parseBody(req);
  const cleanLogin = (login || '').trim().toLowerCase();
  const cleanPass = (password || '').trim();

  if (!cleanLogin || !cleanPass) {
    return res.status(400).json({ error: 'Введите логин и пароль.' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT id, login, password_hash
      FROM users
      WHERE login = ${cleanLogin}
      LIMIT 1
    `;

    if (rows.length === 0 || !verifyPassword(cleanPass, rows[0].password_hash)) {
      return res.status(401).json({ error: 'Неверный логин или пароль.' });
    }

    const user = rows[0];
    const token = createToken({ userId: user.id, login: user.login });

    return res.status(200).json({
      token,
      user: { id: user.id, login: user.login }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Ошибка сервера при входе.' });
  }
}
