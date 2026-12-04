import { catalog, artNames } from './catalog.js';
import { createSavedKit, encodeShare, decodeShare, moveItem, normalizeCollection } from './domain.js';
import { hasTelegramBackend } from './runtime.js';
import { connectTelegram, openTelegramDemo } from './telegram.js';

const storageKey = 'creator-shelf-v1';
const app = document.querySelector('#app');
const tray = document.querySelector('#tray');
const dialog = document.querySelector('#share-dialog');
const shareUrl = document.querySelector('#share-url');
const toast = document.querySelector('#toast');
const params = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
const telegramLaunch = fragment.has('tgWebAppData') || fragment.has('tgWebAppPlatform') || Boolean(window.Telegram?.WebApp?.initData);
const telegramSession = hasTelegramBackend && telegramLaunch && params.get('demo') !== '1';
const shared = telegramSession ? null : decodeShare(fragment.get('s'));
const hasShare = !telegramSession && fragment.has('s');

function readStorage() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

const stored = telegramSession ? {} : readStorage();
let collections = stored.collections ?? catalog;
let saved = stored.saved ?? {};
let native = null;
let connection = telegramSession ? 'connecting' : '';
let view = 'collection';
let receivedCollection = shared;
let current = shared ?? collections.find(collection => collection.id === params.get('c')) ?? collections[0];
let brokenShare = (hasShare && !shared) || (params.has('c') && !collections.some(collection => collection.id === params.get('c')));
let editorDraft = null;
const selections = new Map();
let toastTimer;
let busy = false;

const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const image = (name, className = '') => '<img class="' + className + '" src="./assets/' + name + '.webp" alt="" width="400" height="400" decoding="async">';
const selectionKey = () => current.kind === 'kit' || current === receivedCollection ? current : current.id;
const count = n => n + ' ' + (n === 1 ? 'предмет' : n < 5 ? 'предмета' : 'предметов');

function chosen() {
  const draft = selections.get(selectionKey());
  if (draft) return draft;
  const snapshot = current.kind === 'kit' ? current : saved[current.id];
  return Object.fromEntries(snapshot?.items.map(item => [item.id, item.status]) ?? []);
}

function persist(nextCollections = collections, nextSaved = saved) {
  localStorage.setItem(storageKey, JSON.stringify({ collections: nextCollections, saved: nextSaved }));
  collections = nextCollections;
  saved = nextSaved;
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}

function setView(nextView, { scroll = true } = {}) {
  view = nextView;
  render();
  if (scroll) window.scrollTo(0, 0);
}

function openCollection(collection) {
  current = collection;
  brokenShare = false;
  setView('collection');
}

function itemCard(item, status) {
  const reference = item.link
    ? '<a class="item-link" href="' + html(item.link) + '" target="_blank" rel="noopener noreferrer">Открыть ссылку <span aria-hidden="true">↗</span></a>'
    : '';
  return '<article class="item-card ' + (status ? 'selected' : '') + '" data-card="' + item.id + '">' +
    '<div class="item-art ' + item.art + '">' + image(item.art) + '</div>' +
    '<div class="item-copy"><h3>' + html(item.name) + '</h3><p>' + html(item.role) + '</p>' +
    '<div class="item-notes">' + (item.alternative ? '<details><summary>Чем заменить</summary><p>' + html(item.alternative) + '</p></details>' : '') + reference + '</div>' +
    '<div class="item-actions"><button class="status-button" data-key="' + item.id + '-own" data-action="choose" data-item="' + item.id + '" data-status="own" aria-pressed="' + (status === 'own') + '">Уже есть</button>' +
    '<button class="status-button add" data-key="' + item.id + '-add" data-action="choose" data-item="' + item.id + '" data-status="add" aria-pressed="' + (status === 'add') + '"><span aria-hidden="true">' + (status === 'add' ? '✓' : '+') + '</span> ' + (status === 'add' ? 'Добавлено' : 'Добавить') + '</button></div></div></article>';
}

