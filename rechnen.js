export const tagPlus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Zeitraum [von, bis), „bis“ gehört nicht mehr dazu. zurueck = 0 ist der laufende.
export function bereich(art, zurueck, heute) {
  const j = heute.getFullYear(), m = heute.getMonth();
  if (art === 'jahr') return [new Date(j - zurueck, 0, 1), new Date(j - zurueck + 1, 0, 1)];
  if (art === 'monat') return [new Date(j, m - zurueck, 1), new Date(j, m - zurueck + 1, 1)];
  const montag = tagPlus(heute, -((heute.getDay() + 6) % 7) - 7 * zurueck);
  return [montag, tagPlus(montag, 7)];
}

// Der Donnerstag entscheidet, zu welchem Jahr eine Kalenderwoche gehört.
export function kw(montag) {
  const do_ = tagPlus(montag, 3);
  return Math.ceil(((do_ - new Date(do_.getFullYear(), 0, 1)) / 864e5 + 1) / 7);
}

export const auswahl = (einheiten, sport, von, bis) =>
  einheiten.filter(e => (sport === 'alle' || e.sport === sport) && e.datum >= von && e.datum < bis);

const summe = (liste, f) => liste.reduce((s, e) => s + f(e), 0);

// Kilometer und Zeit sind ohne Einheiten 0, Mittelwerte dagegen null.
export function wert(einheiten, mass) {
  if (mass === 'km') return summe(einheiten, e => e.km ?? 0);
  if (mass === 'zeit') return summe(einheiten, e => e.min ?? 0);
  // RPE 0 zählt mit. Tempo gibt es nur mit Kilometern und Zeit.
  const mit = einheiten.filter(e => mass === 'rpe' ? e.rpe != null : mass === 'tempo' ? e.km && e.min : e[mass]);
  if (!mit.length) return null;
  if (mass === 'rpe') return summe(mit, e => e.rpe) / mit.length;
  const min = summe(mit, e => e.min);
  if (mass === 'puls') return summe(mit, e => e.puls * e.min) / min;
  return min / summe(mit, e => e.km) / (mit[0].sport === 'schwimmen' ? 10 : 1);
}

export const NAMEN = {
  laufen: 'Laufen', schwimmen: 'Schwimmen', rad_indoor: 'Rad drinnen', rad_outdoor: 'Rad draußen',
  kraft: 'Kraft', mobility: 'Mobility', ruhe: 'Ruhe',
};
export const SPORTARTEN = Object.keys(NAMEN).filter(s => s !== 'ruhe');
const klasse = e => e.sportart.replace(/^rad_.*/, 'rad');
export const ohneKm = sportart => sportart === 'kraft' || sportart === 'mobility';
// Was gemacht wurde, steht fest. Nur drinnen/draußen und Kraft/Mobility sind aus dem Text geraten.
const verwandt = sportart => SPORTARTEN.filter(s =>
  s === sportart || (ohneKm(s) && ohneKm(sportart)) || klasse({ sportart: s }) === klasse({ sportart }));

// Andere Garmin-Typen (z. B. Wandern) sind keine Sportart der App. „other“ gilt als Kraft.
const GARMIN = [
  [/running/, 'laufen'], [/swimming/, 'schwimmen'], [/indoor_cycling|virtual_ride/, 'rad_indoor'], [/cycling|biking/, 'rad_outdoor'],
  [/strength|^other$/, 'kraft'], [/yoga|pilates|mobility|stretch/, 'mobility'],
];

// Ergänzt das Ist um die Aktivitäten aus garmin.json. Sie ersetzen am selben Tag, was im Sheet zur gleichen Sportart steht.
export const mitGarmin = (tage, garmin) => tage.map(tag => {
  const neu = (garmin?.aktivitaeten ?? []).filter(a => a.startTimeLocal.startsWith(tag.datum))
    .sort((a, b) => a.startTimeLocal < b.startTimeLocal ? -1 : 1)
    .map(a => ({
      id: a.activityId, start: a.startTimeLocal.slice(11, 16), sportart: GARMIN.find(([typ]) => typ.test(a.typeKey))?.[1],
      dauer_s: Math.round(a.duration), km: a.distance ? a.distance / 1000 : null, puls: a.averageHR,
    })).filter(a => a.sportart);
  return { ...tag, ist: [...tag.ist.filter(i => !neu.some(n => verwandt(n.sportart).includes(i.sportart))), ...neu] };
});

