export const artwork = ['stand', 'lav', 'light', 'earbuds', 'mic', 'headphones', 'cloth'];
export const stages = ['frame', 'sound', 'light'];
const identifier = /^[a-z0-9][a-z0-9-]{0,47}$/;
const statuses = new Set(['own', 'add', 'alternative', 'custom']);
const themes = new Set(['peach', 'blue']);
const heroes = new Set(['phone-shelf', 'podcast-shelf']);
const sizeLimit = 15000;

export function stageFor(item) {
  if (stages.includes(item.stage)) return item.stage;
  if (item.art === 'light') return 'light';
  return item.art === 'stand' && item.id !== 'desk-stand' ? 'frame' : 'sound';
}

function text(value, limit, required = true) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    throw new Error('Проверь поля сборки');
  }
  return value.trim();
}

function validateLink(value) {
  const candidate = text(value ?? '', 240, false);
  if (!candidate) return '';
  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('Введи полную HTTPS-ссылку');
  }
  if (url.protocol !== 'https:' || !candidate.toLowerCase().startsWith('https://') || url.username || url.password) {
    throw new Error('Введи полную HTTPS-ссылку без логина и пароля');
  }
  return url.href;
}

export function normalizeCollection(input, kind = 'collection') {
  if (!input || typeof input.id !== 'string' || !identifier.test(input.id) || !Array.isArray(input.items) ||
      input.items.length > 10 || input.items.length === 0) {
    throw new Error('В сборке должно быть от 1 до 10 предметов');
  }
  const known = new Set();
  const items = input.items.map(item => {
    if (!item || typeof item.id !== 'string' || !identifier.test(item.id) || known.has(item.id)) {
      throw new Error('Повтор предмета в сборке');
    }
    known.add(item.id);
    const result = {
      id: item.id,
      name: text(item.name, 70),
      role: text(item.role, 180),
      alternative: text(item.alternative ?? '', 140, false),
      art: artwork.includes(item.art) ? item.art : 'stand',
      stage: stageFor(item),
      link: validateLink(item.link),
    };
    if (kind === 'kit') {
      if (!statuses.has(item.status)) throw new Error('Проверь статусы предметов');
      if (item.status === 'alternative' && !result.alternative) throw new Error('Для этого шага нет готовой замены');
      result.status = item.status;
      if (item.status === 'custom') result.solution = text(item.solution, 120);
    }
    return result;
  });
  return {
    kind,
    id: input.id,
    title: text(input.title, 90),
    task: text(input.task ?? '', 90, false),
    description: text(input.description ?? '', 350, false),
    episode: text(input.episode ?? '', 36, false),
    theme: themes.has(input.theme) ? input.theme : 'peach',
    hero: heroes.has(input.hero) ? input.hero : 'phone-shelf',
    video: validateLink(input.video),
    items,
  };
}

export function createSavedKit(collection, selection) {
  const items = [];
  for (const item of collection.items) {
    const decision = selection[item.id];
    const status = typeof decision === 'string' ? decision : decision?.status;
    if (statuses.has(status)) items.push({ ...item, status, solution: decision?.solution });
  }
  if (!items.length) throw new Error('Выбери хотя бы одно решение');
  return normalizeCollection({ ...collection, items }, 'kit');
}

export function encodeShare(snapshot) {
  const clean = normalizeCollection(snapshot, snapshot.kind === 'kit' ? 'kit' : 'collection');
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  const payload = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  if (payload.length > sizeLimit) throw new Error('Для этой ссылки слишком много текста');
  return payload;
}

export function decodeShare(payload) {
  if (!payload || payload.length > sizeLimit || !/^[a-zA-Z0-9_-]+$/.test(payload)) return null;
  try {
    const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.charCodeAt(0));
    const snapshot = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!['kit', 'collection'].includes(snapshot.kind)) return null;
    return normalizeCollection(snapshot, snapshot.kind);
  } catch {
    return null;
  }
}

export function moveItem(items, id, step) {
  const from = items.findIndex(item => item.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const result = items.slice();
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}
