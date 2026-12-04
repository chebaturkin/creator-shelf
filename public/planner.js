import { stageInfo } from './catalog.js';
import { stageFor, stages } from './domain.js';

export const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const image = (name, className = '') => '<img class="' + className + '" src="./assets/' + name + '.webp" alt="" width="400" height="400" decoding="async">';
const arrow = '<span class="arrow" aria-hidden="true">→</span>';
const taskName = collection => collection.task || collection.title;
const stepLabel = stage => stageInfo[stage].label;
const setButton = (stage, caption, classes = 'text-button', label = caption) => '<button class="' + classes +
  '" data-action="edit-plan" data-stage="' + stage + '" aria-label="' + html(label) + '">' + caption + '</button>';
export const statusOf = decision => typeof decision === 'string' ? decision : decision?.status;

function choices(collection, selection) {
  return collection.items.filter(item => statusOf(selection[item.id]));
}

function completeStages(collection, selection) {
  return new Set(choices(collection, selection)
    .filter(item => statusOf(selection[item.id]) !== 'add')
    .map(stageFor));
}

function taskCard(collection) {
  return '<button class="task-card" data-action="collection" data-id="' + collection.id + '"><span class="task-art">' +
    image(collection.id === 'podcast' ? 'mic' : collection.items[0].art) + '</span><span class="task-copy"><strong>' +
    html(taskName(collection)) + '</strong><small>' + html(collection.description || collection.episode) + '</small></span>' + arrow + '</button>';
}

export function homeView(collections, brokenShare) {
  if (brokenShare) {
    return '<section class="view-head"><h1>План по ссылке недоступен</h1><p>Попроси новую ссылку или выбери задачу.</p></section><div class="task-list">' +
      collections.map(taskCard).join('') + '</div>';
  }
  return '<section class="home-hero"><div><h1>Что <span>снимаем?</span></h1><p>Собери кадр, звук и свет из того, что уже есть.</p></div>' +
    '<div class="frame-preview" aria-hidden="true">' + image('stand') + '</div></section>' +
    '<section class="task-list" aria-label="Задачи для съёмки">' + collections.map(taskCard).join('') + '</section>';
}

function episodeLink(collection) {
  if (!collection.video) return collection.episode ? '<span>' + html(collection.episode) + '</span>' : '';
  return '<a href="' + html(collection.video) + '" target="_blank" rel="noopener noreferrer">' +
    html(collection.episode || 'Выпуск') + ' <span aria-hidden="true">↗</span></a>';
}

function stepMenu(activeStage, done) {
  return '<div class="step-menu" aria-label="Шаги съёмки">' + stages.map(stage => {
    const active = stage === activeStage;
    return '<button class="step-button" data-key="stage-' + stage + '" data-action="stage" data-stage="' + stage + '"' +
      (active ? ' aria-current="step"' : '') + '><span class="step-marker' + (done.has(stage) ? ' complete' : '') + '">' +
      (done.has(stage) ? '✓' : stages.indexOf(stage) + 1) + '</span><span>' + stepLabel(stage) + '</span></button>';
  }).join('') + '</div>';
}

function option(item, status, active, headline, detail) {
  return '<button class="option" data-key="' + item.id + '-' + status + '" data-action="choose" data-item="' + item.id +
    '" data-status="' + status + '" aria-pressed="' + active + '"><span><strong>' + html(headline) + '</strong><small>' +
    html(detail) + '</small></span><i aria-hidden="true">' + (active ? '✓' : '') + '</i></button>';
}

function stagePanel(collection, stage, selection, selectedItemId) {
  const info = stageInfo[stage];
  const items = collection.items.filter(item => stageFor(item) === stage);
  const item = items.find(item => item.id === selectedItemId) ?? items.find(item => statusOf(selection[item.id])) ?? items[0];
  const heading = '<div class="stage-head"><div><h2 tabindex="-1" data-stage-title>' + html(info.heading) +
    '</h2><p>' + html(info.check) + '</p></div>' + (item ? image(item.art, 'stage-illustration') : '') + '</div>';
  if (!item) return '<section class="stage-panel">' + heading + '<p class="missing-stage">В этом выпуске для шага нет отдельной подсказки.</p></section>';

  const selected = selection[item.id];
  const status = statusOf(selected);
  return '<section class="stage-panel" data-card="' + item.id + '"><div class="stage-inner">' + heading +
    '<div class="options">' + option(item, 'own', status === 'own', 'Уже есть', item.name) +
    (item.alternative ? option(item, 'alternative', status === 'alternative', 'Возьму замену', item.alternative) : '') +
    '</div><details class="own-option"' + (status === 'custom' ? ' open' : '') + '><summary>Свой вариант' +
    (status === 'custom' ? '<span class="selected-note">выбран</span>' : '') + '</summary>' +
    '<form id="solution-form" data-item="' + item.id + '"><label for="solution">Что используешь?</label><div><input id="solution" name="solution" maxlength="120" value="' +
    html(selected?.solution ?? '') + '" placeholder="Например, держатель на полке" required><button class="secondary" type="submit">Выбрать</button></div></form></details>' +
    '<details class="episode-options"><summary>Подробности из выпуска</summary><p>' + html(item.role) + '</p>' +
    (item.link ? '<a class="item-link" href="' + html(item.link) + '" target="_blank" rel="noopener noreferrer">Посмотреть предмет <span aria-hidden="true">↗</span></a>' : '') +
    (items.length > 1 ? '<div>' + items.filter(candidate => candidate !== item).map(candidate =>
      '<button class="secondary" data-action="item" data-id="' + candidate.id + '">' + html(candidate.name) + '</button>').join('') + '</div>' : '') +
    '</details>' +
    (status ? '<button class="text-button clear-choice" data-action="clear-choice" data-id="' + item.id + '">Снять отметку</button>' : '') +
    '</div></section>';
}