function collectionCard(collection) {
  return '<button class="shelf-tab" data-action="collection" data-id="' + collection.id + '" aria-pressed="' + (current === collection) + '">' +
    '<span class="tab-art ' + collection.theme + '">' + image(collection.hero) + '</span>' +
    '<span><small>' + html(collection.episode || 'Подборка') + '</small><strong>' + html(collection.title) + '</strong></span></button>';
}

function collectionView() {
  if (brokenShare) {
    return '<section class="view-head"><h1>Не удалось открыть сборку</h1><p>Проверь ссылку или выбери одну из открытых сборок.</p></section><div class="switcher">' + collections.map(collectionCard).join('') + '</div>';
  }
  const kitLabel = current.kind === 'kit'
    ? (current === saved[current.id] ? 'Твой набор' : 'Набор по ссылке')
    : current.episode;
  const countLabel = count(current.items.length);
  const selection = chosen();
  const otherCollections = collections.filter(collection => collection.id !== current.id);
  return '<section class="hero ' + current.theme + '"><div class="hero-copy"><span class="eyebrow">' + html(kitLabel || 'Сборка') +
    '</span><h1>' + html(current.title) + '</h1><p>' + html(current.description) + '</p><span class="hero-count">' + countLabel + '</span></div>' +
    '<div class="hero-art">' + image(current.hero) + '</div></section>' +
    '<section class="inventory" aria-labelledby="inventory-title"><div class="section-head"><h2 id="inventory-title">Что в сборке</h2>' +
    '<button class="text-button" data-action="share-current">Поделиться <span aria-hidden="true">↗</span></button></div>' +
    '<div class="items">' + current.items.map(item => itemCard(item, selection[item.id])).join('') + '</div></section>' +
    (otherCollections.length ? '<section class="other"><h2>Другие сборки</h2><div class="switcher">' +
      otherCollections.map(collectionCard).join('') + '</div></section>' : '');
}

function savedView() {
  const kits = Object.values(saved).reverse();
  return '<section class="view-head"><h1>Мои наборы</h1></section>' +
    (kits.length ? '<div class="saved-list">' + kits.map(kit => '<article class="saved-card"><div class="saved-image ' + kit.theme + '">' + image(kit.hero) +
      '</div><div><span class="eyebrow">' + count(kit.items.length) + '</span><h2>' + html(kit.title) + '</h2><ul>' +
      kit.items.map(item => '<li>' + html(item.name) + ' <small>' + (item.status === 'own' ? 'Уже есть' : 'Добавить') + '</small></li>').join('') +
      '</ul><div class="saved-actions"><button class="primary" data-action="open-kit" data-id="' + kit.id +
      '">Открыть набор</button><button class="secondary" data-action="share-kit" data-id="' + kit.id + '">Поделиться ↗</button></div></div></article>').join('') +
      '</div>' : '<div class="empty"><p>Отметь нужные вещи в сборке и сохрани набор.</p><button class="primary" data-action="shelves">К сборкам</button></div>');
}

function overviewView() {
  return '<section class="view-head"><h1>Сборки из роликов</h1><p>Выбери задачу и собери набор из подходящих вещей.</p></section>' +
    '<div class="switcher overview">' + collections.map(collectionCard).join('') + '</div>';
}

function formField(label, name, value, max, { area = false, required = false } = {}) {
  const options = ' name="' + name + '" maxlength="' + max + '"' + (required ? ' required' : '');
  const field = area ? '<textarea' + options + ' rows="2">' + html(value) + '</textarea>' : '<input' + options + ' value="' + html(value) + '">';
  return '<label>' + label + field + '</label>';
}

