// Liest den Trainingsplan aus dem Excel-Export des Sheets.
const ANFANG = '2026-10-05';

// Diese Fehler bekommt der Nutzer zu lesen.
export class PlanFehler extends Error {}

// Überschriften in den Zeilen 1 und 2, erkannt am Anfang des Textes.
const SPALTEN = {
  datum: 'Datum', programm: 'Programm', rpe: 'RPE', feedback: 'Feedback', original: 'Ursprünglicher Plan',
  schwimmzeit: 'Swim Zeit', schwimmkm: 'Swim km', radzeit: 'Rad Zeit', radkm: 'Rad km',
  laufzeit: 'Laufen Zeit', laufkm: 'Laufen km', sonstiges: 'Stabi/Dehnen/Sonstiges',
};

// „Rollen“ nur groß, klein ist es ein Verb und kein Radtraining.
const DRINNEN = /\b[Rr]olle\b|\bRollen\b|[Rr]ollentrainer|[Zz]wift|[Ii]ndoor|[Ee]rgometer/;
const STICHWORTE = {
  laufen: /\b(?!ver|abl)\w*lauf|läuf|run\b|\bjog|trab/i,
  schwimmen: /schwimm|\bswim|kraul/i,
  rad: /\b(?:[Rr]enn|[Ff]ahr)?[Rr]ad|[Bb]ike|\b[Rr]olle\b|\bRollen\b|[Rr]ollentrainer|[Zz]wift|[Ee]rgometer/,
  kraft: /krafttraining|\bstabi/i,
  mobility: /mobility|yoga/i,
};
const KEINE_ZEIT = /^\W*(leider )?keine zeit/i;
const RUHE = /\bruhetag\b|^\W*(heute )?ruhe\b|kein training|^\W*(krank|urlaub)\W*$/i;
const OPTIONAL = /^\W*(optional|evtl|eventuell)\b|\boptional\W*$|(falls|wenn) zeit/i;

const ODER = /[\s/,]*\b(?:oder|alternativ)\b:?\s*/gi;
const UND = /\s*\+\s*|,\s+|\s+und\s+|\n+/g;

// Das früheste Stichwort zählt, null = nichts erkannt.
function erkenne(text) {
  if (KEINE_ZEIT.test(text)) return 'ruhe';
  const [sport] = Object.entries(STICHWORTE).map(([s, muster]) => [s, text.search(muster)])
    .filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0] ?? [];
  if (sport === 'rad') return DRINNEN.test(text) ? 'rad_indoor' : 'rad_outdoor';
  return sport ?? (RUHE.test(text) ? 'ruhe' : null);
}
const ohneRuhe = text => erkenne(text)?.replace('ruhe', '') || null;

// Zerlegt den Text an den Trennern, aber nur dort, wo danach eine andere Sportart beginnt.
function zerlege(text, trenner, sportVon) {
  const teile = [{ von: 0 }];
  let start = 0;
  for (const m of [...text.matchAll(trenner), { index: text.length, 0: '' }]) {
    const sport = sportVon(text.slice(start, m.index));
    if (sport && teile.at(-1).sport && sport !== teile.at(-1).sport) teile.push({ von: start });
    teile.at(-1).sport ??= sport;
    teile.at(-1).bis = m.index;
    start = m.index + m[0].length;
  }
  return teile;
}

const putze = text => text.replace(/[^\S\n]+\n/g, '\n').trim();

// stuecke: [{ text, gestrichen }], eine Zelle kann teilweise durchgestrichen sein.
// shortcut: „A + B oder C“ gilt als „(A + B) oder C“ und A bestimmt die Sportart, erst ändern, wenn der Trainer so schreibt.
export function einheitenAus(stuecke) {
  const ganz = stuecke.map(s => s.text).join('');
  if (!ganz.trim()) return [];
  const gestrichen = stuecke.flatMap(s => Array(s.text.length).fill(s.gestrichen));
  const varianten = zerlege(ganz, ODER, erkenne).map(({ von, bis, sport }) => {
    const text = putze(ganz.slice(von, bis));
    return { text, sportart: erkenne(text) ?? sport };
  });
  const oder = varianten.length > 1;
  return (oder ? [{ von: 0, bis: ganz.length }] : zerlege(ganz, UND, ohneRuhe)).map(({ von, bis }) => {
    const text = putze(ganz.slice(von, bis));
    return {
      text,
      // Ohne Stichwort ist es ein Lauf.
      sportart: (oder ? varianten.find(v => v.sportart !== 'ruhe').sportart : erkenne(text)) ?? 'laufen',
      ...oder && { varianten },
      ...(OPTIONAL.test(text) || (oder && varianten.some(v => v.sportart === 'ruhe'))) && { optional: true },
      ...gestrichen.slice(von, bis).every((g, i) => g || !ganz[von + i].trim()) && { gestrichen: true },
    };
  });
}