export function setupView(collection, stage, selection, selectedItemId) {
  const index = stages.indexOf(stage);
  const next = stages[index + 1];
  const done = completeStages(collection, selection);
  return '<header class="setup-heading"><div><button class="text-button back" data-action="home">← Что снимаем?</button>' +
    '<h1>' + html(taskName(collection)) + '</h1></div><div class="episode-link">' + episodeLink(collection) +
    '<button class="text-button" data-action="share-current">Поделиться задачей</button></div></header>' +
    '<div class="setup-sheet">' + stepMenu(stage, done) + stagePanel(collection, stage, selection, selectedItemId) +
    '<div class="step-actions"><span role="status">' + done.size + ' из 3 шагов решено</span><button class="primary" data-action="' +
    (next ? 'stage' : 'review') + '"' + (next ? ' data-stage="' + next + '"' : '') + '>' +
    (next === 'sound' ? 'Дальше к звуку' : next === 'light' ? 'Дальше к свету' : 'Посмотреть план') + arrow + '</button></div></div>';
}

function resultText(item, decision) {
  switch (statusOf(decision)) {
    case 'alternative':
      return item.alternative;
    case 'custom':
      return decision.solution;
    default:
      return item.name;
  }
}

function planRow(collection, stage, selection, readOnly) {
  const items = choices(collection, selection).filter(item => stageFor(item) === stage);
  const editLabel = items.length ? 'Изменить' : 'Выбрать';
  return '<section class="plan-row"><h2>' + stepLabel(stage) + '</h2><div>' +
    (items.length ? items.map(item => '<p class="plan-answer" data-entry="' + item.id + '">' + html(resultText(item, selection[item.id])) +
      (statusOf(selection[item.id]) === 'add' ? '<small>Нужно подготовить</small>' : '') + '</p>').join('') :
      '<p class="pending">' + (readOnly ? 'Решение не указано' : 'Ещё выбрать') + '</p>') + '</div>' +
    (readOnly ? '' : setButton(stage, editLabel, 'text-button', editLabel + ' ' + stepLabel(stage).toLowerCase())) + '</section>';
}

export function planView(collection, selection, { storedPlan, received, busy }) {
  const readOnly = collection.kind === 'kit' && (storedPlan || received);
  const hasSelection = choices(collection, selection).length > 0;
  const ready = completeStages(collection, selection).size === stages.length;
  const action = storedPlan && !busy
    ? '<button class="primary" data-action="share-current">Поделиться планом' + arrow + '</button>'
    : '<button class="primary" data-action="save"' + (!hasSelection || busy ? ' disabled' : '') + '>' +
      (busy ? 'Сохраняем…' : received ? 'Сохранить себе' : 'Сохранить план') + '</button>';
  const hint = storedPlan ? 'По ссылке откроются эти решения для кадра, звука и света.' :
    ready ? '' : hasSelection ? 'Можно сохранить сейчас и вернуться к остальным шагам.' :
      'Выбери хотя бы одно решение, чтобы сохранить план.';
  return '<header class="view-head plan-heading"><button class="text-button back" data-action="home">← Что снимаем?</button><h1>План съёмки</h1><p>' +
    html(taskName(collection)) + (received ? ' · по ссылке' : '') + '</p></header><div class="plan-paper">' +
    stages.map(stage => planRow(collection, stage, selection, readOnly)).join('') +
    '<div class="plan-actions">' + (hint ? '<p>' + hint + '</p>' : '') + '<div>' +
    (readOnly ? setButton(stages[0], received ? 'Настроить под себя' : 'Изменить план', 'secondary') : '') + action +
    '</div></div></div>';
}

export function savedView(saved) {
  const plans = Object.values(saved).reverse();
  return '<section class="view-head"><h1>Мои планы</h1></section>' + (plans.length
    ? '<div class="saved-list">' + plans.map(plan => '<article class="saved-card">' +
      '<h2>' + html(taskName(plan)) + '</h2><p>' + completeStages(plan, Object.fromEntries(plan.items.map(item => [item.id, item.status]))).size +
      ' из 3 шагов решено</p><div><button class="primary" data-action="open-kit" data-id="' + plan.id +
      '">Открыть план</button><button class="secondary" data-action="share-kit" data-id="' + plan.id + '">Поделиться</button></div></article>').join('') + '</div>'
    : '<div class="empty"><p>Выбери, что снимаешь, и сохрани первый план.</p><button class="primary" data-action="home">К задачам</button></div>');
}
