import { neon } from '@neondatabase/serverless';
import { verifyToken } from './_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const session = verifyToken(req);
  if (!session) {
    return res.status(401).json({ error: 'Требуется авторизация.' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT id, html_content
      FROM chapters
      ORDER BY id ASC
    `;

    return res.status(200).json({ chapters: rows });
  } catch (err) {
    console.error('Chapters error:', err);
    return res.status(500).json({ error: 'Не удалось загрузить главы.' });
  }
}
