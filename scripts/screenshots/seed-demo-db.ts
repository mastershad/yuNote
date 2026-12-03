/**
 * Builds the demo database for Play Store screenshots with the app's own
 * data layer (same migrations, journal and invariants as on a phone).
 *
 * Not a test: run it through Jest only to get the TypeScript + op-sqlite
 * Node setup the tests use (see scripts/screenshots/README.md):
 *
 *   SEED_LANG=en SEED_OUT=<dir> npx jest --testMatch "**\/scripts/screenshots/seed-demo-db.ts"
 *
 * Writes <dir>/yunote.sqlite.
 */
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openMigratedDatabase } from '../../src/db/connection';
import { addNoteToClass, createClassFromNotes } from '../../src/data/classes';
import { addListItem, createList, updateListItem } from '../../src/data/lists';
import { createNote } from '../../src/data/notes';

type Item = [text: string, checked?: boolean];
interface Demo {
  classes: Array<{ name: string; notes: Array<[title: string, content: string]> }>;
  notes: Array<[title: string, content: string]>;
  lists: Array<{ title: string; items: Item[] }>;
}

const DEMO: Record<'en' | 'ru', Demo> = {
  en: {
    classes: [
      {
        name: 'Trip to Lisbon',
        notes: [
          ['Flights', 'Out Fri 7:40, seat 14A. Back Mon 19:05. Check in 24 h before.'],
          ['Places to see', 'Belém Tower, LX Factory, Alfama at sunset, tram 28 early in the morning.'],
          ['Where to eat', 'Time Out Market for lunch. Pastéis de Belém — go before 10.'],
        ],
      },
      {
        name: 'Work',
        notes: [
          ['Q1 ideas', 'Simplify onboarding to one screen. Weekly digest email. Dark mode for reports.'],
          ['1:1 with Anna', 'Feedback on the launch plan. Ask about the conference budget.'],
        ],
      },
    ],
    notes: [
      ['Books to read', 'Project Hail Mary\nThe Overstory\nPiranesi\nKlara and the Sun'],
      ['Gift ideas for Mom', 'Pottery class voucher, a good olive oil, photo book from the summer.'],
      ['Cabin Wi-Fi', 'Network: PineHill_5G. Password is on the fridge.'],
    ],
    lists: [
      {
        title: 'Groceries',
        items: [['Oat milk', true], ['Avocados'], ['Sourdough bread', true], ['Coffee beans'], ['Cherry tomatoes'], ['Feta'], ['Lemons']],
      },
      {
        title: 'Packing for Lisbon',
        items: [['Passport', true], ['Phone charger', true], ['Sunglasses'], ['Swimsuit'], ['Travel adapter'], ['Comfortable shoes']],
      },
      {
        title: 'Weekend',
        items: [['Water the plants', true], ['Call grandma'], ['Fix the bike light'], ['Return library books']],
      },
    ],
  },
  ru: {
    classes: [
      {
        name: 'Поездка в Лиссабон',
        notes: [
          ['Перелёт', 'Туда в пт 7:40, место 14A. Обратно в пн 19:05. Регистрация за сутки.'],
          ['Что посмотреть', 'Башня Белен, LX Factory, Алфама на закате, трамвай 28 рано утром.'],
          ['Где поесть', 'Обед на Time Out Market. За паштел-де-ната в Белен — до 10 утра.'],
        ],
      },
      {
        name: 'Работа',
        notes: [
          ['Идеи на квартал', 'Сократить онбординг до одного экрана. Еженедельная рассылка. Тёмная тема для отчётов.'],
          ['Встреча с Анной', 'Отзыв о плане запуска. Спросить про бюджет на конференцию.'],
        ],
      },
    ],
    notes: [
      ['Что почитать', 'Проект «Аве Мария»\nВерхний ярус\nПиранези\nКлара и Солнце'],
      ['Подарок маме', 'Сертификат на гончарный мастер-класс, хорошее оливковое масло, фотокнига с лета.'],
      ['Wi-Fi на даче', 'Сеть: Sosnovka_5G. Пароль на холодильнике.'],
    ],
    lists: [
      {
        title: 'Продукты',
        items: [['Овсяное молоко', true], ['Авокадо'], ['Хлеб на закваске', true], ['Кофе в зёрнах'], ['Черри'], ['Фета'], ['Лимоны']],
      },
      {
        title: 'Собрать в Лиссабон',
        items: [['Паспорт', true], ['Зарядка', true], ['Солнечные очки'], ['Купальник'], ['Переходник для розетки'], ['Удобная обувь']],
      },
      {
        title: 'Выходные',
        items: [['Полить цветы', true], ['Позвонить бабушке'], ['Починить фонарь на велосипеде'], ['Сдать книги в библиотеку']],
      },
    ],
  },
};

test('seed demo database', async () => {
  const lang = process.env.SEED_LANG as 'en' | 'ru';
  const out = process.env.SEED_OUT;
  if (!DEMO[lang] || !out) throw new Error('Set SEED_LANG=en|ru and SEED_OUT=<dir>');
  const file = join(out, 'yunote.sqlite');
  if (existsSync(file)) rmSync(file);

  const demo = DEMO[lang];
  const db = await openMigratedDatabase({ name: 'yunote.sqlite', location: out });
  // The app lists newest first, so everything is created in reverse of the
  // order it should appear in: lists top-down as declared, classes above
  // loose notes.
  try {
    for (const [title, content] of [...demo.notes].reverse()) await createNote(db, { title, content });
    for (const group of [...demo.classes].reverse()) {
      const created = [];
      for (const [title, content] of group.notes) created.push(await createNote(db, { title, content }));
      const [first, second, ...rest] = created;
      const cls = await createClassFromNotes(db, { noteAId: first.id, noteBId: second.id, name: group.name });
      for (const note of rest) await addNoteToClass(db, { noteId: note.id, classId: cls.id });
    }
    for (const list of [...demo.lists].reverse()) {
      const created = await createList(db, list.title);
      for (const [text, checked] of list.items) {
        const item = await addListItem(db, created.id, text);
        if (checked) await updateListItem(db, item.id, { checked: true });
      }
    }
  } finally {
    db.close();
  }
  expect(existsSync(file)).toBe(true);
});
