// Start: node app/rechnen.test.mjs
import assert from 'node:assert/strict';
import { auswahl, bereich, einheitenAm, eintragen, gemachte, kw, mitGarmin, naechsterWettkampf, ohneTraining, text, wert, zeitJeSport } from './rechnen.js';

const tag = (j, m, t) => new Date(j, m - 1, t);
const heute = tag(2026, 12, 26);
assert.deepEqual(bereich('woche', 0, heute), [tag(2026, 12, 21), tag(2026, 12, 28)]);
assert.deepEqual(bereich('woche', 0, tag(2026, 12, 27))[0], tag(2026, 12, 21)); // Sonntag
assert.deepEqual(bereich('woche', 9, heute), [tag(2026, 10, 19), tag(2026, 10, 26)]); // Zeitumstellung
assert.deepEqual(bereich('monat', 12, tag(2026, 12, 31)), [tag(2025, 12, 1), tag(2026, 1, 1)]);
assert.deepEqual(bereich('monat', 1, tag(2026, 3, 31)), [tag(2026, 2, 1), tag(2026, 3, 1)]);
assert.deepEqual(bereich('jahr', 1, heute), [tag(2025, 1, 1), tag(2026, 1, 1)]);
assert.deepEqual([[2026, 12, 21], [2026, 12, 28], [2027, 1, 4], [2024, 12, 30], [2026, 6, 29]].map(d => kw(tag(...d))), [52, 53, 1, 1, 27]);

const laeufe = [
  { sport: 'laufen', datum: tag(2026, 12, 22), km: 8, min: 48, puls: 150, rpe: 5 },
  { sport: 'laufen', datum: tag(2026, 12, 28), km: 2, min: 8, rpe: 4 },
];
assert.equal(auswahl(laeufe, 'laufen', ...bereich('woche', 0, heute)).length, 1);
assert.equal(auswahl(laeufe, 'rad', ...bereich('jahr', 0, heute)).length, 0);
assert.deepEqual(['km', 'zeit', 'tempo', 'puls', 'rpe'].map(m => wert(laeufe, m)), [10, 56, 5.6, 150, 4.5]);
assert.deepEqual(['km', 'tempo'].map(m => wert([], m)), [0, null]);
assert.equal(wert([{ sport: 'schwimmen', km: 2, min: 40 }], 'tempo'), 2);
assert.deepEqual(text('tempo', 5.9999, 'laufen'), ['6:00', '/km']);
assert.deepEqual(text('zeit', 119.7), ['2:00', 'h']);

const status = (einheiten, ist, datum = '2026-12-25') =>
  einheitenAm({ datum, einheiten, ist }, '2026-12-26').map(e => `${e.titel}: ${e.status}`);
const lauf = { sportart: 'laufen', text: 'Lauf' }, rolle = { sportart: 'rad_indoor', text: 'Rolle' };
const gelaufen = { sportart: 'laufen', dauer_s: 2550, km: 6.3 };
assert.deepEqual(status([lauf], [gelaufen]), ['Laufen: Erledigt']);
assert.deepEqual(status([lauf], []), ['Laufen: Ausgefallen']);
assert.deepEqual(status([lauf], [], '2026-12-26'), ['Laufen: Geplant']);
assert.deepEqual(status([{ ...lauf, gestrichen: true }], [], '2026-12-26'), ['Laufen: Ausgefallen']);
assert.deepEqual(status([{ ...lauf, optional: true }], []), []);
assert.deepEqual(status([{ ...lauf, optional: true }], [], '2026-12-27'), ['Laufen (optional): Geplant']);
assert.deepEqual(status([{ ...lauf, varianten: [lauf, rolle] }], [{ ...gelaufen, sportart: 'rad_outdoor' }]), ['Rad draußen: Erledigt']);
assert.deepEqual(status([{ ...lauf, varianten: [lauf, rolle] }], [], '2026-12-27'), ['Laufen oder Rad drinnen: Geplant']);
assert.deepEqual(status([lauf, rolle], [gelaufen]), ['Laufen: Erledigt', 'Rad drinnen: Ausgefallen']);
assert.deepEqual(status([{ sportart: 'ruhe' }], [{ sportart: 'kraft', dauer_s: 2400, km: null }, { sportart: 'sonstiges', dauer_s: 60 }]), ['Kraft: Zusätzlich']);
assert.equal(ohneTraining({ programm: 'Lauf', einheiten: [lauf] }), 'Optional, nicht gemacht');
assert.equal(ohneTraining({ programm: null, einheiten: [] }), 'Nichts geplant');

