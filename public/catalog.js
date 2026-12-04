import { normalizeCollection } from './domain.js';

export const catalog = [
  {
    id: 'phone', title: 'Съёмка на телефон',
    description: 'Всё, чтобы снять разговорное видео дома. Стабильный кадр, голос рядом и свет, который можно собрать у окна.',
    episode: 'Из выпуска 01', theme: 'peach', hero: 'phone-shelf',
    items: [
      { id: 'stand', name: 'Штатив для телефона', role: 'Держит телефон на уровне глаз и освобождает руки.', alternative: 'Стопка книг и широкая устойчивая опора.', art: 'stand' },
      { id: 'lav', name: 'Петличный микрофон', role: 'Оставляет голос разборчивым, даже когда телефон стоит далеко.', alternative: 'Проводная гарнитура с микрофоном. Проверь разъём телефона.', art: 'lav', link: 'https://rode.com/en-us/products/Smartlav-plus' },
      { id: 'light', name: 'Компактная лампа', role: 'Подсвечивает лицо, если окно сбоку или уже стемнело.', alternative: 'Подвинься боком к окну и рассей свет шторой.', art: 'light' },
      { id: 'earbuds', name: 'Проводные наушники', role: 'Помогают услышать шум и трение о микрофон до записи.', alternative: 'Наушники, которыми обычно слушаешь музыку.', art: 'earbuds' },
    ],
  },
  {
    id: 'podcast', title: 'Подкаст на одном столе',
    description: 'Сборка для записи одного голоса в небольшой комнате. Микрофон близко, всё нужное помещается на столе.',
    episode: 'Из выпуска 02', theme: 'blue', hero: 'podcast-shelf',
    items: [
      { id: 'mic', name: 'Динамический USB-микрофон', role: 'Записывает голос с близкого расстояния и подключается прямо к компьютеру.', alternative: 'Гарнитура в тихой комнате.', art: 'mic', link: 'https://www.shure.com/en-US/docs/guide/mv7plus' },
      { id: 'desk-stand', name: 'Настольная подставка', role: 'Поднимает микрофон так, чтобы к нему не пришлось наклоняться.', alternative: 'Штатная стойка на устойчивой подставке.', art: 'stand' },
      { id: 'headphones', name: 'Закрытые наушники', role: 'Позволяют услышать фон и почти не пропускают воспроизведение в микрофон.', alternative: 'Проводные внутриканальные наушники.', art: 'headphones' },
      { id: 'cloth', name: 'Плотная ткань', role: 'Уменьшает резкие отражения от гладкого стола.', alternative: 'Толстое полотенце или плед.', art: 'cloth' },
    ],
  },
].map(collection => normalizeCollection(collection));

export const artNames = {
  stand: 'Стойка', lav: 'Петличка', light: 'Лампа', earbuds: 'Вкладыши',
  mic: 'Микрофон', headphones: 'Наушники', cloth: 'Ткань',
};
