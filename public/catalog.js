import { normalizeCollection } from './domain.js';
import { legacyCatalog } from './legacy-catalog.js';

export const catalog = [
  {
    id: 'phone', title: 'Съёмка на телефон', task: 'Разговор на телефон',
    description: 'Один человек в кадре. Подойдёт для обращения, объяснения или короткого видео.',
    episode: 'Разбор RØDE', theme: 'peach', hero: 'phone-shelf',
    video: 'https://www.youtube.com/watch?v=aaqoldttfvY',
    items: [
      { id: 'stand', name: 'Штатив для телефона', role: 'Держит телефон на уровне глаз и освобождает руки.', alternative: 'Стопка книг и широкая устойчивая опора.', art: 'stand' },
      { id: 'lav', name: 'Петличный микрофон', role: 'Оставляет голос разборчивым, даже когда телефон стоит далеко.', alternative: 'Проводная гарнитура с микрофоном. Проверь разъём телефона.', art: 'lav', link: 'https://rode.com/en-us/products/Smartlav-plus' },
      { id: 'light', name: 'Компактная лампа', role: 'Подсвечивает лицо, если уже стемнело.', alternative: 'Сядь боком к окну. Резкий свет рассей шторой.', art: 'light' },
      { id: 'earbuds', name: 'Проводные наушники', role: 'Помогают услышать шум и трение о микрофон до записи.', alternative: 'Наушники, которыми обычно слушаешь музыку.', art: 'earbuds' },
    ],
  },
  {
    id: 'podcast', title: 'Подкаст на одном столе', task: 'Подкаст за столом',
    description: 'Один голос в комнате. Добавь статичный кадр, если записываешь видео.',
    episode: 'Разбор Shure', theme: 'blue', hero: 'podcast-shelf',
    video: 'https://www.youtube.com/watch?v=_Uk0YJN_mws',
    items: [
      { id: 'podcast-camera', name: 'Телефон на стойке', role: 'Стоит на уровне глаз. В кадре помещаются лицо и микрофон.', alternative: 'Положи несколько книг под устойчивую подставку телефона.', art: 'stand', stage: 'frame' },
      { id: 'mic', name: 'Динамический USB-микрофон', role: 'Пишет голос вблизи и подключается к компьютеру по USB.', alternative: 'Гарнитура в тихой комнате.', art: 'mic', link: 'https://www.shure.com/en-US/docs/guide/mv7plus' },
      { id: 'podcast-light', name: 'Лампа сбоку от стола', role: 'Освещает лицо под углом и оставляет фон спокойным.', alternative: 'Разверни стол боком к окну.', art: 'light', stage: 'light' },
      { id: 'desk-stand', name: 'Настольная подставка', role: 'Поднимает микрофон так, чтобы к нему не пришлось наклоняться.', alternative: 'Штатная стойка на устойчивой подставке.', art: 'stand' },
      { id: 'headphones', name: 'Закрытые наушники', role: 'Позволяют услышать фон и почти не пропускают воспроизведение в микрофон.', alternative: 'Проводные внутриканальные наушники.', art: 'headphones' },
      { id: 'cloth', name: 'Плотная ткань', role: 'Уменьшает резкие отражения от гладкого стола.', alternative: 'Толстое полотенце или плед.', art: 'cloth' },
    ],
  },
].map(collection => normalizeCollection(collection));

export const starterUpdates = legacyCatalog.map(previous => ({
  before: JSON.stringify(previous),
  after: catalog.find(collection => collection.id === previous.id),
}));

export function refreshStarter(collection) {
  const stored = JSON.stringify(collection);
  return starterUpdates.find(update => update.before === stored)?.after ?? collection;
}

export const artNames = {
  stand: 'Стойка', lav: 'Петличка', light: 'Лампа', earbuds: 'Вкладыши',
  mic: 'Микрофон', headphones: 'Наушники', cloth: 'Ткань',
};

export const stageInfo = {
  frame: { label: 'Кадр', heading: 'Поставь камеру на уровне глаз', check: 'Сядь на своё место и проверь, что в кадре видно лицо и есть место над головой.' },
  sound: { label: 'Звук', heading: 'Поставь микрофон ближе', check: 'Запиши несколько секунд обычным голосом и переслушай. Фон должен быть тише речи.' },
  light: { label: 'Свет', heading: 'Повернись к свету', check: 'Проверь, что на лице видны глаза, а светлые участки сохраняют детали.' },
};
