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

    const [sections, rules] = await Promise.all([
      sql`
        SELECT section_code, lang, part_title, group_title, section_title, sort_order
        FROM sections
        ORDER BY sort_order ASC, section_code ASC
      `,
      sql`
        SELECT section_code, anchor_id, rule_title, sort_order
        FROM search_index
        ORDER BY sort_order ASC, id ASC
      `
    ]);

    const rulesBySection = new Map();
    for (const r of rules) {
      if (!rulesBySection.has(r.section_code)) {
        rulesBySection.set(r.section_code, []);
      }
      rulesBySection.get(r.section_code).push({
        anchorId: r.anchor_id,
        title: r.rule_title
      });
    }

    const result = sections.map(s => ({
      sectionCode: s.section_code,
      lang: s.lang,
      partTitle: s.part_title,
      groupTitle: s.group_title,
      sectionTitle: s.section_title,
      sortOrder: s.sort_order,
      rules: rulesBySection.get(s.section_code) || []
    }));

    return res.status(200).json({ sections: result });
  } catch (err) {
    console.error('TOC error:', err);
    return res.status(500).json({ error: 'Не удалось загрузить оглавление.' });
  }
}ы
