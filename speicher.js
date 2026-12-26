// Plan, Einträge und Garmin-Daten liegen im privaten Daten-Repository, auf dem Gerät eine Kopie für offline.
const DATEN = 'https://api.github.com/repos/Paul90482/sport-tracker-daten/';

export const lies = (name, sonst = null) => JSON.parse(localStorage.getItem(name)) ?? sonst;
const schreib = (name, inhalt) => localStorage.setItem(name, JSON.stringify(inhalt));
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Überträgt auf dort, was sich von vorher zu jetzt geändert hat, auch Gelöschtes.
export function mische(vorher, jetzt, dort) {
  const neu = { ...dort };
  for (const id of Object.keys({ ...vorher, ...jetzt })) {
    if (gleich(vorher[id], jetzt[id])) continue;
    if (id in jetzt) neu[id] = jetzt[id];
    else delete neu[id];
  }
  return neu;
}

// Ein hochgeladener Plan wartet mit dieser Marke, bis er im Repository angekommen ist.
export function setzePlan(plan) {
  schreib('planOffen', true);
  schreib('plan', plan);
}

export function ungesichert() {
  if (lies('planOffen')) return true;
  const dort = lies('abgeglichen', {});
  return !gleich(mische(dort, lies('eintraege', {}), dort), dort);
}

// GitHub überträgt Dateien als Base64. atob und btoa können allein kein UTF-8.
const entpacke = ({ content }) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(content), z => z.charCodeAt(0))));
const verpacke = inhalt => btoa(Array.from(new TextEncoder().encode(JSON.stringify(inhalt)), b => String.fromCharCode(b)).join(''));

// Ohne body lesen, mit body schreiben. Eine fehlende Datei ist beim Lesen null.
async function github(datei, body, method = body ? 'PUT' : 'GET') {
  const antwort = await fetch(DATEN + (method === 'POST' ? datei : `contents/${datei}`), {
    method,
    body: body && JSON.stringify(body),
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, Accept: 'application/vnd.github+json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  if (antwort.status === 404 && !body) return null;
  if (!antwort.ok) throw Object.assign(new Error(`${datei}: ${antwort.status}`), { status: antwort.status });
  return antwort.status === 204 ? null : antwort.json();
}

async function ladeGarmin() {
  const datei = await github('garmin.json');
  if (datei) schreib('garmin', entpacke(datei));
  return lies('garmin')?.abgerufen;
}

// Startet den Abruf im Daten-Repository und wartet auf das Ergebnis. false = nach drei Minuten noch nichts da.
export async function aktualisiereGarmin(pause = 5000) {
  const vorher = await ladeGarmin();
  await github('dispatches', { event_type: 'garmin' }, 'POST');
  for (let i = 0; i < 36; i++) {
    await new Promise(fertig => setTimeout(fertig, pause));
    if (await ladeGarmin() !== vorher) return true;
  }
  return false;
}

export async function abgleichen(versuche = 3) {
  const datei = await github('eintraege.json');
  const hier = lies('eintraege', {}), dort = datei ? entpacke(datei) : {};
  // Fehlt die Datei, gilt nichts als abgeglichen. Sonst sähe es aus, als wäre alles gelöscht worden.
  const neu = mische(datei ? lies('abgeglichen', {}) : {}, hier, dort);
  if (!gleich(neu, dort)) try {
    await github('eintraege.json', { message: 'Einträge', content: verpacke(neu), sha: datei?.sha });
  } catch (fehler) {
    // 409: Ein anderes Gerät war schneller.
    if (fehler.status === 409 && versuche > 1) return abgleichen(versuche - 1);
    throw fehler;
  }
  // Was während des Abgleichs eingetragen wurde, bleibt und kommt beim nächsten Mal dran.
  schreib('eintraege', mische(hier, lies('eintraege', {}), neu));
  schreib('abgeglichen', neu);

  await ladeGarmin();

  const plan = await github('plan.json');
  if (lies('planOffen')) {
    const hochgeladen = lies('plan');
    await github('plan.json', { message: 'Plan', content: verpacke(hochgeladen), sha: plan?.sha });
    if (gleich(hochgeladen, lies('plan'))) schreib('planOffen', false);
    return;
  }
  if (!plan) throw Object.assign(new Error('plan.json fehlt'), { status: 404 });
  schreib('plan', entpacke(plan));
}
