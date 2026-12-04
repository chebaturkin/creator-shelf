import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { createShelfServer } from '../server.js';

const fakeToken = 'test-secret';
const now = Math.floor(Date.now() / 1000);
function signed(id, start = '', date = now) {
  const form = new URLSearchParams({ auth_date: String(date), user: JSON.stringify({ id }) });
  if (start) form.set('start_param', start);
  form.sort();
  const data = [...form].map(([key, value]) => key + '=' + value).join('\n');
  const key = createHmac('sha256', 'WebAppData').update(fakeToken).digest();
  form.set('hash', createHmac('sha256', key).update(data).digest('hex'));
  return form.toString();
}

test('Telegram route opens the exact snapshot and credits the first signed save once', async t => {
  const server = createShelfServer({ token: fakeToken, authorIds: ['5'], botName: 'demo_bot', miniApp: 'shelf', databasePath: ':memory:' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/action';
  async function send(initData, action, data = {}) {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData, action, data }) });
    return { status: response.status, ...(await response.json()) };
  }
  const owner = await send(signed(5), 'load');
  assert.equal(owner.isAuthor, true);
  const podcast = structuredClone(owner.collections[1]);
  podcast.title = 'Новая версия подкаста';
  assert.equal((await send(signed(10), 'edit', { collection: podcast })).status, 403);
  assert.equal((await send(signed(5), 'edit', { collection: podcast })).collections[1].title, podcast.title);
  assert.equal((await send(signed(5, '', now - 90000), 'load')).status, 401);
  assert.equal((await send(signed(5).replace('hash=', 'hash=ff'), 'load')).status, 401);
  const invite = await send(signed(5), 'invite', { snapshot: podcast });
  const start = new URL(invite.url).searchParams.get('startapp');
  assert.equal((await send(signed(5), 'load')).links[0].token, start);
  const stranger = await send(signed(10, start), 'load');
  assert.equal(stranger.current.title, podcast.title);
  assert.equal(stranger.isAuthor, false);
  assert.equal((await send(signed(10, start), 'save', { collectionId: 'podcast', selection: {} })).status, 400);
  const body = { collectionId: 'podcast', selection: { mic: 'add' }, openedShare: true };
  const results = await Promise.all([send(signed(10, start), 'save', body), send(signed(10, start), 'save', body)]);
  assert.equal(results.filter(result => result.activated).length, 1);
  assert.equal(results[0].kit.items[0].id, 'mic');
  assert.equal(results[0].kit.items[0].link, 'https://www.shure.com/en-US/docs/guide/mv7plus');
  await send(signed(5, start), 'load');
  assert.equal((await send(signed(5, start), 'save', body)).activated, false);
  assert.equal((await send(signed(10), 'revoke', { token: start })).status, 404);
  assert.equal((await send(signed(5), 'revoke', { token: start })).status, 200);
  assert.equal((await send(signed(10, start), 'load')).brokenShare, true);
  assert.equal((await send(signed(10), 'load')).saved.podcast.items.length, 1);
});
