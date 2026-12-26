import { auswahl, bereich, einheitenAm, eintragen, gemachte, kw, mitGarmin, naechsterWettkampf, NAMEN, ohneKm, ohneTraining, SPORTARTEN, tagPlus, text, wert, zeitJeSport } from './rechnen.js';
import { lesePlan, PlanFehler } from './plan.js';
import { abgleichen, aktualisiereGarmin, lies, setzePlan, ungesichert } from './speicher.js';

const $ = id => document.getElementById(id);

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const datumKurz = d => d.toLocaleDateString('de', { weekday: 'short', day: 'numeric', month: 'short' });

const maskiert = t => t.replace(/[&<>"]/g, z => `&#${z.charCodeAt(0)};`);
const symbol = e => `<span class="symbol ${e.status.toLowerCase()}"><svg aria-hidden="true"><use href="#i-${e.sport}"/></svg></span>`;
const menge = e => e.km ? text('km', e.km) : e.min ? [Math.round(e.min), 'min'] : null;

// Mit id lässt sich die Einheit öffnen.
const zeile = e => `
  <${e.id ? `button data-id="${e.id}"` : 'div'} class="zeile ${e.sport} ${e.status.toLowerCase()}">
    ${symbol(e)}
    <span class="titel">${maskiert(e.titel)}${e.text ? `<small class="plan">${maskiert(e.text)}</small>` : ''}${e.original ? `<small class="plan">Original: ${maskiert(e.original)}</small>` : ''}${e.wettkampf ? '<small class="rennen">Wettkampf</small>' : ''}${e.plan ? `<small>Geplant: ${e.plan}</small>` : ''}${e.datum ? `<small>${datumKurz(e.datum)}</small>` : ''}</span>
    <span class="wert">${e.wert ?? menge(e)?.join(' ') ?? ''}<small class="status">${e.status}</small></span>
  </${e.id ? 'button' : 'div'}>`;

let plan, heutigeSportarten = [];

const iso = d => d.toLocaleDateString('sv'); // Schweden schreibt JJJJ-MM-TT
const gespeichert = () => lies('eintraege', {});

function leser(heute, eintraege) {
  return d => {
    const tag = plan.tage.find(t => t.datum === iso(d));
    return { einheiten: tag ? einheitenAm(tag, heute, eintraege) : [], ruhe: `<p class="ruhe">${maskiert(ohneTraining(tag))}</p>` };
  };
}

function zeigeStart() {
  const eintraege = gespeichert();
  const jetzt = new Date(), heute = iso(jetzt);
  const montag = bereich('woche', 0, jetzt)[0];
  const lies = leser(heute, eintraege);

  const rennen = naechsterWettkampf(plan.tage, heute, eintraege);
  $('wettkampf').hidden = !rennen;
  if (rennen) {
    const datum = new Date(`${rennen.datum}T00:00`).toLocaleDateString('de', { weekday: 'short', day: 'numeric', month: 'long' });
    $('wettkampf').innerHTML = `<span>${maskiert(rennen.text)}<small>${datum}</small></span>
      <span>${rennen.tage ? `noch <b>${rennen.tage}</b> ${rennen.tage === 1 ? 'Tag' : 'Tage'}` : '<b>Heute</b>'}</span>`;
  }

  const { einheiten, ruhe } = lies(jetzt);
  $('heute').innerHTML = einheiten.map(e => `
    <section class="kachel heute ${e.sport}">
      <div class="kopf">${symbol(e)}<h2>${maskiert(e.titel)}</h2><span class="status">${e.status}</span></div>
      ${menge(e) ? `<p class="zahl">${menge(e)[0]}<small>${menge(e)[1]}</small></p>` : ''}
      ${e.wettkampf ? '<p class="rennen">Wettkampf</p>' : ''}
      ${e.text ? `<p class="plan">${maskiert(e.text)}</p>` : ''}
      ${e.original ? `<small class="plan">Original: ${maskiert(e.original)}</small>` : ''}
      <button class="rund breit" data-id="${e.id}">Eintragen oder ändern</button>
    </section>`).join('') || `<section class="kachel">${ruhe}</section>`;

  $('woche').innerHTML = WOCHENTAGE.map((name, i) => {
    const d = tagPlus(montag, i), { einheiten, ruhe } = lies(d);
    return `<li ${iso(d) === heute ? 'aria-current="date"' : ''}>
      <span class="datum">${name}<b>${d.getDate()}</b></span>
      <div>${einheiten.map(zeile).join('') || ruhe}</div>
    </li>`;
  }).join('');

  const zeiten = zeitJeSport(WOCHENTAGE.flatMap((_, i) => lies(tagPlus(montag, i)).einheiten));
  const gesamt = Math.round(zeiten.reduce((s, [, min]) => s + min, 0));
  $('wochenzeit').innerHTML = gesamt ? `
    <p class="zahl">${Math.floor(gesamt / 60)}<small>h</small> ${gesamt % 60}<small>min</small></p>
    <div class="anteile" aria-hidden="true">${zeiten.map(([s, min]) => `<i class="${s}" style="flex:${min}"></i>`).join('')}</div>
    <ul class="zeiten">${zeiten.map(([s, min]) => `<li class="${s}">${s === 'rad' ? 'Rad' : NAMEN[s]}<span>${mitEinheit('zeit', min)}</span></li>`).join('')}</ul>`
    : '<p class="ruhe">Noch keine Zeit</p>';

  heutigeSportarten = einheiten.map(e => e.sport);
  faerbeHintergrund();
}

// Der gewählte Tag bestimmt auch den Monat, null = heute.
let gewaehlt = null;

function zeigeKalender() {
  const jetzt = new Date(), heute = iso(jetzt), tag = gewaehlt ?? jetzt;
  const lies = leser(heute, gespeichert());
  const [von, bis] = bereich('monat', 0, tag);

  $('monatsname').textContent = von.toLocaleDateString('de', { month: 'long', year: 'numeric' });
  $('monat-zurueck').disabled = iso(von) <= plan.tage[0].datum;
  $('monat-vor').disabled = iso(bis) > plan.tage.at(-1).datum;
  $('monat-heute').disabled = iso(tag) === heute;

  const tage = [];
  for (let d = von; d < bis; d = tagPlus(d, 1)) tage.push(d);
  $('monat').innerHTML = WOCHENTAGE.map(t => `<span>${t}</span>`).join('') + tage.map((d, i) => {
    const { einheiten } = lies(d);
    return `<button data-tag="${i + 1}" ${i ? '' : `style="grid-column:${(d.getDay() + 6) % 7 + 1}"`} ${iso(d) === heute ? 'aria-current="date"' : ''}
      aria-pressed="${iso(d) === iso(tag)}"
      aria-label="${d.toLocaleDateString('de', { day: 'numeric', month: 'long' })}: ${einheiten.map(e => `${e.titel} ${e.status}`).join(', ') || 'kein Training'}">
      ${i + 1}<span>${einheiten.map(e => `<i class="punkt ${e.sport} ${e.status.toLowerCase()}"></i>`).join('')}</span></button>`;
  }).join('');

  const { einheiten, ruhe } = lies(tag);
  $('tag-titel').textContent = tag.toLocaleDateString('de', { weekday: 'long', day: 'numeric', month: 'long' });
  $('tag').innerHTML = einheiten.map(zeile).join('') || ruhe;
}

function blaettere(monate) {
  const jetzt = new Date(), [von] = bereich('monat', -monate, gewaehlt ?? jetzt);
  gewaehlt = iso(von) === iso(bereich('monat', 0, jetzt)[0]) ? null : von;
  zeigeKalender();
}
$('monat-zurueck').addEventListener('click', () => blaettere(-1));
$('monat-vor').addEventListener('click', () => blaettere(1));
$('monat-heute').addEventListener('click', () => {
  gewaehlt = null;
  zeigeKalender();
});
$('monat').addEventListener('click', ev => {
  const nr = ev.target.closest('[data-tag]')?.dataset.tag;
  if (!nr) return;
  gewaehlt = tagPlus(bereich('monat', 0, gewaehlt ?? new Date())[0], nr - 1);
  zeigeKalender();
  $('monat').querySelector('[aria-pressed=true]').focus({ preventScroll: true });
});

// Der gespeicherte Plan bleibt ohne Garmin, damit nichts davon hochgeladen wird.
function ladePlan() {
  plan = lies('plan');
  if (!plan) return;
  plan.tage = mitGarmin(plan.tage, lies('garmin'));
  zeigePlan();
}

function zeigePlan() {
  document.body.classList.remove('leer');
  einheitenGemacht = gemachte(plan.tage, iso(new Date()), gespeichert());
  zeigeStart();
  zeigeKalender();
  zeigeStatistik();
}

// Einheit eintragen, ohne Einheit eine neue.
const formular = $('formular');
let offene;

function passeFelderAn() {
  const { sportart, min, km } = formular.elements;
  km.parentElement.hidden = offene?.gemessen || ohneKm(sportart.value);
  min.required = !offene || !!offene.eigene || (!km.parentElement.hidden && km.value !== '');
}

function oeffne(e) {
  offene = e;
  const f = formular.elements, heute = iso(new Date());
  $('eintrag-titel').textContent = e?.titel ?? 'Weitere Einheit';
  f.text.value = e?.text ?? '';
  f.wettkampf.checked = !!e?.wettkampf;
  f.text.parentElement.hidden = f.wettkampf.parentElement.hidden = !e?.text;
  $('eintrag-original').textContent = e?.original ? `Original: ${e.original}` : '';
  const sportarten = e?.wahl ?? SPORTARTEN;
  f.sportart.innerHTML = sportarten.map(s => `<option value="${s}">${NAMEN[s]}</option>`).join('');
  f.sportart.value = e?.sportart ?? sportarten[0];
  f.sportart.parentElement.hidden = sportarten.length === 1;
  const aktivitaeten = /\/\d+$/.test(e?.id) ? plan.tage.find(t => t.datum === e.id.split('/')[0]).ist.filter(i => i.id) : [];
  f.garmin.parentElement.hidden = !aktivitaeten.length;
  f.garmin.innerHTML = '<option value="">Automatisch</option>' + aktivitaeten.map(a =>
    `<option value="${a.id}">${NAMEN[a.sportart]}, ${a.start} Uhr, ${a.km ? mitEinheit('km', a.km) : `${Math.round(a.dauer_s / 60)} min`}</option>`).join('')
    + '<option value="0">Keine</option>';
  f.garmin.value = aktivitaeten.some(a => a.id === e.garmin) || e?.garmin === 0 ? e.garmin : '';
  f.datum.parentElement.hidden = !!e;
  f.datum.disabled = !!e;
  f.datum.min = plan.tage[0].datum;
  f.datum.max = f.datum.value = heute;
  for (const feld of ['min', 'km', 'rpe', 'feedback']) f[feld].value = e?.[feld] ?? '';
  if (e?.gemessen) f.min.value = ''; // Bruchteile einer Minute würden das Absenden blockieren.
  f.min.parentElement.hidden = !!e?.gemessen;
  $('eintrag-hinweis').hidden = !e?.sportarten || e.eigene;
  $('loeschen').hidden = !e?.eigene;
  passeFelderAn();
  $('eintrag').showModal();
}

function speichere(eintraege) {
  try {
    localStorage.setItem('eintraege', JSON.stringify(eintraege));
  } catch (fehler) {
    console.error(fehler);
    alert('Der Eintrag konnte nicht gespeichert werden.');
    return;
  }
  $('eintrag').close();
  zeigePlan();
  gleicheAb();
}

formular.addEventListener('input', passeFelderAn);
formular.addEventListener('submit', ev => {
  ev.preventDefault();
  const f = formular.elements, zahl = feld => feld.value === '' ? null : Number(feld.value);
  const werte = { rpe: zahl(f.rpe), feedback: f.feedback.value.trim() ? f.feedback.value : null, sportart: f.sportart.value };
  if (offene?.text) werte.wettkampf = f.wettkampf.checked || null;
  if (offene?.text && f.text.value !== offene.text) werte.text = f.text.value.trim();
  if (!offene?.gemessen) Object.assign(werte, {
    min: zahl(f.min), km: ohneKm(f.sportart.value) ? null : zahl(f.km),
  });
  if (!f.garmin.parentElement.hidden) {
    werte.garmin = zahl(f.garmin);
    // Die Sportart im Formular gehört noch zur alten Zuordnung.
    if (werte.garmin !== (offene.garmin ?? null)) delete werte.sportart;
  }
  const datum = offene ? offene.id.split('/')[0] : f.datum.value;
  speichere(eintragen(gespeichert(), plan.tage.find(t => t.datum === datum), offene?.id, werte));
});
$('abbrechen').addEventListener('click', () => $('eintrag').close());
$('loeschen').addEventListener('click', () => {
  if (!confirm('Diese Einheit löschen?')) return;
  const { [offene.id]: _, ...rest } = gespeichert();
  speichere(rest);
});
for (const ansicht of ['start', 'tag']) $(ansicht).addEventListener('click', ev => {
  const id = ev.target.closest('[data-id]')?.dataset.id;
  if (!id) return;
  const tag = plan.tage.find(t => t.datum === id.split('/')[0]);
  oeffne(einheitenAm(tag, iso(new Date()), gespeichert()).find(e => e.id === id));
});
$('neu').addEventListener('click', () => oeffne());

$('hochladen').addEventListener('click', () => $('datei').click());
$('datei').addEventListener('change', async ev => {
  const [datei] = ev.target.files;
  if (!datei) return;
  $('hochladen').disabled = true;
  $('hochladen-text').textContent = 'Plan wird gelesen …';
  try {
    const neu = await lesePlan(await datei.arrayBuffer());
    // Tage, die in der Datei fehlen, bleiben erhalten.
    const tage = [...lies('plan').tage.filter(t => !neu.some(n => n.datum === t.datum)), ...neu].sort((a, b) => a.datum < b.datum ? -1 : 1);
    setzePlan({ tage });
    ladePlan();
    $('hochladen-text').textContent = 'Plan übernommen.';
    gleicheAb();
  } catch (fehler) {
    console.error(fehler);
    $('hochladen-text').textContent = fehler instanceof PlanFehler ? fehler.message : 'Die Datei konnte nicht gelesen werden. Der bisherige Plan bleibt.';
  }
  $('hochladen').disabled = false;
  ev.target.value = ''; // sonst löst dieselbe Datei beim nächsten Mal nichts aus
});

function zeigeGarmin() {
  const garmin = lies('garmin');
  if (!garmin || $('aktualisieren').disabled) return;
  const zeit = new Date(garmin.abgerufen).toLocaleString('de', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  $('garmin-text').textContent = `Garmin zuletzt abgerufen: ${zeit}`;
}
$('aktualisieren').addEventListener('click', async () => {
  $('aktualisieren').disabled = true;
  $('garmin-text').textContent = 'Garmin wird abgerufen, das dauert etwa eine Minute …';
  let meldung;
  try {
    if (!await aktualisiereGarmin()) meldung = 'Von Garmin kam nichts Neues an. Versuche es später noch einmal. Klappt es weiter nicht, ist vielleicht der Garmin-Schlüssel abgelaufen.';
  } catch (fehler) {
    console.error(fehler);
    meldung = 'Garmin konnte nicht abgerufen werden. Prüfe die Internetverbindung und das GitHub-Token.';
  }
  $('aktualisieren').disabled = false;
  if (meldung) $('garmin-text').textContent = meldung;
  else {
    zeigeGarmin();
    ladePlan();
  }
});

// Statistik. zeigePlan() füllt die Einheiten, die neueste steht vorn.
let einheitenGemacht = [];
const MASSE = { laufen: ['km', 'zeit', 'tempo', 'puls'], schwimmen: ['km', 'zeit', 'tempo'], rad: ['km', 'zeit'] };
const stand = { art: 'woche', sport: 'laufen', zurueck: 0, mass: 'km' };

const monatKurz = d => d.toLocaleDateString('de', { month: 'long' }).slice(0, 3);
const mitEinheit = (...a) => text(...a).join(' ').trim();

// punkte: [{ v, achse, name, attr }], v = null bleibt frei.
function linie(punkte, mass, sport) {
  const werte = punkte.map(p => p.v).filter(v => v !== null);
  if (!werte.length) return '<p class="ruhe">Keine Werte</p>';
  let unten = mass === 'km' || mass === 'zeit' ? 0 : Math.min(...werte), oben = Math.max(...werte);
  if (mass === 'tempo') [unten, oben] = [oben, unten]; // schneller = weiter oben
  const y = v => 92 - (v - unten) / ((oben - unten) || 1) * 84;
  const ecken = punkte.flatMap((p, i) => p.v === null ? [] : [[(i + .5) / punkte.length * 100, y(p.v)]]);
  return `<div class="linie">
    <div class="skala" aria-hidden="true"><span>${text(mass, oben, sport)[0]}</span><span>${oben === unten ? '' : text(mass, unten, sport)[0]}</span></div>
    <div class="flaeche">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="${ecken[0][0]},100 ${ecken.join(' ')} ${ecken.at(-1)[0]},100"/><polyline points="${ecken.join(' ')}"/></svg>
      ${punkte.map(p => `<button ${p.attr} aria-label="${p.name}: ${mitEinheit(mass, p.v, sport)}" ${p.v === null && !p.waehlbar ? 'disabled' : ''}>
        ${p.v === null ? '' : `<i style="top:calc((100% - 1.5rem) * ${y(p.v) / 100})"></i>`}<span>${p.achse}</span></button>`).join('')}
    </div></div>`;
}

const anzeige = t => `data-anzeige="${t}" aria-pressed="false"`;

function balken(tage, mass, sport) {
  const max = Math.max(...tage.map(t => t.v)) || 1, woche = tage.length === 7;
  return `<div class="tage">${tage.map(({ v, d }, i) => {
    const t = `${datumKurz(d)}: ${mitEinheit(mass, v, sport)}`;
    return `<button ${anzeige(t)} aria-label="${t}">
      <span>${woche && v ? text(mass, v, sport)[0] : '&nbsp;'}</span><i ${v ? '' : 'class="leer"'} style="height:calc((100% - 3.25rem) * ${v / max})"></i>
      <span class="achse">${woche ? WOCHENTAGE[i] : i % 7 ? '&nbsp;' : i + 1}</span></button>`;
  }).join('')}</div>`;
}

function zeigeStatistik(alleEinheiten = false) {
  const { art, sport, zurueck } = stand;
  const JETZT = tagPlus(new Date(), 0), ANFANG = new Date(`${plan.tage[0].datum}T00:00`);
  const masse = MASSE[sport] ?? ['zeit'];
  if (!masse.includes(stand.mass)) stand.mass = masse[0];
  const { mass } = stand, hauptmass = masse[0];
  const [von, bis] = bereich(art, zurueck, JETZT);
  const einheiten = auswahl(einheitenGemacht, sport, von, bis);

  $('statistik').className = sport;
  faerbeHintergrund();
  $('zurueck').disabled = von <= ANFANG;
  $('zurueck').dataset.wert = zurueck + 1;
  $('vor').disabled = $('jetzt').disabled = !zurueck;
  $('vor').dataset.wert = zurueck - 1;
  $('zeitraum').innerHTML = art === 'jahr' ? von.getFullYear()
    : art === 'monat' ? von.toLocaleDateString('de', { month: 'long', year: 'numeric' })
    : `${['Diese Woche', 'Letzte Woche'][zurueck] ?? `Vor ${zurueck} Wochen`}<small>KW ${kw(von)}, ${von.getDate()}. ${von.getMonth() === tagPlus(bis, -1).getMonth() ? '' : monatKurz(von) + ' '}bis ${tagPlus(bis, -1).getDate()}. ${monatKurz(tagPlus(bis, -1))}</small>`;

  const [zahl, einheit] = text(hauptmass, wert(einheiten, hauptmass), sport);
  $('haupt').innerHTML = `${zahl}<small>${einheit}</small>`;

  // Ein laufender Zeitraum wird nur mit den gleichen Tagen des vorigen verglichen.
  const [vorVon] = bereich(art, zurueck + 1, JETZT);
  const vorBis = zurueck ? von : new Date(Math.min(von, tagPlus(vorVon, Math.round((JETZT - von) / 864e5) + 1)));
  const diff = wert(einheiten, hauptmass) - wert(auswahl(einheitenGemacht, sport, vorVon, vorBis), hauptmass);
  const vorher = { woche: 'in der Vorwoche', monat: 'im Vormonat', jahr: 'im Vorjahr' }[art];
  const unterschied = mitEinheit(hauptmass, Math.abs(diff), sport);
  $('vergleich').textContent = vorVon < ANFANG ? '' : (unterschied === mitEinheit(hauptmass, 0, sport) ? 'Genauso viel wie ' : `${unterschied} ${diff > 0 ? 'mehr' : 'weniger'} als `)
    + vorher + (zurueck ? '' : ' bis zum gleichen Tag');

  const rad = drinnen => text('km', wert(einheiten.filter(e => (e.sportart === 'rad_indoor') === drinnen), 'km'))[0];
  $('werte').innerHTML = [
    hauptmass !== 'zeit' && ['Zeit', mitEinheit('zeit', wert(einheiten, 'zeit'))],
    ['Einheiten', einheiten.length],
    masse.includes('tempo') && ['Tempo', mitEinheit('tempo', wert(einheiten, 'tempo'), sport)],
    sport === 'rad' && ['Drinnen / draußen', `${rad(true)} / ${rad(false)} km`],
    ['RPE im Schnitt', mitEinheit('rpe', wert(einheiten, 'rpe'))],
  ].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

  const name = hauptmass === 'km' ? 'Kilometer' : 'Zeit';
  $('diagramm-titel').textContent = `${name} pro ${art === 'jahr' ? 'Monat' : 'Tag'}`;
  $('diagramm-wert').textContent = '';
  if (art === 'jahr') {
    $('diagramm').innerHTML = linie(Array.from({ length: 12 }, (_, m) => {
      const d = new Date(von.getFullYear(), m, 1);
      const ende = new Date(von.getFullYear(), m + 1, 1);
      const v = d > JETZT || ende <= ANFANG ? null : wert(auswahl(einheiten, sport, d, ende), hauptmass);
      const monat = d.toLocaleDateString('de', { month: 'long' });
      return { v, achse: monatKurz(d), name: monat, attr: anzeige(`${monat}: ${mitEinheit(hauptmass, v, sport)}`) };
    }), hauptmass, sport);
  } else {
    const tage = [];
    for (let d = von; d < bis; d = tagPlus(d, 1)) tage.push({ d, v: wert(auswahl(einheiten, sport, d, tagPlus(d, 1)), hauptmass) });
    $('diagramm').innerHTML = balken(tage, hauptmass, sport);
  }

  $('verlauf-kachel').hidden = art === 'jahr';
  if (art !== 'jahr') {
    // Immer ganze 12er-Blöcke, damit das Diagramm beim Antippen stehen bleibt.
    const ende = zurueck - zurueck % 12;
    $('verlauf-titel').innerHTML = `Verlauf<small>${art === 'woche' ? 'Kalenderwochen' : 'Monate'}, zum Wechseln tippen</small>`;
    $('verlauf-wert').textContent = mitEinheit(mass, wert(einheiten, mass), sport);
    $('masse').hidden = masse.length === 1;
    for (const b of $('masse').children) b.hidden = !masse.includes(b.dataset.wert);
    $('verlauf').innerHTML = linie(Array.from({ length: 12 }, (_, i) => ende + 11 - i)
      .map(z => [z, ...bereich(art, z, JETZT)]).filter(([, , b]) => b > ANFANG)
      .map(([z, v, b]) => ({
        v: wert(auswahl(einheitenGemacht, sport, v, b), mass),
        achse: art === 'woche' ? kw(v) : monatKurz(v),
        name: art === 'woche' ? `KW ${kw(v)}` : v.toLocaleDateString('de', { month: 'long', year: 'numeric' }),
        attr: `data-feld="zurueck" data-wert="${z}" aria-pressed="false"`,
        waehlbar: true,
      })), mass, sport);
  }

  const gezeigt = alleEinheiten ? einheiten : einheiten.slice(0, 10);
  $('liste').innerHTML = gezeigt.map(e => `<details><summary>${zeile({ ...e, id: null, text: null, original: null })}</summary><p>${[
    e.min && `${Math.round(e.min)} min`,
    MASSE[e.sport]?.includes('tempo') && `Tempo ${mitEinheit('tempo', wert([e], 'tempo'), e.sport)}`,
    e.puls && `Puls ${e.puls}`,
    e.rpe != null && `RPE ${mitEinheit('rpe', e.rpe)}`,
  ].filter(Boolean).join(', ')}</p>${e.text ? `<p class="plan">${maskiert(e.text)}</p>` : ''}</details>`).join('') || '<p class="ruhe">Keine Einheiten</p>';
  if (gezeigt.length < einheiten.length) $('liste').innerHTML += `<button class="rund breit" data-alle>Alle ${einheiten.length} anzeigen</button>`;

  for (const b of $('statistik').querySelectorAll('[data-feld][aria-pressed]')) b.setAttribute('aria-pressed', String(stand[b.dataset.feld]) === b.dataset.wert);
}

$('statistik').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b || !plan) return;
  const { feld, wert: neu, anzeige: t } = b.dataset;
  if (t) {
    for (const x of $('diagramm').querySelectorAll('button')) x.setAttribute('aria-pressed', x === b);
    $('diagramm-wert').textContent = t;
    return;
  }
  if (feld) stand[feld] = feld === 'zurueck' ? Number(neu) : neu;
  if (feld === 'art') stand.zurueck = 0;
  const imVerlauf = $('verlauf').contains(b);
  zeigeStatistik('alle' in b.dataset);
  if (imVerlauf) $('verlauf').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
});