function editorView() {
  const draft = editorDraft;
  return '<section class="view-head"><h1>Редактор сборок</h1><p>' +
    (native ? 'Изменения увидят зрители сборки.' : 'Правки хранятся в этом браузере. Чтобы их увидели другие, отправь новую ссылку на сборку.') +
    '</p></section><section class="editor"><div class="editor-controls"><label>Сборка<select id="editor-select">' +
    collections.map(collection => '<option value="' + collection.id + '" ' + (draft.id === collection.id ? 'selected' : '') + '>' + html(collection.title) + '</option>').join('') +
    (collections.every(collection => collection.id !== draft.id) ? '<option selected value="' + draft.id + '">Новая сборка</option>' : '') +
    '</select></label><button class="secondary" data-action="new-collection">+ Новая сборка</button></div>' +
    '<form id="collection-form"><div class="editor-fields">' + formField('Название', 'title', draft.title, 90, { required: true }) +
    formField('Выпуск', 'episode', draft.episode, 36) + formField('Описание', 'description', draft.description, 350, { area: true }) +
    '</div><h2>Предметы</h2><div class="editor-items">' + draft.items.map((item, index) => '<section class="editor-item">' +
    '<div class="editor-item-head"><strong>Предмет ' + (index + 1) + '</strong><div><button type="button" class="icon-button" data-action="move" data-id="' + item.id +
    '" data-step="-1" aria-label="Поднять предмет ' + (index + 1) + '" ' + (index === 0 ? 'disabled' : '') + '>↑</button><button type="button" class="icon-button" data-action="move" data-id="' + item.id +
    '" data-step="1" aria-label="Опустить предмет ' + (index + 1) + '" ' + (index === draft.items.length - 1 ? 'disabled' : '') + '>↓</button><button type="button" class="icon-button" data-action="delete-item" data-id="' +
    item.id + '" aria-label="Удалить предмет ' + (index + 1) + '">×</button></div></div><div class="editor-fields">' +
    formField('Название предмета', item.id + '.name', item.name, 70, { required: true }) +
    '<label>Иллюстрация<select name="' + item.id + '.art">' + Object.entries(artNames).map(([key, name]) => '<option ' +
      (key === item.art ? 'selected ' : '') + 'value="' + key + '">' + name + '</option>').join('') + '</select></label>' +
    formField('Зачем нужен', item.id + '.role', item.role, 180, { required: true }) +
    formField('Чем заменить', item.id + '.alternative', item.alternative, 140) +
    formField('HTTPS-ссылка', item.id + '.link', item.link, 240) +
    '</div></section>').join('') + '</div><div class="editor-actions"><button class="secondary" type="button" data-action="new-item">+ Предмет</button>' +
    '<button class="primary" type="submit">Сохранить сборку</button></div></form></section>' + linksView();
}

function linksView() {
  if (!native?.links?.length) return '';
  return '<section class="other"><h2>Опубликованные ссылки</h2><ul class="link-list">' + native.links.map(link =>
    '<li><span>' + html(link.title) + '</span><button class="secondary" data-action="revoke" data-id="' + html(link.token) + '">Отозвать ссылку</button></li>'
  ).join('') + '</ul></section>';
}

function renderTray() {
  const selection = chosen();
  const picked = current.items.filter(item => selection[item.id]);
  tray.hidden = view !== 'collection' || !picked.length || brokenShare;
  document.body.classList.toggle('has-tray', !tray.hidden);
  if (tray.hidden) return;
  const countOwn = picked.filter(item => selection[item.id] === 'own').length;
  const countAdd = picked.length - countOwn;
  tray.innerHTML = '<div class="tray-items" aria-hidden="true">' + picked.map(item => image(item.art, 'tray-' + item.id)).join('') +
    '</div><div class="tray-label"><strong>' + picked.length + ' из ' + current.items.length + ' отмечено</strong>' +
    '<small>' + countOwn + ' уже есть · ' + countAdd + ' добавить</small></div>' +
    '<button class="primary" data-action="save" ' + (busy ? 'disabled' : '') + '>' + (busy ? 'Сохраняем…' : 'Сохранить набор') + '</button>';
}

