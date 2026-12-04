import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSavedKit, encodeShare, decodeShare, moveItem, normalizeCollection, stageFor } from '../public/domain.js';

const collection = {
  id: 'phone', title: 'На телефон', description: 'Кадр дома', episode: 'Выпуск 01', theme: 'peach', hero: 'phone-shelf',
  items: [
    { id: 'stand', name: 'Штатив', role: 'Держит кадр', alternative: 'Стопка книг', art: 'stand' },
    { id: 'light', name: 'Лампа', role: 'Свет на лице', alternative: 'Окно', art: 'light' },
  ],
};

test('save includes only selected items and keeps their role and status', () => {
  const saved = createSavedKit(collection, { light: 'own', fake: 'add' });
  assert.deepEqual(saved.items.map(item => [item.id, item.status]), [['light', 'own']]);
  assert.equal(saved.items[0].alternative, 'Окно');
  assert.throws(() => createSavedKit(collection, {}), /Выбери/);
});

test('a share is self-contained and rejects invalid input', () => {
  const saved = createSavedKit(collection, { stand: 'add' });
  assert.deepEqual(decodeShare(encodeShare(saved)), saved);
  assert.equal(decodeShare('bogus'), null);
  assert.equal(decodeShare('z'.repeat(16000)), null);
});

test('items can move one step without changing the source order', () => {
  assert.deepEqual(moveItem(collection.items, 'light', -1).map(item => item.id), ['light', 'stand']);
  assert.deepEqual(collection.items.map(item => item.id), ['stand', 'light']);
});

test('only HTTPS references without credentials survive an editor change or share', () => {
  const withLink = structuredClone(collection);
  withLink.items[0].link = 'https://example.com/guide';
  const normalized = normalizeCollection(withLink);
  assert.equal(decodeShare(encodeShare(normalized)).items[0].link, 'https://example.com/guide');
  for (const link of ['javascript:alert(1)', 'http://example.com', 'https://person@example.com', '//example.com']) {
    withLink.items[0].link = link;
    assert.throws(() => normalizeCollection(withLink), /HTTPS/);
  }
});

test('a shooting plan round-trips a substitution and a custom solution', () => {
  const saved = createSavedKit(collection, {
    stand: 'alternative',
    light: { status: 'custom', solution: ' Настольная лампа через белую ткань ' },
  });
  assert.equal(saved.items[0].stage, 'frame');
  assert.equal(saved.items[0].status, 'alternative');
  assert.equal(saved.items[1].solution, 'Настольная лампа через белую ткань');
  assert.deepEqual(decodeShare(encodeShare(saved)), saved);
  assert.throws(() => createSavedKit(collection, { light: { status: 'custom', solution: '' } }), /Проверь/);
});

test('legacy saved links keep their contents and statuses', () => {
  const old = {
    ...collection,
    kind: 'kit',
    items: [{ ...collection.items[0], status: 'own' }, { ...collection.items[1], status: 'add' }],
  };
  const payload = Buffer.from(JSON.stringify(old)).toString('base64url');
  const decoded = decodeShare(payload);
  assert.deepEqual(decoded.items.map(item => [item.id, item.status]), [['stand', 'own'], ['light', 'add']]);
  assert.equal(stageFor({ id: 'desk-stand', art: 'stand' }), 'sound');
});