// Gleicht einen Tag aus plan.json ab. heute als 'JJJJ-MM-TT'. „sonstiges“ ist keine Sportart der App.
// eintraege: { 'JJJJ-MM-TT/…': { rpe, feedback, min, km, sportart, text, wettkampf, garmin } }, nur was vom Sheet abweicht. '/+…' sind eigene Einheiten.
// garmin ist die von Hand zugeordnete Aktivität, 0 = keine.
export function einheitenAm(tag, heute, eintraege = {}) {
  const offen = tag.ist.filter(i => NAMEN[i.sportart]);
  const grund = nr => {
    const id = `${tag.datum}/${nr}`;
    return { id, rpe: tag.rpe, feedback: tag.feedback, ...eintraege[id] };
  };
  // Von Hand zugeordnete Aktivitäten sind für die anderen Einheiten vergeben.
  const fest = tag.einheiten.map((_, nr) => offen.find(ist => ist.id && ist.id === grund(nr).garmin));
  // Geänderter Text aus der App, dazu das Original.
  const training = (e, original) => ({ text: e.text ?? original, original: e.text && e.text !== original ? original : undefined });
  const ausSheet = (nr, ist, status, text, ursprung = []) => {
    const e = grund(nr);
    const moeglich = ist.id && (status === 'Zusätzlich' || fest.includes(ist)) ? SPORTARTEN : verwandt(ist.sportart);
    const sportart = moeglich.includes(e.sportart) ? e.sportart : ist.sportart, vonHand = ohneKm(sportart);
    return {
      ...e, ...training(e, text), sportart, sport: klasse({ sportart }), titel: NAMEN[sportart], status, puls: ist.puls,
      km: vonHand ? null : e.km ?? ist.km,
      wahl: [...new Set([...moeglich, ...ursprung])],
      min: !vonHand ? e.min ?? ist.dauer_s / 60 : 'min' in e ? e.min : Math.round(ist.dauer_s / 60),
      gemessen: !vonHand && e.min == null && e.km == null,
    };
  };
  const geplant = tag.einheiten.flatMap((e, nr) => {
    if (e.sportart === 'ruhe') return [];
    const g = grund(nr), alle = e.varianten ?? [e];
    const gewaehlt = alle.find(v => v.sportart === g.sportart);
    // Die gewählte Variante zuerst. Eine korrigierte Sportart ersetzt die erkannten.
    const varianten = !g.sportart ? alle : [
      gewaehlt ?? { sportart: g.sportart, text: (alle.find(v => klasse(v) === klasse(g)) ?? e).text },
      ...alle.filter(v => v !== gewaehlt && (gewaehlt || verwandt(g.sportart).includes(v.sportart))),
    ];
    const zugeordnet = offen.indexOf(fest[nr]);
    if (zugeordnet >= 0) {
      const [ist] = offen.splice(zugeordnet, 1);
      return ausSheet(nr, ist, 'Erledigt', (alle.find(v => klasse(v) === klasse(ist)) ?? e).text);
    }
    if (!e.gestrichen && g.garmin !== 0) for (const v of varianten) {
      const i = offen.findIndex(ist => klasse(ist) === klasse(v) && !fest.includes(ist));
      if (i >= 0) return ausSheet(nr, offen.splice(i, 1)[0], 'Erledigt', v.text,
        g.sportart && !gewaehlt ? alle.map(a => a.sportart).filter(s => s !== 'ruhe') : []);
    }
    const sportarten = varianten.map(v => v.sportart).filter(s => s !== 'ruhe'), sportart = sportarten[0];
    const basis = { ...g, sportart, sport: klasse({ sportart }), sportarten };
    if (g.min) return {
      ...basis, ...training(g, varianten.find(v => v.sportart === sportart).text), titel: NAMEN[sportart], status: 'Erledigt',
    };
    const vorbei = e.gestrichen || tag.datum < heute;
    if (vorbei && e.optional) return [];
    return {
      ...basis, ...training(g, e.text), status: vorbei ? 'Ausgefallen' : 'Geplant',
      titel: [...new Set((g.sportart ? [basis] : varianten).map(v => NAMEN[v.sportart]))].join(' oder ') + (e.optional ? ' (optional)' : ''),
    };
  });
  const eigene = Object.entries(eintraege).filter(([id]) => id.startsWith(`${tag.datum}/+`)).map(([id, e]) => {
    // Steht sie inzwischen auch im Sheet oder bei Garmin, zählt sie nur einmal.
    const i = offen.findIndex(ist => verwandt(ist.sportart).includes(e.sportart));
    if (i >= 0) return ausSheet(id.split('/')[1], offen.splice(i, 1)[0], 'Zusätzlich');
    return { ...e, id, sport: klasse(e), titel: NAMEN[e.sportart], status: 'Zusätzlich', sportarten: SPORTARTEN, eigene: true };
  });
  const zusaetzlich = offen.map(ist =>
    ausSheet(`${ist.sportart}-${tag.ist.filter(i => i.sportart === ist.sportart).indexOf(ist)}`, ist, 'Zusätzlich'));
  return [...geplant, ...zusaetzlich, ...eigene];
}