function render() {
  document.querySelector('nav').hidden = Boolean(connection);
  if (connection) {
    const loading = connection === 'connecting';
    app.innerHTML = loading
      ? '<section class="view-head"><h1>Подключаем Полку</h1><p role="status">Проверяем вход в Telegram.</p></section>'
      : '<section class="view-head"><h1>Полка не подключилась</h1><p>Попробуй ещё раз. Если Telegram открыт давно, закрой приложение и снова открой его по ссылке.</p></section>' +
        '<button class="primary" data-action="connect">Повторить подключение</button>';
    return;
  }
  const key = document.activeElement?.dataset?.key;
  const activeDetails = new Set([...app.querySelectorAll('details[open]')].map(entry => entry.closest('[data-card]')?.dataset.card));
  const views = { collection: collectionView, shelves: overviewView, saved: savedView, editor: editorView };
  const demoNotice = telegramSession ? '' :
    '<p class="demo-notice"><strong>Открытое демо</strong><span>Наборы и правки остаются в браузере.</span></p>';
  app.innerHTML = demoNotice + views[view]();
  for (const id of activeDetails) app.querySelector('[data-card="' + id + '"] details')?.setAttribute('open', '');
  if (key) app.querySelector('[data-key="' + key + '"]')?.focus({ preventScroll: true });
  const badge = document.querySelector('#saved-count');
  const total = Object.keys(saved).length;
  badge.hidden = total === 0;
  badge.textContent = total;
  document.querySelector('[data-nav="editor"]').hidden = telegramSession && !native?.isAuthor;
  for (const button of document.querySelectorAll('[data-nav]')) {
    if (button.dataset.nav === view || (view === 'shelves' && button.dataset.nav === 'collection')) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  renderTray();
}

function updateDraft() {
  const form = document.querySelector('#collection-form');
  if (!form) return;
  const data = new FormData(form);
  for (const key of ['title', 'episode', 'description']) editorDraft[key] = data.get(key);
  editorDraft.items = editorDraft.items.map(item => ({
    id: item.id, name: data.get(item.id + '.name'), role: data.get(item.id + '.role'),
    alternative: data.get(item.id + '.alternative'), art: data.get(item.id + '.art'), link: data.get(item.id + '.link'),
  }));
}

function makeId(prefix) {
  return prefix + '-' + [...crypto.getRandomValues(new Uint8Array(8))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function newItem() {
  return { id: makeId('item'), name: '', role: '', alternative: '', art: 'stand', link: '' };
}

function browserShare(snapshot) {
  const url = new URL(location.href);
  url.search = '?demo=1';
  url.hash = 's=' + encodeShare(snapshot);
  return url.href;
}

async function showShare(snapshot) {
  if (!snapshot) return;
  const title = document.querySelector('#share-title');
  title.textContent = snapshot.kind === 'kit' ? 'Поделиться набором' : 'Поделиться сборкой';
  const description = snapshot.kind === 'kit'
    ? 'Ссылка откроет выбранные предметы с твоими отметками.'
    : 'Ссылка откроет эту сборку из выпуска.';
  document.querySelector('#share-description').textContent = native
    ? description : description + ' Получатель увидит открытое демо.';
  let url;
  if (native) {
    const result = await native.call('invite', { snapshot, openedShare: snapshot === receivedCollection });
    url = result.url;
    native.links = result.links;
  } else {
    url = browserShare(snapshot);
  }
  shareUrl.value = url;
  document.querySelector('[data-action="send"]').hidden = !(native || navigator.share);
  if (!dialog.open) dialog.showModal();
}

async function save() {
  if (busy) return;
  const key = selectionKey();
  const selection = chosen();
  const kit = createSavedKit(current, selection);
  busy = true;
  renderTray();
  try {
    const result = native ? (await native.call('save', {
      collectionId: current.id, collectionKind: current.kind, selection, openedShare: current === receivedCollection,
    })).kit : kit;
    if (native) saved = { ...saved, [result.id]: result };
    else persist(collections, { ...saved, [result.id]: result });
    if (selections.get(key) === selection) selections.delete(key);
    notify('Набор сохранён');
    setView('saved');
  } finally {
    busy = false;
    renderTray();
  }
}

async function click(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id, item, status, step } = button.dataset;
  if (connection && action !== 'connect') return;
  try {
    switch (action) {
      case 'connect':
        await openTelegram();
        break;
      case 'home':
        openCollection(collections[0]);
        break;
      case 'shelves':
        setView('shelves');
        break;
      case 'collection':
        openCollection(collections.find(collection => collection.id === id));
        break;
      case 'saved':
        setView('saved');
        break;
      case 'editor':
        editorDraft = structuredClone(collections.find(collection => collection.id === current.id) ?? collections[0]);
        setView('editor');
        break;
      case 'choose': {
        const next = { ...chosen() };
        const alreadyPicked = Boolean(next[item]);
        if (next[item] === status) delete next[item];
        else next[item] = status;
        selections.set(selectionKey(), next);
        native?.selectionFeedback();
        render();
        if (next[item] && !alreadyPicked) {
          tray.querySelector('.tray-' + item)?.classList.add('arrived');
        }
        break;
      }
      case 'save':
        await save();
        break;
      case 'open-kit':
        openCollection(saved[id]);
        break;
      case 'share-current':
        await showShare(current);
        break;
      case 'share-kit':
        await showShare(saved[id]);
        break;
      case 'close-share':
        dialog.close();
        break;
      case 'copy':
        if (navigator.clipboard) await navigator.clipboard.writeText(shareUrl.value);
        else {
          shareUrl.select();
          if (!document.execCommand('copy')) throw new Error('Скопируй выделенную ссылку');
        }
        notify('Ссылка скопирована');
        break;
      case 'send':
        if (native) native.send(shareUrl.value);
        else await navigator.share({ title: 'Полка', url: shareUrl.value });
        break;
      case 'new-collection':
        editorDraft = { id: makeId('shelf'), title: '', episode: '', description: '', hero: 'phone-shelf', theme: 'peach', items: [newItem()] };
        render();
        break;
      case 'new-item':
        updateDraft();
        if (editorDraft.items.length >= 10) throw new Error('В сборке поместится до 10 предметов');
        editorDraft.items.push(newItem());
        render();
        break;
      case 'move':
        updateDraft();
        editorDraft.items = moveItem(editorDraft.items, id, Number(step));
        render();
        break;
      case 'delete-item':
        updateDraft();
        if (editorDraft.items.length < 2) throw new Error('Оставь хотя бы один предмет');
        editorDraft.items = editorDraft.items.filter(entry => entry.id !== id);
        render();
        break;
      case 'revoke':
        updateDraft();
        native.links = (await native.call('revoke', { token: id })).links;
        notify('Ссылка отозвана');
        render();
        break;
    }
  } catch (error) {
    if (error.name !== 'AbortError') notify(error.message || 'Действие не выполнилось');
  }
}

document.addEventListener('click', click);
document.addEventListener('change', event => {
  if (event.target.id !== 'editor-select') return;
  const selection = collections.find(collection => collection.id === event.target.value);
  if (selection) editorDraft = structuredClone(selection);
  render();
});
document.addEventListener('submit', async event => {
  if (event.target.id !== 'collection-form') return;
  event.preventDefault();
  try {
    updateDraft();
    const collection = normalizeCollection(editorDraft);
    const next = collections.some(entry => entry.id === collection.id)
      ? collections.map(entry => entry.id === collection.id ? collection : entry)
      : [...collections, collection];
    if (native) {
      collections = (await native.call('edit', { collection })).collections;
    } else {
      persist(next);
    }
    notify('Сборка обновлена');
    openCollection(collections.find(entry => entry.id === collection.id));
  } catch (error) {
    notify(error.message);
  }
});

async function openTelegram() {
  connection = 'connecting';
  render();
  try {
    native = await connectTelegram();
    if (!native) throw new Error('Вход недоступен');
    collections = native.collections;
    saved = native.saved;
    receivedCollection = native.current;
    current = receivedCollection ?? collections[0];
    brokenShare = native.brokenShare;
    connection = '';
  } catch {
    connection = 'offline';
  }
  render();
}

if (telegramSession) {
  openTelegram();
} else {
  render();
  if (telegramLaunch) openTelegramDemo();
}
