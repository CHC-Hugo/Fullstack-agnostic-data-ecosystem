export function migrate(db) {
  for (const row of [...db.posts, ...db.comments]) row.id = String(row.id);
  for (const row of db.comments) row.postId = String(row.postId);
}

export function request(path) {
  return path.replace('_limit=', '_per_page=')
    .replace('_sort=views&_order=desc', '_sort=-views')
    .replace('_expand=post', '_embed=post');
}

export function decode(action, text) {
  const body = JSON.parse(text, (key, value) => {
    if (key !== 'id' && key !== 'postId') return value;
    if (key === 'postId' && Number.isSafeInteger(value)) return value;
    const n = Number(value);
    if (!Number.isSafeInteger(n) || String(n) !== value) throw new Error('Unrepresentable legacy ID');
    return n;
  });
  return action === 'page' ? body.data : body;
}