// Eintragen
const sheetTag = { datum: '2026-12-25', rpe: 3, feedback: 'gut', einheiten: [lauf], ist: [] };
const am = (t, e) => einheitenAm(t, '2026-12-26', e);
let e = eintragen({}, sheetTag, '2026-12-25/0', { rpe: 3, feedback: 'gut', min: null, km: null, sportart: 'laufen' });
assert.deepEqual(e, {}); // unverändert bleibt beim Sheet
e = eintragen({}, sheetTag, '2026-12-25/0', { rpe: null, feedback: 'gut', min: 40, km: 7 });
assert.deepEqual(e, { '2026-12-25/0': { rpe: null, min: 40, km: 7 } });
assert.deepEqual(am(sheetTag, e).map(x => [x.status, x.rpe, x.feedback, x.min, x.km]), [['Erledigt', null, 'gut', 40, 7]]);
assert.equal(am({ ...sheetTag, ist: [gelaufen] }, e)[0].km, 7); // die App geht vor
// Neu: erfüllt die offene optionale Einheit, sonst zusätzlich
const optional = { ...sheetTag, einheiten: [{ ...lauf, optional: true }] };
const neu = { rpe: null, feedback: null, min: 30, km: null };
e = eintragen({}, optional, undefined, { ...neu, sportart: 'laufen' });
assert.deepEqual(am(optional, e).map(x => [x.status, x.feedback]), [['Erledigt', 'gut']]);
e = eintragen(e, optional, undefined, { ...neu, sportart: 'kraft' });
assert.deepEqual(am(optional, e).map(x => `${x.titel}: ${x.status}`), ['Laufen: Erledigt', 'Kraft: Zusätzlich']);
const oder = { ...sheetTag, einheiten: [{ ...lauf, varianten: [lauf, rolle] }] };
e = eintragen({}, oder, '2026-12-25/0', { min: 60, sportart: 'rad_indoor' });
assert.deepEqual(am(oder, e).map(x => [x.titel, x.text]), [['Rad drinnen', 'Rolle']]);
// Kraft aus dem Sheet: Dauer aus der App hat Vorrang
const kraft = { ...sheetTag, einheiten: [], ist: [{ sportart: 'kraft', dauer_s: 2400, km: null }] };
e = eintragen({}, kraft, '2026-12-25/kraft-0', { min: 45, sportart: 'kraft', km: null });
assert.deepEqual(e, { '2026-12-25/kraft-0': { min: 45 } });
assert.equal(am(kraft, e)[0].min, 45);

