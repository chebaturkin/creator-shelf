import { artNames, catalog, refreshStarter, stageInfo } from './catalog.js';
import { createSavedKit, decodeShare, encodeShare, moveItem, normalizeCollection, stageFor, stages } from './domain.js';
import { homeView, html, planView, savedView, setupView, statusOf } from './planner.js';
import { hasTelegramBackend } from './runtime.js';
import { connectTelegram, openTelegramDemo } from './telegram.js';

const storageKey = 'creator-shelf-v1';
const app = document.querySelector('#app');
const dialog = document.querySelector('#share-dialog');
const shareUrl = document.querySelector('#share-url');
const toast = document.querySelector('#toast');
const params = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
const telegramLaunch = fragment.has('tgWebAppData') || fragment.has('tgWebAppPlatform') || Boolean(window.Telegram?.WebApp?.initData);
const telegramSession = hasTelegramBackend && telegramLaunch && params.get('demo') !== '1';
let shareToken = telegramSession ? null : fragment.get('s');
const shared = decodeShare(shareToken);

function readStorage() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

const stored = telegramSession ? {} : readStorage();
let collections = stored.collections?.map(refreshStarter) ?? catalog;
let saved = stored.saved ?? {};
let native = null;
let connection = telegramSession ? 'connecting' : '';
let receivedCollection = shared;
const directCollection = collections.find(collection => collection.id === params.get('c'));
let current = shared ?? directCollection ?? collections[0];
let view = shared?.kind === 'kit' ? 'plan' : shared || directCollection ? 'setup' : 'home';
let brokenShare = !telegramSession && ((fragment.has('s') && !shared) || (params.has('c') && !directCollection));
let stage = stages[0];
let itemId = '';
let editorDraft = null;
const selections = new Map();
let toastTimer;
let busy = false;

const selectionKey = () => current.kind === 'kit' || current === receivedCollection ? current : current.id;

