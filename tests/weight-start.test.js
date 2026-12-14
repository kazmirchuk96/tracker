'use strict';
// Користувач на 4-му тижні циклу не міг знайти, з якої ваги стартував:
// на графіку старт — порожня точка без числа, а точне значення було лише в
// налаштуваннях. Тепер старт видно в картці "Вага" і в рядку під графіком.

const test = require('node:test');
const assert = require('node:assert/strict');
const { mountTracker, flush } = require('./helpers/tracker');

const week = (w) => ({ weight: w, debtAmt: null, capitalAmt: null, checks: {}, logDays: Array(7).fill(false), calorieDays: Array(7).fill(false), custom: {} });
const goals = { weightStart: 75.5, weightEnd: 70, debtStart: 0, debtEnd: 2200, capitalStart: 0, capitalEnd: 2200 };

test('картка "Вага" показує старт циклу над ціллю', async () => {
  const dom = mountTracker({ now: new Date(2026, 7, 19, 12), seed: { goals, weeks: { 1: week(75.4), 2: week(75.8) } } });
  await flush();
  const card = [...dom.window.document.querySelectorAll('#stat-cards .stat-card')].find((c) => c.textContent.includes('Вага'));
  assert.equal(card.querySelector('.stat-start').textContent, 'старт 75.5 кг');
  assert.match(card.textContent, /ціль 70 кг/);
  const others = [...dom.window.document.querySelectorAll('#stat-cards .stat-card')].filter((c) => !c.textContent.includes('Вага'));
  others.forEach((c) => assert.equal(c.querySelector('.stat-start'), null, 'у боргу й капіталі рядка старту немає'));
});

test('під графіком ваги: старт, зараз з різницею і ціль точними числами', async () => {
  const dom = mountTracker({ now: new Date(2026, 7, 19, 12), seed: { goals, weeks: { 1: week(75.4), 2: week(76) } } });
  await flush();
  assert.equal(dom.window.document.querySelector('#chart-weight .weight-path').textContent, 'Старт 75.5 кг, зараз 76 кг (+0.5), ціль 70 кг');
  assert.equal(dom.window.document.querySelector('#chart-weight circle title').textContent, 'Старт 75.5 кг');
});

test('без замірів рядок під графіком показує старт і ціль', async () => {
  const dom = mountTracker({ now: new Date(2026, 7, 19, 12), seed: { goals } });
  await flush();
  assert.equal(dom.window.document.querySelector('#chart-weight .weight-path').textContent, 'Старт 75.5 кг, ціль 70 кг');
});
