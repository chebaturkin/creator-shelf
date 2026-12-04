import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeCollection } from './public/domain.js';
import { authenticateTelegram } from './lib/telegram-auth.js';
import { openStore } from './lib/store.js';

const publicRoot = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webp': 'image/webp',
};
const refuse = (status, message) => Object.assign(new Error(message), { status });
const lookupId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(id);

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw refuse(415, 'Ожидается запрос приложения');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 65536) throw refuse(413, 'Сборка слишком большая');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw refuse(400, 'Не удалось прочитать запрос');
  }
}

export function createShelfServer({ token, authorIds = [], botName, miniApp, databasePath = ':memory:' } = {}) {
  const store = openStore(databasePath);
  const authors = new Set(authorIds.map(String));
  const hasBot = /^[A-Za-z0-9_]{5,32}$/.test(botName ?? '') && /^[A-Za-z0-9_]{3,30}$/.test(miniApp ?? '');

  function run(action, data, actor) {
    const opened = store.resolve(actor.start);
    const isAuthor = authors.has(actor.id);
    switch (action) {
      case 'load':
        store.join(actor);
        return { collections: store.collections(), saved: store.saved(actor.id), current: opened, brokenShare: Boolean(actor.start && !opened), isAuthor, links: store.links(actor.id) };
      case 'edit': {
        if (!isAuthor) throw refuse(403, 'Редактор доступен автору канала');
        store.edit(normalizeCollection(data.collection));
        return { collections: store.collections() };
      }
      case 'invite': {
        const id = data.snapshot?.id;
        if (!lookupId(id)) throw refuse(400, 'Не найдена сборка');
        if (!hasBot) throw refuse(503, 'Ссылка Telegram пока не настроена');
        const kind = data.snapshot.kind === 'kit' ? 'kit' : 'collection';
        const own = kind === 'kit' ? store.kit(actor.id, id) : store.collection(id);
        const matchesOpened = opened && opened.id === id && opened.kind === kind;
        const snapshot = data.openedShare && matchesOpened ? opened : own ?? (matchesOpened ? opened : null);
        if (!snapshot) throw refuse(404, 'Не найдена сборка');
        const invite = store.invite(actor.id, snapshot);
        return { url: 'https://t.me/' + botName + '/' + miniApp + '?startapp=' + invite, links: store.links(actor.id) };
      }
      case 'revoke': {
        if (typeof data.token !== 'string' || !/^s_[a-zA-Z0-9_-]{24}$/.test(data.token) || !store.revoke(actor.id, data.token)) {
          throw refuse(404, 'Ссылка не найдена');
        }
        return { links: store.links(actor.id) };
      }
      case 'save': {
        const id = data.collectionId;
        const selection = data.selection;
        if (!lookupId(id) || !selection || typeof selection !== 'object' || Array.isArray(selection)) {
          throw refuse(400, 'Выбери предметы в сборке');
        }
        const isOpenedSnapshot = opened?.id === id && (!data.collectionKind || opened.kind === data.collectionKind);
        const usesSavedKit = data.openedShare || data.collectionKind === 'kit';
        const collection = data.openedShare && isOpenedSnapshot
          ? opened : usesSavedKit ? store.kit(actor.id, id) : store.collection(id);
        if (!collection) throw refuse(404, 'Не найдена сборка');
        return store.save(actor, collection, selection);
      }
      default:
        throw refuse(404, 'Действие не найдено');
    }
  }

  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname === '/api/action') {
        if (request.method !== 'POST') throw refuse(405, 'Используй приложение');
        const { initData, action, data = {} } = await readJson(request);
        const actor = authenticateTelegram(initData, token);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw refuse(400, 'Проверь данные сборки');
        return json(response, 200, run(action, data, actor));
      }
      if (!['GET', 'HEAD'].includes(request.method)) throw refuse(405, 'Метод не поддерживается');
      const pathname = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
      const path = resolve(publicRoot, '.' + pathname);
      const type = contentTypes[extname(path)];
      if (!path.startsWith(publicRoot + sep) || !type) throw refuse(404, 'Страница не найдена');
      if (path === resolve(publicRoot, 'runtime.js')) {
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        response.end(request.method === 'HEAD' ? undefined : 'export const hasTelegramBackend = true;\n');
        return;
      }
      const bytes = await readFile(path).catch(() => { throw refuse(404, 'Страница не найдена'); });
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      const status = error.status ?? (error.message.startsWith('SQLITE') || error.code?.startsWith('ERR_SQLITE') ? 500 : 400);
      return json(response, status, { error: status === 500 ? 'Действие не сохранилось' : error.message });
    }
  });
  server.once('close', () => store.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createShelfServer({
    token: process.env.TELEGRAM_BOT_TOKEN,
    authorIds: (process.env.TELEGRAM_AUTHOR_IDS ?? '').split(',').map(value => value.trim()).filter(Boolean),
    botName: process.env.TELEGRAM_BOT_NAME,
    miniApp: process.env.TELEGRAM_MINI_APP,
    databasePath: process.env.SHELF_DATABASE_PATH ?? 'shelf.sqlite',
  });
  const port = Number(process.env.PORT ?? 4182);
  server.listen(port, process.env.HOST ?? '127.0.0.1', () => console.log('Полка · порт ' + port));
}