// Statistik: gewählte Sportart. Sonst das heutige Training, bei zwei Einheiten die zweite unten.
function faerbeHintergrund() {
  const sportarten = $('statistik').hidden
    ? heutigeSportarten
    : [stand.sport].filter(s => s !== 'alle');
  const { style } = document.body;
  if (!sportarten.length) {
    style.removeProperty('--oben');
    style.removeProperty('--unten');
    return;
  }
  style.setProperty('--oben', `var(--${sportarten[0]})`);
  style.setProperty('--unten', `var(--${sportarten.at(-1)})`);
}

function zeigeAnsicht() {
  const id = ['kalender', 'statistik'].find(a => location.hash === '#' + a) ?? 'start';
  for (const m of document.querySelectorAll('main')) m.hidden = m.id !== id;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#' + id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  faerbeHintergrund();
  scrollTo(0, 0);
}
addEventListener('hashchange', zeigeAnsicht);
zeigeAnsicht();

// Start ohne Internet.
navigator.serviceWorker?.register('sw.js').catch(console.error);

// Abgleich mit dem Daten-Repository, immer nur einer zur Zeit.
let abgleich = Promise.resolve();
function gleicheAb() {
  abgleich = abgleich.then(async () => {
    const token = localStorage.getItem('token');
    const kopie = () => ['plan', 'eintraege', 'garmin'].map(name => localStorage.getItem(name)).join();
    const vorher = kopie();
    let fehler;
    if (token) await abgleichen().catch(f => { console.error(f); fehler = f; });

    const keinZugriff = [401, 403, 404].includes(fehler?.status);
    $('verbinden').hidden = token && !keinZugriff && !(fehler && (!plan || ungesichert()));
    $('token').hidden = token && !keinZugriff;
    $('verbinden-text').textContent = !token ? 'Gib einmalig das GitHub-Token für dein Daten-Repository ein.'
      : keinZugriff ? `Kein Zugriff auf die Daten (${fehler.message}). Ist das Token abgelaufen, oder fehlt ihm die Berechtigung?`
      : plan ? 'Noch nicht gesichert. Deine Änderungen liegen auf diesem Gerät und werden beim nächsten Öffnen mit Internet übertragen.'
      : 'Die Daten konnten nicht geladen werden. Prüfe die Internetverbindung.';

    zeigeGarmin();
    if (kopie() !== vorher) ladePlan();
  }).catch(console.error);
}
$('token').addEventListener('submit', ev => {
  ev.preventDefault();
  localStorage.setItem('token', ev.target.elements.wert.value);
  ev.target.reset();
  $('verbinden-text').textContent = 'Verbinde …';
  gleicheAb();
});

ladePlan();
gleicheAb();
// Auf dem iPhone bleibt die App über Mitternacht offen, „Heute“ muss dann weiterrücken.
addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (plan) zeigePlan();
  gleicheAb();
});
addEventListener('online', gleicheAb);
