const statuses = ['waiting', 'approved', 'spam'];
const pageSize = 20;

export async function listComments(database, params) {
  const status = params.get('status') ?? 'waiting';
  const before = Number(params.get('before') ?? Number.MAX_SAFE_INTEGER);
  if (!statuses.includes(status) || !Number.isSafeInteger(before) || before < 1) return new Response(null, { status: 400 });

  const { results } = await database.prepare(`
    SELECT id, nick, comment, url, insertedAt, pid, status, updatedAt
    FROM wl_Comment WHERE status = ? AND id < ? ORDER BY id DESC LIMIT ?
  `).bind(status, before, pageSize + 1).all();
  return Response.json({ items: results.slice(0, pageSize), more: results.length > pageSize });
}

export async function moderate(database, input) {
  const { id, status, next, updatedAt } = input ?? {};
  if (!Number.isSafeInteger(id) || id < 1 || !statuses.includes(status) || !statuses.includes(next) ||
      status === next || (updatedAt !== null && typeof updatedAt !== 'string')) return new Response(null, { status: 400 });

  const result = await database.prepare(`
    UPDATE wl_Comment SET status = ?, updatedAt = ?
    WHERE id = ? AND status = ? AND updatedAt IS ?
  `).bind(next, new Date().toISOString(), id, status, updatedAt).run();
  return new Response(null, { status: result.meta.changes === 1 ? 204 : 409 });
}