function chosen() {
  const draft = selections.get(selectionKey());
  if (draft) return draft;
  const snapshot = current.kind === 'kit' ? current : saved[current.id];
  return Object.fromEntries(snapshot?.items.map(item => [
    item.id, item.status === 'custom' ? { status: item.status, solution: item.solution } : item.status,
  ]) ?? []);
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

function setView(nextView) {
  view = nextView;
  render();
  window.scrollTo(0, 0);
}

function showStage(nextStage) {
  if (!stages.includes(nextStage)) return;
  stage = nextStage;
  itemId = '';
  setView('setup');
  app.querySelector('.stage-panel')?.classList.add('stage-enter');
  app.querySelector('[data-stage-title]')?.focus({ preventScroll: true });
}

function openCollection(collection) {
  current = collection;
  brokenShare = false;
  if (collection.kind === 'kit') setView('plan');
  else showStage(stages[0]);
}

function editPlan(nextStage) {
  if (current.kind === 'kit') {
    const source = collections.find(collection => collection.id === current.id &&
      current.items.every(item => collection.items.some(candidate => candidate.id === item.id)));
    if (source && !selections.has(source.id)) {
      const previous = chosen();
      current = source;
      selections.set(selectionKey(), previous);
    }
  }
  showStage(nextStage);
}

function choose(id, status, solution) {
  const item = current.items.find(entry => entry.id === id);
  if (!item) return;
  const next = { ...chosen() };
  const toggledOff = status !== 'custom' && statusOf(next[id]) === status;
  if (toggledOff) delete next[id];
  else {
    for (const candidate of current.items) {
      if (stageFor(candidate) === stageFor(item)) delete next[candidate.id];
    }
    next[id] = status === 'custom' ? { status, solution } : status;
  }
  selections.set(selectionKey(), next);
  itemId = id;
  native?.selectionFeedback();
  render();
}

function formField(label, name, value, max, { area = false, required = false } = {}) {
  const options = ' name="' + name + '" maxlength="' + max + '"' + (required ? ' required' : '');
  const field = area ? '<textarea' + options + ' rows="2">' + html(value) + '</textarea>' : '<input' + options + ' value="' + html(value) + '">';
  return '<label>' + label + field + '</label>';
}

function editOption(item, index, length) {
  const start = '<section class="editor-item"><div class="editor-item-head"><strong>Вариант ' + (index + 1) + '</strong><div>';
  const controls = [[-1, 'Поднять', '↑', index === 0], [1, 'Опустить', '↓', index === length - 1]].map(([step, label, icon, disabled]) =>
    '<button type="button" class="icon-button" data-action="move" data-id="' + item.id + '" data-step="' + step + '" aria-label="' + label +
    ' вариант ' + (index + 1) + '"' + (disabled ? ' disabled' : '') + '>' + icon + '</button>').join('');
  const stageSelect = '<label>Шаг<select name="' + item.id + '.stage">' + stages.map(stageName =>
    '<option value="' + stageName + '"' + (stageName === stageFor(item) ? ' selected' : '') + '>' + stageInfo[stageName].label + '</option>').join('') + '</select></label>';
  const artSelect = '<label>Иллюстрация<select name="' + item.id + '.art">' + Object.entries(artNames).map(([key, name]) =>
    '<option value="' + key + '"' + (key === item.art ? ' selected' : '') + '>' + name + '</option>').join('') + '</select></label>';
  return start + controls + '<button type="button" class="icon-button" data-action="delete-item" data-id="' + item.id +
    '" aria-label="Удалить вариант ' + (index + 1) + '">×</button></div></div><div class="editor-fields">' +
    formField('Название варианта', item.id + '.name', item.name, 70, { required: true }) + stageSelect + artSelect +
    formField('Зачем нужен', item.id + '.role', item.role, 180, { required: true }) +
    formField('Чем заменить', item.id + '.alternative', item.alternative, 140) +
    formField('HTTPS-ссылка', item.id + '.link', item.link, 240) + '</div></section>';
}

function editorView() {
  const draft = editorDraft;
  return '<section class="view-head"><h1>Выпуски автора</h1><p>' +
    (native ? 'Изменения увидят зрители выпуска.' : 'Правки хранятся в браузере. Зрители увидят их по новой ссылке.') +
    '</p></section><section class="editor"><div class="editor-controls"><label>Выпуск<select id="editor-select">' +
    collections.map(collection => '<option value="' + collection.id + '"' + (draft.id === collection.id ? ' selected' : '') + '>' + html(collection.title) + '</option>').join('') +
    (collections.every(collection => collection.id !== draft.id) ? '<option selected value="' + draft.id + '">Новый выпуск</option>' : '') +
    '</select></label><button class="secondary" data-action="new-collection">+ Выпуск</button></div>' +
    '<form id="collection-form"><div class="editor-fields">' + formField('Название', 'title', draft.title, 90, { required: true }) +
    formField('Что снимаем?', 'task', draft.task, 90) + formField('Подпись выпуска', 'episode', draft.episode, 36) +
    formField('HTTPS-ссылка на выпуск', 'video', draft.video, 240) + formField('Описание', 'description', draft.description, 350, { area: true }) +
    '</div><h2>Варианты для съёмки</h2>' + draft.items.map((item, index) => editOption(item, index, draft.items.length)).join('') +
    '<div class="editor-actions"><button class="secondary" type="button" data-action="new-item">+ Вариант</button>' +
    '<button class="primary" type="submit">Сохранить выпуск</button></div></form></section>' + linksView();
}

function linksView() {
  if (!native?.links?.length) return '';
  return '<section class="published"><h2>Опубликованные ссылки</h2><ul class="link-list">' + native.links.map(link =>
    '<li><span>' + html(link.title) + '</span><button class="secondary" data-action="revoke" data-id="' + html(link.token) + '">Отозвать ссылку</button></li>'
  ).join('') + '</ul></section>';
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
  const demoNotice = telegramSession ? '' : '<p class="demo-notice">Демо · планы в этом браузере</p>';
  const views = {
    home: () => homeView(collections, brokenShare),
    setup: () => setupView(current, stage, chosen(), itemId),
    plan: () => planView(current, chosen(), {
      storedPlan: current === saved[current.id] && !selections.has(selectionKey()),
      received: current === receivedCollection && !selections.has(selectionKey()),
      busy,
    }),
    saved: () => savedView(saved),
    editor: editorView,
  };
  app.innerHTML = demoNotice + views[view]();
  if (key) app.querySelector('[data-key="' + key + '"]')?.focus({ preventScroll: true });
  document.querySelector('[data-nav="editor"]').hidden = telegramSession && !native?.isAuthor;
  for (const button of document.querySelectorAll('[data-nav]')) {
    if (button.dataset.nav === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

function updateDraft() {
  const form = document.querySelector('#collection-form');
  if (!form) return;
  const data = new FormData(form);
  for (const key of ['title', 'task', 'episode', 'video', 'description']) editorDraft[key] = data.get(key);
  editorDraft.items = editorDraft.items.map(item => ({
    id: item.id, name: data.get(item.id + '.name'), role: data.get(item.id + '.role'),
    alternative: data.get(item.id + '.alternative'), art: data.get(item.id + '.art'),
    stage: data.get(item.id + '.stage'), link: data.get(item.id + '.link'),
  }));
}

function makeId(prefix) {
  return prefix + '-' + [...crypto.getRandomValues(new Uint8Array(8))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function newItem() {
  return { id: makeId('item'), name: '', role: '', alternative: '', art: 'stand', stage: 'frame', link: '' };
}

function browserShare(snapshot) {
  const url = new URL(location.href);
  url.search = '?demo=1';
  url.hash = 's=' + encodeShare(snapshot);
  return url.href;
}

async function showShare(snapshot) {
  if (!snapshot) return;
  const isPlan = snapshot.kind === 'kit';
  document.querySelector('#share-title').textContent = isPlan ? 'Поделиться планом' : 'Ссылка на выпуск';
  const description = isPlan ? 'По ссылке откроются сохранённые решения для кадра, звука и света.' :
    'По ссылке откроется задача из этого выпуска. Получатель сможет составить свой план.';
  document.querySelector('#share-description').textContent = native ? description : description + ' Ссылка ведёт в демо.';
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
  const source = current;
  const key = selectionKey();
  const selection = chosen();
  const kit = createSavedKit(source, selection);
  busy = true;
  render();
  try {
    const result = native ? (await native.call('save', {
      collectionId: source.id, collectionKind: source.kind, selection, openedShare: source === receivedCollection,
    })).kit : kit;
    if (native) saved = { ...saved, [result.id]: result };
    else persist(collections, { ...saved, [result.id]: result });
    if (selections.get(key) === selection) selections.delete(key);
    notify('План сохранён');
    if (current === source && view === 'plan') openCollection(result);
  } finally {
    busy = false;
    if (view === 'plan') render();
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
  } catch {
    shareUrl.select();
    if (!document.execCommand('copy')) throw new Error('Скопируй выделенную ссылку');
  }
  notify('Ссылка скопирована');
}

async function click(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id, item, status, step, stage: nextStage } = button.dataset;
  if (connection && action !== 'connect') return;
  try {
    switch (action) {
      case 'connect':
        await openTelegram();
        break;
      case 'home':
        brokenShare = false;
        setView('home');
        break;
      case 'collection':
        openCollection(collections.find(collection => collection.id === id));
        break;
      case 'stage':
        showStage(nextStage);
        break;
      case 'edit-plan':
        editPlan(nextStage);
        break;
      case 'review':
        setView('plan');
        break;
      case 'item':
        itemId = id;
        render();
        break;
      case 'saved':
        setView('saved');
        break;
      case 'editor':
        editorDraft = structuredClone(collections.find(collection => collection.id === current.id) ?? collections[0]);
        setView('editor');
        break;
      case 'choose':
        choose(item, status);
        break;
      case 'clear-choice': {
        const next = { ...chosen() };
        delete next[id];
        selections.set(selectionKey(), next);
        render();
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
        await copyLink();
        break;
      case 'send':
        if (native) native.send(shareUrl.value);
        else await navigator.share({ title: 'Полка', url: shareUrl.value });
        break;
      case 'new-collection':
        editorDraft = { id: makeId('shelf'), title: '', task: '', episode: '', video: '', description: '', hero: 'phone-shelf', theme: 'peach', items: [newItem()] };
        render();
        break;
      case 'new-item':
        updateDraft();
        if (editorDraft.items.length >= 10) throw new Error('В выпуске поместится до 10 вариантов');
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
        if (editorDraft.items.length < 2) throw new Error('Оставь хотя бы один вариант');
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
window.addEventListener('hashchange', () => {
  if (telegramSession) return;
  const nextToken = new URLSearchParams(location.hash.slice(1)).get('s');
  if (nextToken === shareToken) return;
  shareToken = nextToken;
  receivedCollection = decodeShare(nextToken);
  if (dialog.open) dialog.close();
  if (receivedCollection) {
    openCollection(receivedCollection);
    return;
  }
  const collection = collections.find(entry => entry.id === params.get('c'));
  brokenShare = nextToken !== null || (params.has('c') && !collection);
  if (collection && !brokenShare) openCollection(collection);
  else setView('home');
});
document.addEventListener('change', event => {
  if (event.target.id !== 'editor-select') return;
  const selection = collections.find(collection => collection.id === event.target.value);
  if (selection) editorDraft = structuredClone(selection);
  render();
});
document.addEventListener('submit', async event => {
  if (event.target.id === 'solution-form') {
    event.preventDefault();
    const solution = new FormData(event.target).get('solution').trim();
    if (solution) choose(event.target.dataset.item, 'custom', solution);
    else notify('Впиши свой вариант');
    return;
  }
  if (event.target.id !== 'collection-form') return;
  event.preventDefault();
  try {
    updateDraft();
    const collection = normalizeCollection(editorDraft);
    const next = collections.some(entry => entry.id === collection.id)
      ? collections.map(entry => entry.id === collection.id ? collection : entry)
      : [...collections, collection];
    if (native) collections = (await native.call('edit', { collection })).collections;
    else persist(next);
    notify('Выпуск обновлён');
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
    view = receivedCollection?.kind === 'kit' ? 'plan' : receivedCollection ? 'setup' : 'home';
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
