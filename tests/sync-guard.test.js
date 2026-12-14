'use strict';
// Захист після інциденту грудня 2026: браузер на телефоні стер пам'ять сайту
// разом з адресою синхронізації, трекер відкрився порожнім, і здавалось, що
// дані зникли (насправді вони лежали в Google Таблиці). Тепер:
//  - без синхронізації зверху висить плашка з кнопкою "Підключити";
//  - трекер просить браузер не чистити пам'ять сайту (navigator.storage.persist);
//  - повторне підключення на порожньому пристрої лише ЧИТАЄ таблицю, нічого
//    в ній не перезаписує (у т.ч. зі старою версією скрипта без action=getall).

const test = require('node:test');
const assert = require('node:assert/strict');
const { mountTracker, flush, readLocal } = require('./helpers/tracker');

const click = (dom, el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbzSRAC9uunVuyGqtTBiPVfiTzKgeIw_tzhan8MAF-wLk-8XUtjq-UhQwLsJpOXOtOd0bw/exec';

test('пам\'ять браузера чиста (ключа адреси немає) — синхронізація вмикається сама з вшитою адресою, плашки немає', async () => {
  const urls = [];
  const fetchImpl = async (url) => { urls.push(String(url)); return { json: async () => ({ items: {} }) }; };
  const dom = mountTracker({ defaultSync: true, fetchImpl });
  await flush();
  assert.ok(urls.some((u) => u.startsWith(DEFAULT_URL)), 'запит пішов на вшиту адресу');
  assert.equal(dom.window.document.querySelector('#sync-warning').children.length, 0);
  assert.match(dom.window.document.getElementById('sync-status').textContent, /увімкнена/);
});

test('синхронізацію вимкнено вручну (порожня адреса) — плашка; "Увімкнути" повертає вшиту адресу й підтягує дані', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(String(url));
    return { json: async () => ({ items: { 'week:1': JSON.stringify({ weight: 75.4, debtAmt: null, capitalAmt: null, checks: {}, logDays: Array(7).fill(false), calorieDays: Array(7).fill(false), custom: {} }) } }) };
  };
  const dom = mountTracker({ fetchImpl }); // хелпер кладе '' = вимкнено вручну
  await flush();
  const { document, localStorage } = dom.window;
  const box = document.querySelector('#sync-warning .sync-warning');
  assert.ok(box, 'плашка є');
  assert.match(box.textContent, /Синхронізацію вимкнено/);
  assert.equal(urls.length, 0, 'поки вимкнено, в мережу не ходимо');
  click(dom, document.getElementById('sync-warning-btn'));
  await flush(12);
  assert.equal(localStorage.getItem('tracker:weburl'), null, 'позначку "вимкнено" знято');
  assert.ok(urls.some((u) => u.startsWith(DEFAULT_URL)));
  assert.equal(readLocal(dom, 'week:1').weight, 75.4, 'дані підтягнулись');
  assert.equal(document.querySelector('#sync-warning').children.length, 0, 'плашка зникла');
});

test('з увімкненою синхронізацією плашки немає', async () => {
  const fetchImpl = async () => ({ json: async () => ({ items: {} }) });
  const dom = mountTracker({ weburl: 'https://example.com/exec', fetchImpl });
  await flush();
  assert.equal(dom.window.document.querySelector('#sync-warning').children.length, 0);
});

test('після підключення в налаштуваннях плашка зникає', async () => {
  const fetchImpl = async () => ({ json: async () => ({ items: {} }) });
  const dom = mountTracker({ fetchImpl });
  await flush();
  const { document } = dom.window;
  click(dom, document.getElementById('setup-goals'));
  document.getElementById('goal-sync-url').value = 'https://example.com/exec';
  click(dom, document.getElementById('goals-save'));
  await flush(12);
  assert.equal(document.querySelector('#sync-warning').children.length, 0);
});

test('трекер просить браузер зберігати пам\'ять сайту (navigator.storage.persist)', async () => {
  let asked = 0;
  const dom = mountTracker();
  await flush();
  const win = dom.window;
  Object.defineProperty(win.navigator, 'storage', { value: { persist: () => { asked++; return Promise.resolve(true); } }, configurable: true });
  // load() запускається знову після збереження адреси синхронізації
  win.fetch = async () => ({ json: async () => ({ items: {} }) });
  click(dom, win.document.getElementById('setup-goals'));
  win.document.getElementById('goal-sync-url').value = 'https://example.com/exec';
  click(dom, win.document.getElementById('goals-save'));
  await flush(12);
  assert.ok(asked >= 1, 'persist() запитано');
});

test('повторне підключення на порожньому пристрої зі старою версією скрипта: дані повертаються, у таблицю нічого не пишеться', async () => {
  const week = (w) => JSON.stringify({ weight: w, debtAmt: 183, capitalAmt: 183, checks: { w1: true }, logDays: Array(7).fill(true), calorieDays: Array(7).fill(false), custom: {} });
  const items = {
    cycle: JSON.stringify({ id: 2, start: '2026-11-23' }),
    goals: JSON.stringify({ weightStart: 75.5, weightEnd: 70, debtStart: 0, debtEnd: 2200, capitalStart: 0, capitalEnd: 2200 }),
    'week:1': week(75.4), 'week:2': week(75.8),
    'archive:1': JSON.stringify({ v: 1, id: 1, start: '2026-07-27', end: '2026-10-18', endedEarly: false, savedAt: '2026-11-18T17:59:21.316Z',
      goals: { weightStart: 81, weightEnd: 75, debtStart: 0, debtEnd: 1800, capitalStart: 0, capitalEnd: 1800 }, tactics: [],
      weeks: { 12: JSON.parse(week(76)) }, scores: [94, 91, 94, 52, 89, 87, 86, 86, 80, 83, 80, 86] }),
  };
  const posts = [];
  const fetchImpl = async (url, init) => {
    if (init && init.method === 'POST') { posts.push(JSON.parse(init.body).key); return { json: async () => ({}) }; }
    const u = new URL(url);
    if (u.searchParams.get('action') === 'getall') return { json: async () => ({ value: null }) }; // скрипт липня 2026 не знає getall
    const k = u.searchParams.get('key');
    return { json: async () => ({ key: k, value: items[k] || null }) };
  };
  const dom = mountTracker({ now: new Date(2026, 11, 14, 11), fetchImpl });
  await flush();
  const { document } = dom.window;
  click(dom, document.getElementById('setup-goals'));
  document.getElementById('goal-sync-url').value = 'https://example.com/exec';
  click(dom, document.getElementById('goals-save'));
  await flush(30);

  assert.deepEqual(posts, [], 'жодного запису в таблицю');
  assert.equal(document.getElementById('cycle-num').textContent, 'Цикл 2');
  assert.equal(readLocal(dom, 'goals').weightStart, 75.5);
  assert.equal(readLocal(dom, 'week:2').weight, 75.8);
  assert.equal(readLocal(dom, 'archive:1').weeks['12'].weight, 76);
});
