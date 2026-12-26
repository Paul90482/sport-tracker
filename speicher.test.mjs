// Aufruf: node app/speicher.test.mjs. Nur erfundene Werte.
import assert from 'node:assert/strict';
import { abgleichen, aktualisiereGarmin, lies, mische, setzePlan, ungesichert } from './speicher.js';

assert.deepEqual(mische({ a: 1, b: 1, c: 1 }, { a: 2, c: 1, d: 1 }, { a: 1, b: 1, c: 3, e: 1 }), { a: 2, c: 3, d: 1, e: 1 });

// Nachgestelltes Gerät und GitHub
const geraet = new Map();
globalThis.localStorage = { getItem: k => geraet.get(k) ?? null, setItem: (k, v) => geraet.set(k, v) };
const setze = e => localStorage.setItem('eintraege', JSON.stringify(e));
const packe = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/(.{60})/g, '$1\n');
const repo = {};
let sha = 0, schreibt = 0, vorPut = () => {}, beimAbruf = () => {}, status;
const lege = (name, o) => repo[name] = { content: packe(o), sha: String(++sha) };
const imRepo = () => JSON.parse(Buffer.from(repo['eintraege.json'].content, 'base64'));
globalThis.fetch = async (url, { method, body }) => {
  const name = url.split('/').at(-1);
  if (status) return new Response('{}', { status });
  if (method === 'GET') return repo[name] ? Response.json(repo[name]) : new Response('{}', { status: 404 });
  if (method === 'POST') {
    assert.deepEqual([name, JSON.parse(body)], ['dispatches', { event_type: 'garmin' }]);
    beimAbruf();
    return new Response(null, { status: 204 });
  }
  vorPut();
  const neu = JSON.parse(body);
  if (neu.sha !== repo[name]?.sha) return new Response('{}', { status: 409 });
  schreibt++;
  repo[name] = { content: neu.content, sha: String(++sha) };
  return Response.json({});
};

// Erster Abgleich legt die Datei an, Umlaute und Emojis bleiben heil
lege('plan.json', { tage: ['Läufe'] });
setze({ a: { feedback: 'Müde 😅' } });
assert.equal(ungesichert(), true);
await abgleichen();
assert.deepEqual(imRepo(), { a: { feedback: 'Müde 😅' } });
assert.deepEqual(lies('plan'), { tage: ['Läufe'] });
assert.equal(ungesichert(), false);
// Ohne Änderung wird nichts geschrieben
await abgleichen();
assert.equal(schreibt, 1);

// Offline eingetragen, inzwischen kam etwas vom anderen Gerät dazu
lege('eintraege.json', { ...imRepo(), b: { rpe: 3 } });
setze({ ...lies('eintraege'), c: { rpe: 5 } });
await abgleichen();
assert.deepEqual(Object.keys(imRepo()), ['a', 'b', 'c']);
assert.deepEqual(lies('eintraege'), imRepo());

// Löschen hier und dort
setze({ a: imRepo().a, b: imRepo().b });
assert.equal(ungesichert(), true);
await abgleichen();
assert.deepEqual(Object.keys(imRepo()), ['a', 'b']);
lege('eintraege.json', { b: { rpe: 3 } });
await abgleichen();
assert.deepEqual(lies('eintraege'), { b: { rpe: 3 } });

// Ein anderes Gerät schreibt dazwischen, und hier kommt während des Abgleichs ein Eintrag dazu
setze({ ...lies('eintraege'), d: { rpe: 1 } });
vorPut = () => {
  vorPut = () => {};
  lege('eintraege.json', { ...imRepo(), e: { rpe: 2 } });
  setze({ ...lies('eintraege'), f: { rpe: 4 } });
};
await abgleichen();
assert.deepEqual(Object.keys(imRepo()).sort(), ['b', 'd', 'e', 'f']);
setze({ ...lies('eintraege'), g: { rpe: 1 } });
vorPut = () => { vorPut = () => {}; setze({ ...lies('eintraege'), h: { rpe: 4 } }); };
await abgleichen();
assert.ok('h' in lies('eintraege') && !('h' in imRepo()) && ungesichert());
await abgleichen();
assert.ok('h' in imRepo());

// Weder ein abgelaufenes Token noch eine fehlende Datei löscht Einträge auf dem Gerät
const vorher = lies('eintraege');
for (status of [401, 404, 500]) {
  await assert.rejects(abgleichen(), { status });
  assert.deepEqual(lies('eintraege'), vorher);
}
status = 0;
delete repo['eintraege.json'];
await abgleichen();
assert.deepEqual(imRepo(), vorher);

// Ein offline hochgeladener Plan wartet und wird nicht vom alten überschrieben
setzePlan({ tage: ['neu'] });
status = 500;
await assert.rejects(abgleichen());
status = 0;
assert.deepEqual([lies('plan'), ungesichert()], [{ tage: ['neu'] }, true]);
await abgleichen();
assert.deepEqual(JSON.parse(Buffer.from(repo['plan.json'].content, 'base64')), { tage: ['neu'] });
assert.deepEqual([ungesichert(), lies('eintraege')], [false, vorher]);
// Danach kommt der Plan wieder aus dem Repository
lege('plan.json', { tage: ['anderes Gerät'] });
await abgleichen();
assert.deepEqual(lies('plan'), { tage: ['anderes Gerät'] });

// „Jetzt aktualisieren“ wartet auf neue Garmin-Daten, auch beim allerersten Mal
assert.equal(await aktualisiereGarmin(0), false);
for (const abgerufen of ['1', '2']) {
  beimAbruf = () => setTimeout(() => lege('garmin.json', { abgerufen }), 5);
  assert.equal(await aktualisiereGarmin(1), true);
  assert.deepEqual(lies('garmin'), { abgerufen });
}
// Der normale Abgleich holt sie auch, ein Fehler lässt sie stehen
lege('garmin.json', { abgerufen: '3' });
await abgleichen();
status = 403;
await assert.rejects(aktualisiereGarmin(0), { status });
assert.deepEqual(lies('garmin'), { abgerufen: '3' });
console.log('ok');
