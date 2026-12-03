import { neon } from '@neondatabase/serverless';
import { verifyToken } from './_auth.js';

function normalize(str) {
  return (str || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function makeSnippet(text, query) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const normText = normalize(clean);
  const normQuery = normalize(query);
  const idx = normQuery ? normText.indexOf(normQuery) : -1;

  if (idx === -1) {
    return clean.length > 180 ? clean.slice(0, 180).trimEnd() + '…' : clean;
  }

  const start = Math.max(0, idx - 65);
  const end = Math.min(clean.length, idx + normQuery.length + 115);
  let part = clean.slice(start, end).trim();
  if (start > 0) part = '…' + part;
  if (end < clean.length) part = part + '…';
  return part;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const session = verifyToken(req);
  if (!session) {
    return res.status(401).json({ error: 'Требуется авторизация.' });
  }

  const url = new URL(req.url, 'http://localhost');
  const q = (url.searchParams.get('q') || '').trim();
  const scope = (url.searchParams.get('scope') || 'all').trim(); // all | sections | content
  const lang = (url.searchParams.get('lang') || 'all').trim();   // all | ru | de

  if (!q) {
    return res.status(200).json({ results: [] });
  }

  const safeLang = ['all', 'ru', 'de'].includes(lang) ? lang : 'all';
  const safeScope = ['all', 'sections', 'content'].includes(scope) ? scope : 'all';
  const pattern = `%${q}%`;

  try {
    const sql = neon(process.env.DATABASE_URL);
    let rows = [];

    if (safeScope === 'sections') {
      rows = await sql`
        SELECT DISTINCT ON (section_code)
          section_code,
          '' AS anchor_id,
          lang,
          part_title,
          section_title,
          section_title AS rule_title,
          (part_title || ' — ' || section_title) AS body_text,
          sort_order
        FROM search_index
        WHERE (${safeLang} = 'all' OR lang = ${safeLang})
          AND (
            section_title ILIKE ${pattern}
            OR part_title ILIKE ${pattern}
            OR group_title ILIKE ${pattern}
          )
        ORDER BY section_code, sort_order ASC
        LIMIT 50
      `;
    } else if (safeScope === 'content') {
      rows = await sql`
        SELECT
          section_code,
          anchor_id,
          lang,
          part_title,
          section_title,
          rule_title,
          body_text,
          sort_order
        FROM search_index
        WHERE (${safeLang} = 'all' OR lang = ${safeLang})
          AND (
            rule_title ILIKE ${pattern}
            OR body_text ILIKE ${pattern}
            OR (
              lang = 'ru'
              AND to_tsvector('russian'::regconfig, section_title || ' ' || rule_title || ' ' || body_text)
                  @@ plainto_tsquery('russian'::regconfig, ${q})
            )
            OR (
              lang = 'de'
              AND to_tsvector('german'::regconfig, section_title || ' ' || rule_title || ' ' || body_text)
                  @@ plainto_tsquery('german'::regconfig, ${q})
            )
          )
        ORDER BY
          (CASE WHEN rule_title ILIKE ${pattern} THEN 0 ELSE 1 END),
          sort_order ASC,
          id ASC
        LIMIT 60
      `;
    } else {
      // scope === 'all'
      rows = await sql`
        SELECT
          section_code,
          anchor_id,
          lang,
          part_title,
          section_title,
          rule_title,
          body_text,
          sort_order
        FROM search_index
        WHERE (${safeLang} = 'all' OR lang = ${safeLang})
          AND (
            section_title ILIKE ${pattern}
            OR rule_title ILIKE ${pattern}
            OR body_text ILIKE ${pattern}
            OR (
              lang = 'ru'
              AND to_tsvector('russian'::regconfig, section_title || ' ' || rule_title || ' ' || body_text)
                  @@ plainto_tsquery('russian'::regconfig, ${q})
            )
            OR (
              lang = 'de'
              AND to_tsvector('german'::regconfig, section_title || ' ' || rule_title || ' ' || body_text)
                  @@ plainto_tsquery('german'::regconfig, ${q})
            )
          )
        ORDER BY
          (CASE
            WHEN section_title ILIKE ${pattern} THEN 0
            WHEN rule_title ILIKE ${pattern} THEN 1
            ELSE 2
          END),
          sort_order ASC,
          id ASC
        LIMIT 60
      `;
    }

    const results = rows.map(r => ({
      sectionCode: r.section_code,
      anchorId: r.anchor_id || '',
      lang: r.lang,
      sectionTitle: r.section_title || `Раздел ${r.section_code}`,
      ruleTitle: r.rule_title || r.section_title,
      snippet: makeSnippet(r.body_text || r.section_title, q)
    }));

    return res.status(200).json({ results });
  } catch (err) {
    console.error('Search error:', err);
    return res.status(500).json({ error: 'Ошибка поиска.' });
  }
}
