// Aufruf: node app/plan.test.mjs. Nur erfundene Werte. Das Lesen der Excel-Datei selbst braucht einen Browser.
import assert from 'node:assert/strict';
import { einheitenAus, PlanFehler, tageAus } from './plan.js';

const kurz = (...stuecke) => einheitenAus(stuecke.map(s => typeof s === 'string' ? { text: s, gestrichen: false } : s)).map(e =>
  [e.varianten?.map(v => v.sportart).join('|') ?? e.sportart, e.optional && 'optional', e.gestrichen && 'gestrichen'].filter(Boolean).join(' '));
const weg = text => ({ text, gestrichen: true });
for (const [text, ...soll] of [
  ['  '],
  ['Easy run 30 min, danach Lauf ABC', 'laufen'],
  ['10 Min ein, 3x 2 Min zügig + 1 Min Pause', 'laufen'],
  ['Lauf 40 min, Beine rollen lassen, in Ruhe heim', 'laufen'],
  ['1h Rolle', 'rad_indoor'],
  ['Radausfahrt 2h', 'rad_outdoor'],
  ['Schwimmen 1km + lockerer Jog', 'schwimmen', 'laufen'],
  ['Schwimmen 3x (25m + Pause + 25m Rücken)', 'schwimmen'],
  ['Lauf 30 oder 40 min', 'laufen'],
  ['Lauf 30 min\nODER\n1h Rolle, 10 min aus', 'laufen|rad_indoor'],
  ['Ruhe oder Schwimmen', 'ruhe|schwimmen optional'],
  ['Etwas oder Ruhe oder Lauf', 'ruhe|laufen optional'],
  ['optional: Lauf / Alternativ schwimmen', 'laufen|schwimmen optional'],
  ['Lauf, wenn Zeit ist', 'laufen optional'],
  ['Keine Zeit für den Lauf', 'ruhe'],
  ['Lauf Ruhewoche', 'laufen'],
]) assert.deepEqual(kurz(text), soll, text);
assert.deepEqual(kurz(weg('Lauf 30 min')), ['laufen gestrichen']);
assert.deepEqual(kurz(weg('Schwimmen, '), 'Lauf 30 min'), ['schwimmen gestrichen', 'laufen']);
assert.deepEqual(kurz('Lauf ', weg('30'), ' 40 min'), ['laufen']);

const zeile = o => Object.fromEntries(Object.entries(o).map(([k, text]) => [k, [{ text, gestrichen: false }]]));
const koepfe = [
  zeile({ E: 'RPE (0-10)', F: 'Feedback', G: 'Swim Zeit', H: 'Swim km', I: 'Rad Zeit', J: 'Rad km', K: 'Laufen Zeit', L: 'Laufen km', M: 'Stabi/Dehnen/Sonstiges' }),
  zeile({ A: 'Datum', C: 'Programm', N: 'Ursprünglicher Plan' }),
];
const lies = (...z) => tageAus([...koepfe, ...z.map(zeile)]);
assert.deepEqual(lies({ A: '46299', C: 'Lauf' }, { C: 'ohne Datum' }, { A: '46300.0', C: 'Lauf  \nlocker ', E: '6.5', K: '0.0208333333333', L: '5.1', M: '0:20:00', N: 'Stabi' }), [{
  datum: '2026-10-05', programm: 'Lauf\nlocker', einheiten: [{ text: 'Lauf\nlocker', sportart: 'laufen' }], rpe: 6.5, feedback: null, original: 'Stabi',
  ist: [{ sportart: 'laufen', dauer_s: 1800, km: 5.1 }, { sportart: 'kraft', dauer_s: 1200, km: null }],
}]);
for (const falsch of [{ E: '11' }, { K: '#REF!' }, { L: 'fünf' }]) assert.throws(() => lies({ A: '46300', ...falsch }), PlanFehler);
assert.equal(tageAus([koepfe[0], zeile({ A: 'Datum' })]), null);
console.log('ok');
