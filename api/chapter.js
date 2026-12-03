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

  const url = new URL(req.url, 'http://localhost');
  const sec = (url.searchParams.get('sec') || '').trim();

  if (!sec) {
    return res.status(400).json({ error: 'Не указан код раздела (sec).' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT section_code, lang, part_title, group_title, section_title, header_html, blocks_html
      FROM sections
      WHERE section_code = ${sec}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Раздел не найден.' });
    }

    const row = rows[0];
    return res.status(200).json({
      section: {
        sectionCode: row.section_code,
        lang: row.lang,
        partTitle: row.part_title,
        groupTitle: row.group_title,
        sectionTitle: row.section_title,
        headerHtml: row.header_html,
        blocksHtml: row.blocks_html
      }
    });
  } catch (err) {
    console.error('Chapter error:', err);
    return res.status(500).json({ error: 'Не удалось загрузить раздел.' });
  }
}
