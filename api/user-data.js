import { neon } from '@neondatabase/serverless';
import { verifyToken, parseBody } from './_auth.js';

export default async function handler(req, res) {
  const session = verifyToken(req);
  if (!session) {
    return res.status(401).json({ error: 'Требуется авторизация.' });
  }

  const sql = neon(process.env.DATABASE_URL);

  try {
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT bookmarks, notes
        FROM user_data
        WHERE user_id = ${session.userId}
        LIMIT 1
      `;

      if (rows.length === 0) {
        return res.status(200).json({ bookmarks: [], notes: {} });
      }
      return res.status(200).json({
        bookmarks: rows[0].bookmarks || [],
        notes: rows[0].notes || {}
      });
    }

    if (req.method === 'POST') {
      const { bookmarks, notes } = parseBody(req);
      const safeBookmarks = Array.isArray(bookmarks) ? bookmarks : [];
      const safeNotes = notes && typeof notes === 'object' ? notes : {};

      await sql`
        INSERT INTO user_data (user_id, bookmarks, notes)
        VALUES (
          ${session.userId},
          ${JSON.stringify(safeBookmarks)}::jsonb,
          ${JSON.stringify(safeNotes)}::jsonb
        )
        ON CONFLICT (user_id)
        DO UPDATE SET
          bookmarks = EXCLUDED.bookmarks,
          notes = EXCLUDED.notes
      `;

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('User data error:', err);
    return res.status(500).json({ error: 'Ошибка работы с данными профиля.' });
  }
}