// Ändern
const id = '2026-12-25/0';
e = eintragen({}, sheetTag, id, { text: 'Kurzer Lauf', wettkampf: true });
assert.deepEqual(am(sheetTag, e).map(x => [x.text, x.original, x.wettkampf, x.feedback]), [['Kurzer Lauf', 'Lauf', true, 'gut']]);
assert.deepEqual(eintragen(e, sheetTag, id, { text: '', wettkampf: null }), {});
// Korrigierte Sportart bestimmt den Abgleich und lässt sich zurücknehmen
const geradelt = { ...sheetTag, ist: [{ sportart: 'rad_outdoor', dauer_s: 3600, km: 30 }] };
assert.deepEqual(am(geradelt, {}).map(x => `${x.titel}: ${x.status}`), ['Laufen: Ausgefallen', 'Rad draußen: Zusätzlich']);
e = eintragen({}, geradelt, id, { sportart: 'rad_indoor' });
assert.deepEqual(am(geradelt, e).map(x => [x.titel, x.status, x.wahl]), [['Rad drinnen', 'Erledigt', ['rad_indoor', 'rad_outdoor', 'laufen']]]);
assert.deepEqual(eintragen(e, geradelt, id, { sportart: 'laufen' }), {});
// Kraft und Mobility aus dem Sheet sind tauschbar, Gemessenes nicht
e = eintragen({}, kraft, '2026-12-25/kraft-0', { sportart: 'mobility' });
assert.deepEqual(am(kraft, e).map(x => [x.titel, x.min]), [['Mobility', 40]]);
assert.deepEqual(am({ ...sheetTag, ist: [gelaufen] }, {})[0].wahl, ['laufen']);
// ODER: gewählte Variante, gemacht zählt trotzdem jede
e = eintragen({}, oder, id, { sportart: 'rad_indoor' });
assert.deepEqual(am(oder, e).map(x => [x.titel, x.sport, x.text]), [['Rad drinnen', 'rad', 'Lauf']]);
assert.deepEqual(am({ ...oder, ist: [gelaufen] }, e).map(x => `${x.titel}: ${x.status}`), ['Laufen: Erledigt']);
// Ruhe als Variante ist keine Sportart
const ruheOder = { ...sheetTag, einheiten: [{ ...rolle, optional: true, varianten: [{ sportart: 'ruhe', text: 'Ruhe' }, rolle] }] };
assert.deepEqual(am(ruheOder, { [id]: { min: 45 } }).map(x => [x.titel, x.text]), [['Rad drinnen', 'Rolle']]);

// Wettkampf: nur markierte, die noch bevorstehen
const rennen = datum => ({ ...sheetTag, datum });
const tage = ['2026-12-25', '2026-12-26', '2027-04-01'].map(rennen);
const markiert = Object.fromEntries(tage.map(t => [`${t.datum}/0`, { wettkampf: true }]));
const naechster = (t, e) => { const w = naechsterWettkampf(t, '2026-12-26', e); return w && [w.datum, w.tage]; };
assert.deepEqual(naechster(tage, markiert), ['2026-12-26', 0]);
assert.deepEqual(naechster([tage[0], { ...tage[1], ist: [gelaufen] }, tage[2]], markiert), ['2027-04-01', 96]); // heute schon gelaufen
assert.equal(naechster(tage, {}), undefined);

// Wochenzeit: Geplantes zählt nicht, Rad drinnen und draußen zusammen
assert.deepEqual(zeitJeSport([
  { sport: 'laufen', min: 42 }, { sport: 'rad', min: 60 }, { sport: 'rad', min: 30 }, { sport: 'schwimmen' }, { sport: 'kraft', min: null },
]), [['rad', 90], ['laufen', 42]]);
assert.deepEqual(zeitJeSport([]), []);

// Statistik: nur Gemachtes, neuestes zuerst, gemessene Zeit ungerundet
const gemacht = gemachte([{ ...sheetTag, datum: '2026-12-24', ist: [gelaufen] }, sheetTag, kraft, { ...sheetTag, datum: '2026-12-27' }], '2026-12-26', {});
assert.deepEqual(gemacht.map(x => [x.sport, x.datum, x.min]), [['kraft', tag(2026, 12, 25), 40], ['laufen', tag(2026, 12, 24), 42.5]]);
assert.equal(wert([{ rpe: 0 }, { rpe: 4 }, { rpe: null }], 'rpe'), 2);
assert.equal(wert([{ sport: 'laufen', km: 5, min: 30 }, { sport: 'laufen', km: 5, min: null }], 'tempo'), 6);
// Eine eigene Einheit, die später auch im Sheet steht, zählt einmal und behält ihre Einträge
const eigen = { '2026-12-25/+1': { sportart: 'laufen', min: 40, rpe: 7 } };
const frei = { ...sheetTag, einheiten: [], ist: [gelaufen] };
assert.deepEqual(am(frei, eigen).map(x => [x.id, x.status, x.min, x.rpe, x.feedback]), [['2026-12-25/+1', 'Zusätzlich', 40, 7, 'gut']]);
assert.equal(am({ ...frei, ist: [{ ...gelaufen, sportart: 'schwimmen' }] }, eigen).length, 2);