// zeilen: [{ A: [{ text, gestrichen }], … }], ergibt null, wenn eine Überschrift fehlt.
export function tageAus(zeilen) {
  const text = zelle => (zelle ?? []).map(s => s.text).join('');
  const koepfe = zeilen.slice(0, 2).flatMap(z => Object.entries(z).map(([spalte, zelle]) => [spalte, text(zelle).trim()]));
  const spalten = Object.entries(SPALTEN).map(([feld, kopf]) => [feld, koepfe.find(([, k]) => k.startsWith(kopf))?.[0]]);
  if (spalten.some(([, spalte]) => !spalte)) return null;

  return zeilen.slice(2).flatMap(zeile => {
    const z = Object.fromEntries(spalten.map(([feld, spalte]) => [feld, zeile[spalte]]));
    // Excel zählt die Tage ab dem 30.12.1899.
    const nr = Number(text(z.datum) || NaN);
    if (!(nr > 0 && nr < 1e5)) return [];
    const datum = new Date(Date.UTC(1899, 11, 30 + Math.floor(nr))).toISOString().slice(0, 10);
    if (datum < ANFANG) return [];

    const zahl = (feld, max = Infinity) => {
      const t = text(z[feld]).trim();
      if (/^[-–]?$/.test(t)) return null;
      const uhrzeit = /^(\d+):(\d\d)(?::(\d\d))?$/.exec(t); // Zeit als Text statt als Excel-Zahl
      const n = uhrzeit ? (uhrzeit[1] * 3600 + uhrzeit[2] * 60 + Number(uhrzeit[3] ?? 0)) / 86400 : Number(t.replace(',', '.'));
      if (!(n >= 0 && n <= max)) throw new PlanFehler(`Am ${datum.split('-').reverse().join('.')} steht bei „${SPALTEN[feld]}“ ein ungültiger Wert: „${t}“. Bitte im Sheet korrigieren und neu exportieren.`);
      return n;
    };
    const wort = feld => putze(text(z[feld])) || null;
    const programm = wort('programm'), feedback = wort('feedback'), original = wort('original');
    const alles = [programm, original, feedback].join('\n');
    const ist = [
      ['schwimmen', 'schwimmzeit', 'schwimmkm'],
      [DRINNEN.test(alles) ? 'rad_indoor' : 'rad_outdoor', 'radzeit', 'radkm'],
      ['laufen', 'laufzeit', 'laufkm'],
      [STICHWORTE.kraft.test(alles) ? 'kraft' : /dehn|stretch|mobility|yoga/i.test(alles) ? 'mobility' : 'sonstiges', 'sonstiges'],
    ].map(([sportart, zeit, km]) => ({ sportart, dauer_s: Math.round(zahl(zeit) * 86400), km: km ? zahl(km) : null }))
      .filter(i => i.dauer_s || i.km);
    return [{ datum, programm, einheiten: einheitenAus(z.programm ?? []), rpe: zahl('rpe', 10), feedback, original, ist }];
  });
}

// Eine Excel-Datei ist ein ZIP-Archiv. Ergibt { Name: () => Text }.
function entzippe(puffer) {
  const v = new DataView(puffer), kurz = p => v.getUint16(p, true), lang = p => v.getUint32(p, true);
  let ende = puffer.byteLength - 22;
  while (ende >= 0 && lang(ende) !== 0x06054b50) ende--;
  if (ende < 0) throw new PlanFehler('Das ist keine Excel-Datei (.xlsx).');
  const dateien = {};
  for (let n = kurz(ende + 10), p = lang(ende + 16); n > 0; n--) {
    const name = new TextDecoder().decode(new Uint8Array(puffer, p + 46, kurz(p + 28)));
    const gepackt = kurz(p + 10) === 8, laenge = lang(p + 20), kopf = lang(p + 42);
    dateien[name] = () => {
      const strom = new Blob([new Uint8Array(puffer, kopf + 30 + kurz(kopf + 26) + kurz(kopf + 28), laenge)]).stream();
      return new Response(gepackt ? strom.pipeThrough(new DecompressionStream('deflate-raw')) : strom).text();
    };
    p += 46 + kurz(p + 28) + kurz(p + 30) + kurz(p + 32);
  }
  return dateien;
}

const alle = (knoten, name) => [...knoten.getElementsByTagNameNS('*', name)];

export async function lesePlan(puffer) {
  const dateien = entzippe(puffer);
  const xml = async name => new DOMParser().parseFromString(await dateien[name]?.() ?? '<leer/>', 'application/xml');

  // undefined = keine Angabe, dann gilt das Format der Zelle.
  const strich = knoten => {
    const s = knoten && alle(knoten, 'strike')[0];
    return s && !['0', 'false'].includes(s.getAttribute('val'));
  };
  const stile = await xml('xl/styles.xml');
  const schriften = alle(stile, 'font').map(strich);
  const formate = alle(stile, 'cellXfs').flatMap(x => alle(x, 'xf')).map(x => !!schriften[x.getAttribute('fontId')]);
  const stuecke = knoten => {
    const laeufe = alle(knoten, 'r');
    return (laeufe.length ? laeufe : [knoten]).map(l => ({ text: alle(l, 't').map(t => t.textContent).join(''), strich: strich(l) }));
  };
  const texte = alle(await xml('xl/sharedStrings.xml'), 'si').map(stuecke);

  // Das Blatt wird an den Überschriften erkannt, nicht am Namen.
  for (const name of Object.keys(dateien).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()) {
    const tage = tageAus(alle(await xml(name), 'row').map(zeile => Object.fromEntries(alle(zeile, 'c').map(c => {
      const art = c.getAttribute('t'), wert = alle(c, 'v')[0]?.textContent ?? '';
      const inhalt = art === 's' ? texte[wert] : art === 'inlineStr' ? stuecke(c) : [{ text: wert }];
      return [c.getAttribute('r').replace(/\d+/, ''),
        inhalt.map(s => ({ text: s.text, gestrichen: s.strich ?? !!formate[c.getAttribute('s')] }))];
    }))));
    if (tage?.length) return tage;
  }
  throw new PlanFehler('In der Datei wurde kein Trainingsplan gefunden. Fehlt eine Spalte, oder wurde eine Überschrift geändert?');
}
