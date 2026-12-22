import { Buffer } from 'node:buffer';

const repository = 'totrit/blog';
const branch = 'main';
const photoPrefix = 'data:image/jpeg;base64,';
const maxPhotos = 4;

function timestamp() {
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset'
  });
  const parts = Object.fromEntries(date.formatToParts(new Date()).map(part => [part.type, part.value]));
  const offset = parts.timeZoneName.slice(-6).replace(':', '');
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} ${offset}`;
}

export async function publish(input, token) {
  const { id, text, language } = input ?? {};
  // An editor opened before notes could hold several photos still sends one photo and its description.
  const photos = input?.photos ?? (input?.photo ? [{ src: input.photo, alt: input.alt }] : []);
  const invalid = () => Response.json({ error: 'invalid' }, { status: 400 });
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) || typeof text !== 'string' || !text.trim() || text.length > 10000 ||
      !['en', 'zh-Hans'].includes(language) || !Array.isArray(photos) || photos.length > maxPhotos) return invalid();

  const slug = `note-${id}`;
  const path = `_notes/${slug}.md`;
  const additions = [];
  let body = text.trim();
  for (const [index, photo] of photos.entries()) {
    const { src, alt } = photo ?? {};
    if (typeof src !== 'string' || !src.startsWith(photoPrefix) || src.length > 1800000 || typeof alt !== 'string' || alt.length > 200) return invalid();
    const contents = src.slice(photoPrefix.length);
    const image = Buffer.from(contents, 'base64');
    if (image.length < 4 || image.readUInt16BE(0) !== 0xffd8 || image.readUInt16BE(image.length - 2) !== 0xffd9) return invalid();
    const imagePath = `assets/img/notes/${slug}${photos.length > 1 ? `-${index + 1}` : ''}.jpg`;
    additions.push({ path: imagePath, contents });
    body += `\n\n![${alt.replace(/[\r\n]/g, ' ').replace(/[\\[\]]/g, '\\$&')}](/${imagePath})`;
  }
  const markdown = `---\ndate: ${timestamp()}\nlang: ${language}\nrender_with_liquid: false\n---\n\n${body}\n`;
  additions.push({ path, contents: Buffer.from(markdown).toString('base64') });

  const headers = { Authorization: `Bearer ${token}`, 'User-Agent': 'kiwi-hops-writer', 'Content-Type': 'application/json' };

  async function graphql(query, variables) {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST', headers, body: JSON.stringify({ query, variables })
    });
    if (!response.ok) throw new Error('GitHub request failed');
    const { data, errors } = await response.json();
    if (errors?.length) throw new Error('GitHub operation failed');
    return data;
  }

  const { repository: repo } = await graphql(`query($file: String!) {
    repository(owner: "totrit", name: "blog") {
      ref(qualifiedName: "refs/heads/main") { target { oid } }
      object(expression: $file) { oid }
    }
  }`, { file: `${branch}:${path}` });
  if (!repo.object) {
    await graphql(`mutation($input: CreateCommitOnBranchInput!) {
      createCommitOnBranch(input: $input) { commit { oid } }
    }`, { input: {
      branch: { repositoryNameWithOwner: repository, branchName: branch },
      expectedHeadOid: repo.ref.target.oid, message: { headline: `Publish ${slug}` },
      fileChanges: { additions }
    } });
  }
  return Response.json({ url: `https://kiwihops.com/notes/${slug}/` });
}