// Alles Gemachte für die Statistik, der neueste Tag zuerst.
export const gemachte = (tage, heute, eintraege) => tage.toReversed().flatMap(tag =>
  einheitenAm(tag, heute, eintraege).filter(e => e.status === 'Erledigt' || e.status === 'Zusätzlich')
    .map(e => ({ ...e, datum: new Date(`${tag.datum}T00:00`) })));

// Trägt eine Einheit ein und gibt die neuen Einträge zurück. Ohne id ist sie neu:
// Sie erfüllt dann eine offene geplante der gleichen Sportart oder kommt zusätzlich dazu.
export function eintragen(eintraege, tag, id, werte) {
  const neu = !id;
  if (neu) id = einheitenAm(tag, tag.datum, eintraege).find(e =>
    !e.eigene && e.sportarten && !e.min && e.sportarten.some(s => klasse({ sportart: s }) === klasse(werte)))?.id
    ?? `${tag.datum}/+${Date.now()}`;
  // Verglichen wird mit dem Stand ohne Einträge, aber mit den Zuordnungen von Hand.
  const zuordnungen = Object.fromEntries(Object.entries(eintraege)
    .filter(([i, e]) => i.startsWith(`${tag.datum}/`) && e.garmin != null).map(([i, e]) => [i, { garmin: e.garmin }]));
  const sheet = { ...einheitenAm(tag, tag.datum, zuordnungen).find(e => e.id === id), garmin: null };
  const eintrag = { ...eintraege[id] };
  for (const [feld, v] of Object.entries(werte)) {
    if (neu && v === null) continue;
    // Ein geleerter Text stellt das Original wieder her.
    if (v === (sheet[feld] ?? null) || (feld === 'text' && !v)) delete eintrag[feld];
    else eintrag[feld] = v;
  }
  const { [id]: _, ...rest } = eintraege;
  return Object.keys(eintrag).length ? { ...rest, [id]: eintrag } : rest;
}

// Der nächste markierte Wettkampf, der noch bevorsteht, mit den Tagen bis dahin.
export function naechsterWettkampf(tage, heute, eintraege) {
  for (const tag of tage) {
    const e = einheitenAm(tag, heute, eintraege).find(e => e.wettkampf && e.status === 'Geplant');
    // Datumsangaben ohne Uhrzeit gelten als UTC, die Zeitumstellung stört also nicht.
    if (e) return { ...e, datum: tag.datum, tage: (new Date(tag.datum) - new Date(heute)) / 864e5 };
  }
}

// [Sportart, Minuten], die längste Zeit zuerst. Rad ist zusammengefasst.
export const zeitJeSport = einheiten => [...new Set(einheiten.map(e => e.sport))]
  .map(s => [s, wert(einheiten.filter(e => e.sport === s), 'zeit')])
  .filter(([, min]) => min).sort((a, b) => b[1] - a[1]);

// Text für einen Tag, an dem einheitenAm() nichts liefert.
export const ohneTraining = tag =>
  tag?.einheiten.some(e => e.sportart !== 'ruhe') ? 'Optional, nicht gemacht' : tag?.programm ?? 'Nichts geplant';

const uhr = n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

export function text(mass, v, sport) {
  if (v === null) return ['–', ''];
  if (mass === 'km') return [v.toLocaleString('de', { maximumFractionDigits: v < 100 ? 1 : 0 }), 'km'];
  if (mass === 'zeit') return [uhr(Math.round(v)), 'h'];
  if (mass === 'tempo') return [uhr(Math.round(v * 60)), sport === 'schwimmen' ? '/100 m' : '/km'];
  if (mass === 'puls') return [String(Math.round(v)), 'Schläge/min'];
  return [v.toLocaleString('de', { maximumFractionDigits: 1 }), ''];
}