// Garmin
const aktiv = (activityId, zeit, typeKey, distance, duration, averageHR) => ({ activityId, startTimeLocal: `2026-12-25 ${zeit}:00`, typeKey, distance, duration, averageHR });
const uhrTag = (t, ...aktivitaeten) => mitGarmin([t], { aktivitaeten })[0];
const kurz = (t, e) => am(t, e).map(x => `${x.titel}: ${x.status}`);
assert.deepEqual(mitGarmin([sheetTag], null), [sheetTag]); // noch nichts abgerufen
// Ersetzt das Sheet, zählt einmal. Anderes aus dem Sheet bleibt, Wandern zählt nicht.
const beides = uhrTag({ ...sheetTag, ist: [gelaufen, { sportart: 'schwimmen', dauer_s: 60, km: 1 }] },
  aktiv(2, '18:00', 'running', 5000, 1500, 150), aktiv(3, '12:00', 'hiking', 5000, 1500, 90));
assert.deepEqual(am(beides, {}).map(x => [x.titel, x.status, x.km, x.min, x.puls]),
  [['Laufen', 'Erledigt', 5, 25, 150], ['Schwimmen', 'Zusätzlich', 1, 1, undefined]]);
assert.equal(uhrTag({ ...kraft }, aktiv(4, '20:00', 'other', 0, 1800, 100)).ist.length, 1);
// Zwei Läufe, einer geplant: die frühere Aktivität zählt, von Hand umkehrbar
const zwei = uhrTag(sheetTag, aktiv(6, '18:00', 'running', 9000, 2700, 160), aktiv(5, '08:00', 'running', 2000, 900, 120));
assert.deepEqual(am(zwei, {}).map(x => [x.status, x.km]), [['Erledigt', 2], ['Zusätzlich', 9]]);
e = eintragen({}, zwei, id, { garmin: 6 });
assert.deepEqual(am(zwei, e).map(x => [x.status, x.km]), [['Erledigt', 9], ['Zusätzlich', 2]]);
assert.deepEqual(eintragen(e, zwei, id, { garmin: 6, rpe: 3, sportart: 'laufen' }), { [id]: { garmin: 6 } });
assert.deepEqual(eintragen(e, zwei, id, { garmin: null }), {});
// Keine Zuordnung, andere Sportart, und eine zugeordnete Aktivität ist für andere vergeben
const eine = uhrTag({ ...sheetTag, einheiten: [lauf, rolle] }, aktiv(7, '08:00', 'running', 5000, 1500, 150));
assert.deepEqual(kurz(eine, { [id]: { garmin: 0 } }), ['Laufen: Ausgefallen', 'Rad drinnen: Ausgefallen', 'Laufen: Zusätzlich']);
e = eintragen({}, eine, '2026-12-25/1', { garmin: 7, min: null, km: null });
assert.deepEqual(kurz(eine, e), ['Laufen: Ausgefallen', 'Laufen: Erledigt']);
e = eintragen(e, eine, '2026-12-25/1', { garmin: 7, sportart: 'rad_indoor' });
assert.deepEqual(kurz(eine, e), ['Laufen: Ausgefallen', 'Rad drinnen: Erledigt']);
// Falsch erkannte Sportart einer zusätzlichen Aktivität
const sonst = uhrTag({ ...sheetTag, einheiten: [] }, aktiv(8, '08:00', 'other', 0, 1800, 100));
e = eintragen({}, sonst, '2026-12-25/kraft-0', { sportart: 'schwimmen', min: 30, km: null });
assert.deepEqual(e, { '2026-12-25/kraft-0': { sportart: 'schwimmen' } });
assert.deepEqual(kurz(sonst, e), ['Schwimmen: Zusätzlich']);
console.log('ok');
