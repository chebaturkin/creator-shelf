// Exact normalized starter records shipped before the shooting planner.
export const legacyCatalog = [
  {
    kind: 'collection',
    id: 'phone',
    title: 'Съёмка на телефон',
    description: 'Стабильный кадр, разборчивый голос и свет у окна для разговорного видео.',
    episode: 'Из выпуска 01',
    theme: 'peach',
    hero: 'phone-shelf',
    items: [
      { id: 'stand', name: 'Штатив для телефона', role: 'Держит телефон на уровне глаз и освобождает руки.', alternative: 'Стопка книг и широкая устойчивая опора.', art: 'stand', link: '' },
      { id: 'lav', name: 'Петличный микрофон', role: 'Оставляет голос разборчивым, даже когда телефон стоит далеко.', alternative: 'Проводная гарнитура с микрофоном. Проверь разъём телефона.', art: 'lav', link: 'https://rode.com/en-us/products/Smartlav-plus' },
      { id: 'light', name: 'Компактная лампа', role: 'Подсвечивает лицо, если окно сбоку или уже стемнело.', alternative: 'Подвинься боком к окну и рассей свет шторой.', art: 'light', link: '' },
      { id: 'earbuds', name: 'Проводные наушники', role: 'Помогают услышать шум и трение о микрофон до записи.', alternative: 'Наушники, которыми обычно слушаешь музыку.', art: 'earbuds', link: '' },
    ],
  },
  {
    kind: 'collection',
    id: 'podcast',
    title: 'Подкаст на одном столе',
    description: 'Сборка для записи голоса в небольшой комнате. Всё нужное помещается на столе.',
    episode: 'Из выпуска 02',
    theme: 'blue',
    hero: 'podcast-shelf',
    items: [
      { id: 'mic', name: 'Динамический USB-микрофон', role: 'Пишет голос вблизи и подключается к компьютеру по USB.', alternative: 'Гарнитура в тихой комнате.', art: 'mic', link: 'https://www.shure.com/en-US/docs/guide/mv7plus' },
      { id: 'desk-stand', name: 'Настольная подставка', role: 'Поднимает микрофон так, чтобы к нему не пришлось наклоняться.', alternative: 'Штатная стойка на устойчивой подставке.', art: 'stand', link: '' },
      { id: 'headphones', name: 'Закрытые наушники', role: 'Позволяют услышать фон и почти не пропускают воспроизведение в микрофон.', alternative: 'Проводные внутриканальные наушники.', art: 'headphones', link: '' },
      { id: 'cloth', name: 'Плотная ткань', role: 'Уменьшает резкие отражения от гладкого стола.', alternative: 'Толстое полотенце или плед.', art: 'cloth', link: '' },
    ],
  },
];
