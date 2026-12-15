#!/usr/bin/env node
/**
 * Automatise le formulaire « Demande de passage » de Le Havre Plaisance
 * https://www.lehavreplaisance.com/demande-de-passage/
 *
 * Commandes :
 *   passages  --destination <1-6> --date <AAAA-MM-JJ> [--periode matin|soir]
 *       Liste les créneaux proposés par le site (aucun envoi).
 *
 *   demande   --destination <1-6> --date <AAAA-MM-JJ> --creneau <matin|soir|N>
 *             [--commentaire "..."] [--bateau bateaux/autre.json] [--envoyer]
 *       Remplit le formulaire. Sans --envoyer : simulation (capture d'écran, rien n'est envoyé).
 *       Avec --envoyer : clique sur « Envoyer » et journalise dans historique.jsonl (dossier des données).
 *
 *   conditions --date <AAAA-MM-JJ> [--au <AAAA-MM-JJ>] [--destination <1-6> | --sens entree|sortie] [--detail]
 *       Conditions de passage du SAS Quinette (sassement, portes ouvertes, fort courant)
 *       pour un jour ou une période, d'après le calendrier des passages du site (aucun envoi).
 *
 *   prochains  --condition <sassement|portes-ouvertes|fort-courant> --date <AAAA-MM-JJ>
 *              [--heure HH:MM] [--destination <1-6> | --sens entree|sortie]
 *              [--nombre N] [--jours N] [--apres]
 *       Passages du SAS Quinette de ce type les plus proches de la date (avant et après).
 *
 *   destinations
 *       Affiche la liste des trajets.
 *
 *   donnees
 *       Indique le dossier des données utilisateur (bateau, historique, captures) et ce qu'il contient.
 *
 *   installer
 *       Installe Playwright + Chromium dans le dossier des données (nécessaire pour passages / demande
 *       quand le script est utilisé hors du dépôt, par exemple installé comme plugin).
 *
 * Données utilisateur : ~/.vauban-ai/ (ou $VAUBAN_AI_HOME), hors du code, pour survivre aux mises à jour.
 * Sortie : JSON sur stdout (pour être lu par Claude ou un autre outil).
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');
const { spawnSync } = require('child_process');

const URL_FORM = 'https://www.lehavreplaisance.com/demande-de-passage/';
const URL_AJAX = 'https://www.lehavreplaisance.com/wp-admin/admin-ajax.php';
const ORIGIN = 'https://www.lehavreplaisance.com';
const SKILL_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(process.env.VAUBAN_AI_HOME || path.join(os.homedir(), '.vauban-ai'));
const OUT_DIR = path.join(DATA_DIR, 'captures');
const HISTORIQUE = path.join(DATA_DIR, 'historique.jsonl');
const EXEMPLE_BATEAU = path.join(SKILL_DIR, 'bateau.example.json');
const PLAYWRIGHT_VERSION = '^1.50.0';

const DESTINATIONS = {
  1: 'Port Principal → Zone Technique de l’Escaut (SAS Quinette) – Entrée',
  2: 'Port Principal → Port Vauban (SAS Quinette + Pont de l’Eure) – Entrée',
  3: 'Port Vauban → Zone Technique de l’Escaut (Pont de l’Eure) – Sortie',
  4: 'Zone Technique de l’Escaut → Port Principal (SAS Quinette) – Sortie',
  5: 'Zone Technique de l’Escaut → Port Vauban (Pont de l’Eure) – Entrée',
  6: 'Port Vauban → Port Principal (Pont de l’Eure + SAS Quinette) – Sortie',
};
const TYPES = { voilier: '1', moteur: '2', multicoque: '3' };

// Calendrier des passages (https://www.lehavreplaisance.com/calendrier-des-passages/)
// data-type : 0 = pont de l'Eure, 1 = écluse Quinette entrée, 2 = écluse Quinette sortie.
const OUVRAGES = {
  0: { ouvrage: "Pont de l'Eure", sens: null },
  1: { ouvrage: 'SAS Quinette', sens: 'entree' },
  2: { ouvrage: 'SAS Quinette', sens: 'sortie' },
};
// Ouvrages franchis par trajet (même filtre que le calendrier du site).
const OUVRAGES_TRAJET = { 1: ['1'], 2: ['0', '1'], 3: ['0'], 4: ['2'], 5: ['0'], 6: ['0', '2'] };
// Légende du site : data-current="1" = fort courant ; data-passage="2" = portes ouvertes ; sinon sassement.
const CONDITIONS = {
  sassement: 'Passage en sassement (environ 30 minutes)',
  'portes-ouvertes': 'Passage en portes ouvertes',
  'fort-courant': 'Passage avec fort courant dans le sas',
};
const ALIAS_CONDITIONS = {
  sassement: 'sassement', sasement: 'sassement', sas: 'sassement',
  'portes-ouvertes': 'portes-ouvertes', portesouvertes: 'portes-ouvertes', normal: 'portes-ouvertes', ouvert: 'portes-ouvertes', 'portes-ouverte': 'portes-ouvertes',
  'fort-courant': 'fort-courant', fortcourant: 'fort-courant', courant: 'fort-courant',
};
const PERIODES = { matin: '1', soir: '2' };

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) throw new Error(`Argument inattendu : ${a}`);
    const key = a.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith('--')) opts[key] = true;
    else { opts[key] = next; i++; }
  }
  return { cmd, opts };
}

function fail(message, extra = {}) {
  console.log(JSON.stringify({ ok: false, erreur: message, ...extra }, null, 2));
  process.exit(1);
}

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) fail('Date attendue au format AAAA-MM-JJ', { recu: s });
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  if (date.getMonth() !== Number(mo) - 1) fail('Date invalide', { recu: s });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (date < today) fail('La date est passée', { recu: s });
  // Le site ne demande que mois + jour et en déduit l'année (année courante, ou suivante si la date est passée).
  const inferredYear = new Date(today.getFullYear(), date.getMonth(), date.getDate()) < today
    ? today.getFullYear() + 1 : today.getFullYear();
  if (inferredYear !== Number(y)) {
    fail(`Le site ne permet de demander qu'à moins d'un an : il interpréterait cette date comme ${inferredYear}-${mo}-${d}`, { recu: s });
  }
  return { month: mo, day: String(Number(d)), iso: s };
}

function parseDestination(v) {
  const n = Number(v);
  if (!DESTINATIONS[n]) fail('Destination attendue : 1 à 6 (voir la commande « destinations »)', { recu: v });
  return String(n);
}

/** Playwright : à côté du code (dépôt cloné + npm install) ou dans le dossier des données (commande « installer »). */
function loadPlaywright() {
  try { return require('playwright'); } catch (e) { /* essai suivant */ }
  try { return createRequire(path.join(DATA_DIR, 'package.json'))('playwright'); } catch (e) { /* absent */ }
  fail('Playwright est introuvable : lancer la commande « installer » une fois (télécharge Playwright et Chromium, ~150 Mo)', {
    commande: `node "${__filename}" installer`, dossier_donnees: DATA_DIR,
  });
}

async function openForm() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1280, height: 1600 } });
  await page.goto(URL_FORM, { waitUntil: 'domcontentloaded' });
  await page.locator('form.lhp-request-form').waitFor();
  // Bandeau cookies (tarteaucitron, affiché en différé) : il n'a pas de bouton « Refuser ».
  // On refuse via son API si elle est disponible, et on masque le bandeau dans tous les cas.
  await page.evaluate(() => { try { window.tarteaucitron?.userInterface?.respondAll(false); } catch (e) {} }).catch(() => {});
  await page.addStyleTag({ content: '#tarteaucitronRoot{display:none!important;pointer-events:none!important}' });
  return { browser, page };
}

/** Sélectionne trajet + date (+ période) puis attend la liste des créneaux renvoyée par le site. */
async function loadPassages(page, destination, date, periode) {
  const form = page.locator('form.lhp-request-form');
  const waitAjax = () => page.waitForResponse(r => r.url().includes('admin-ajax.php') && r.request().method() === 'POST', { timeout: 20000 });

  await form.locator('#lhp-request-destination').selectOption(destination);
  await Promise.all([waitAjax().catch(() => {}), form.locator('#lhp-request-date-month').selectOption(date.month)]);
  await Promise.all([waitAjax(), form.locator('#lhp-request-date-day').selectOption(date.day)]);
  if (periode) {
    await Promise.all([waitAjax(), form.locator('#lhp-request-period').selectOption(periode)]);
  }
  await page.waitForTimeout(300);

  return form.locator('.lhp-passage-container').evaluateAll(cards => cards.map(c => {
    const btn = c.querySelector('.lhp-passage-selection');
    const spans = c.querySelectorAll(':scope > span');
    return {
      jour: spans[0]?.textContent.trim() || null,
      periode: spans[1]?.textContent.trim() || null,
      details: [...c.querySelectorAll('p span')].map(s => s.textContent.trim()),
      timetable: btn?.dataset.timetable || null,
      item: btn?.dataset.item || null,
    };
  }));
}

async function cmdPassages(opts) {
  const destination = parseDestination(opts.destination);
  const date = parseDate(opts.date);
  const periode = opts.periode ? PERIODES[String(opts.periode).toLowerCase()] : null;
  if (opts.periode && !periode) fail('Période attendue : matin ou soir', { recu: opts.periode });

  const { browser, page } = await openForm();
  try {
    const passages = await loadPassages(page, destination, date, periode);
    console.log(JSON.stringify({ ok: true, destination: DESTINATIONS[destination], date: date.iso, passages }, null, 2));
  } finally { await browser.close(); }
}

function loadBateau(file) {
  const p = path.resolve(DATA_DIR, file || 'bateau.json');
  if (!fs.existsSync(p)) fail(`Fichier bateau introuvable : ${p}`, { exemple: EXEMPLE_BATEAU, dossier_donnees: DATA_DIR });
  const b = JSON.parse(fs.readFileSync(p, 'utf8'));
  const missing = ['nom', 'longueur', 'type', 'email', 'telephone'].filter(k => !b[k]);
  if (missing.length) fail('Champs manquants dans le fichier bateau', { manquants: missing, fichier: p });
  const type = TYPES[String(b.type).toLowerCase().replace(/[\s-]/g, '').replace('bateauàmoteur', 'moteur')];
  if (!type) fail('type attendu : voilier, moteur ou multicoque', { recu: b.type });
  return { ...b, typeValue: type };
}

async function cmdDemande(opts) {
  const destination = parseDestination(opts.destination);
  const date = parseDate(opts.date);
  const bateau = loadBateau(opts.bateau);
  if (!opts.creneau) fail('--creneau requis : matin, soir, ou le numéro (item) donné par « passages »');
  const creneau = String(opts.creneau).toLowerCase();
  const envoyer = opts.envoyer === true;

  const { browser, page } = await openForm();
  try {
    const form = page.locator('form.lhp-request-form');
    await form.locator('[name="lhp-request-ship-name"]').fill(String(bateau.nom));
    await form.locator('[name="lhp-request-license"]').fill(String(bateau.immatriculation || ''));
    await form.locator('[name="lhp-request-ship-length"]').fill(String(bateau.longueur));
    await form.locator('[name="lhp-request-ship-type"]').selectOption(bateau.typeValue);
    await form.locator('[name="lhp-request-user-email"]').fill(String(bateau.email));
    await form.locator('[name="lhp-request-user-phone"]').fill(String(bateau.telephone));
    const commentaire = opts.commentaire && opts.commentaire !== true ? String(opts.commentaire) : (bateau.commentaire || '');
    await form.locator('[name="lhp-request-comment"]').fill(commentaire);

    const passages = await loadPassages(page, destination, date, null);
    if (!passages.length) fail('Aucun passage proposé par le site pour ce trajet et cette date', { destination: DESTINATIONS[destination], date: date.iso });

    let choix;
    if (PERIODES[creneau]) choix = passages.find(p => (p.periode || '').toLowerCase() === creneau);
    else choix = passages.find(p => p.item === creneau);
    if (!choix) fail('Créneau demandé non disponible', { demande: creneau, disponibles: passages });

    await form.locator(`.lhp-passage-selection[data-timetable="${choix.timetable}"][data-item="${choix.item}"]`).click();
    const valid = await form.locator('#lhp-request-passage-validation').inputValue();
    if (valid !== 'true') fail("Le site n'a pas enregistré la sélection du passage");

    fs.mkdirSync(OUT_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const capture = path.join(OUT_DIR, `${stamp}-${envoyer ? 'avant-envoi' : 'simulation'}.png`);
    await form.screenshot({ path: capture });

    const resume = {
      bateau: { nom: bateau.nom, immatriculation: bateau.immatriculation || null, longueur: bateau.longueur, type: bateau.type },
      contact: { email: bateau.email, telephone: bateau.telephone },
      destination: DESTINATIONS[destination],
      date: date.iso,
      passage: choix,
      commentaire,
    };

    if (!envoyer) {
      console.log(JSON.stringify({ ok: true, mode: 'simulation', envoye: false, resume, capture }, null, 2));
      return;
    }

    const [nav] = await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null),
      form.locator('button[type="submit"]').click(),
    ]);
    const errors = await page.locator('form.lhp-request-form label.error:visible, form.lhp-request-form .error:visible').allTextContents().catch(() => []);
    const finalUrl = page.url();
    const message = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 600);
    const captureApres = path.join(OUT_DIR, `${stamp}-apres-envoi.png`);
    await page.screenshot({ path: captureApres, fullPage: false });

    const result = {
      ok: !!nav && errors.length === 0,
      mode: 'envoi', envoye: !!nav, resume, url_apres_envoi: finalUrl,
      message_site: message, erreurs_formulaire: errors, captures: [capture, captureApres],
      horodatage: new Date().toISOString(),
    };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(HISTORIQUE, JSON.stringify(result) + '\n');
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exit(1);
  } finally { await browser.close(); }
}

/* ---------- Calendrier des passages : conditions du SAS Quinette ---------- */

function parseDateSimple(s, label = 'date') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) fail(`${label} attendue au format AAAA-MM-JJ`, { recu: s });
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (date.getMonth() !== Number(m[2]) - 1) fail(`${label} invalide`, { recu: s });
  return date;
}

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const startOfToday = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };

/** Ouvrages (data-type) à retenir selon --destination ou --sens ; null = tous. */
function filtreOuvrages(opts) {
  if (opts.destination && opts.sens) fail('Donner --destination ou --sens, pas les deux');
  if (opts.destination) return OUVRAGES_TRAJET[parseDestination(opts.destination)];
  if (opts.sens) {
    const sens = String(opts.sens).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (sens === 'entree') return ['1'];
    if (sens === 'sortie') return ['2'];
    fail('--sens attendu : entree ou sortie', { recu: opts.sens });
  }
  return null;
}

function parseCondition(v) {
  const k = String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/[\s_]+/g, '-');
  const c = ALIAS_CONDITIONS[k] || ALIAS_CONDITIONS[k.replace(/-/g, '')];
  if (!c) fail('--condition attendue : sassement, portes-ouvertes (normal) ou fort-courant', { recu: v });
  return c;
}

/** Analyse le HTML renvoyé par le calendrier (un mois). */
function parseCalendrier(html) {
  const head = /data-year="(\d{4})"\s+data-month="(\d{2})"/.exec(html);
  if (!head) return null;
  const annee = Number(head[1]), mois = Number(head[2]);
  const passages = [];
  const re = /lhp-timetable-body-item-day[^>]*>\s*(\d{2})\/(\d{2})\s*<|<div class="lhp-timetable-content-passage(?:\s[^"]*)?"([^>]*)>\s*(\d{1,2})H(\d{2})/g;
  let jour = null, m;
  while ((m = re.exec(html))) {
    if (m[1]) {
      const mo = Number(m[2]);
      const y = mo === mois ? annee : (mo === 12 && mois === 1 ? annee - 1 : (mo === 1 && mois === 12 ? annee + 1 : annee));
      jour = `${y}-${m[2]}-${m[1]}`;
      continue;
    }
    if (!jour) continue;
    const attr = name => (new RegExp(`data-${name}="(\\d+)"`).exec(m[3]) || [])[1];
    const type = attr('type');
    const info = OUVRAGES[type];
    if (!info) continue;
    const condition = type === '0' ? null
      : attr('current') === '1' ? 'fort-courant'
      : attr('passage') === '2' ? 'portes-ouvertes' : 'sassement';
    passages.push({
      date: jour, heure: `${m[4].padStart(2, '0')}:${m[5]}`, type,
      ouvrage: info.ouvrage, sens: info.sens, condition,
    });
  }
  return { annee, mois, passages };
}

/** Récupère le calendrier d'un mois (le site déduit l'année : mois à venir sur 12 mois glissants). */
async function fetchCalendrierMois(month) {
  const body = new URLSearchParams({
    action: 'lhplaisance_get_passages_calendar',
    'data[action]': 'get',
    'data[type]': 'timetablePassage',
    'data[origin]': ORIGIN,
    'data[template]': 'site/timetable/calendar',
    'data[query][core][date][type]': 'month',
    'data[query][core][date][value]': String(month).padStart(2, '0'),
  });
  const res = await fetch(URL_AJAX, {
    method: 'POST', body,
    headers: { 'User-Agent': 'Mozilla/5.0 (vauban-ai)', 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!res.ok) throw new Error(`Calendrier indisponible (HTTP ${res.status})`);
  return parseCalendrier(await res.text());
}

/** Passages entre deux dates incluses (requêtes mois par mois). */
async function loadCalendrier(debut, fin) {
  const passages = [];
  const moisVides = [];
  const cursor = new Date(debut.getFullYear(), debut.getMonth(), 1);
  while (cursor <= fin) {
    const cal = await fetchCalendrierMois(cursor.getMonth() + 1);
    const cle = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    // Le site ne connaît que le mois : si l'année renvoyée diffère, ce mois n'est pas couvert.
    if (!cal || cal.annee !== cursor.getFullYear() || !cal.passages.length) moisVides.push(cle);
    else passages.push(...cal.passages);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const d0 = iso(debut), d1 = iso(fin);
  return { passages: passages.filter(p => p.date >= d0 && p.date <= d1), moisVides };
}

function avecJour(p) {
  const [y, mo, d] = p.date.split('-').map(Number);
  const { type, ...rest } = p;
  return { ...rest, jour: JOURS[new Date(y, mo - 1, d).getDay()], libelle_condition: p.condition ? CONDITIONS[p.condition] : null };
}

async function cmdConditions(opts) {
  const debut = parseDateSimple(opts.date);
  const fin = opts.au ? parseDateSimple(opts.au, '--au') : debut;
  if (fin < debut) fail('--au doit être postérieure à --date');
  if ((fin - debut) / 864e5 > 92) fail('Période limitée à 3 mois');
  const today = startOfToday();
  if (fin < today) fail('Le calendrier ne publie pas les passages passés', { recu: opts.au || opts.date });
  const types = filtreOuvrages(opts);

  const { passages, moisVides } = await loadCalendrier(debut < today ? today : debut, fin);
  const retenus = passages.filter(p => !types || types.includes(p.type));

  const jours = {};
  for (const p of retenus) (jours[p.date] ||= []).push(avecJour(p));
  const resume = Object.entries(jours).map(([date, ps]) => {
    const q = ps.filter(p => p.condition);
    return {
      date, jour: ps[0].jour,
      quinette: q.map(p => `${p.heure} ${p.sens} : ${p.condition}`),
      pont_de_l_eure: ps.filter(p => !p.condition).map(p => p.heure),
    };
  });

  const out = {
    ok: true,
    du: iso(debut), au: iso(fin),
    filtre: opts.destination ? DESTINATIONS[Number(opts.destination)] : (opts.sens ? `SAS Quinette – ${opts.sens}` : 'tous les ouvrages'),
    legende: CONDITIONS,
    resume,
  };
  if (opts.detail === true) out.passages = retenus.map(avecJour);
  if (types && !types.some(t => t !== '0')) out.remarque = "Ce trajet ne passe pas par le SAS Quinette : seul l'horaire du pont de l'Eure s'applique.";
  if (moisVides.length) out.mois_sans_donnees = moisVides;
  if (!retenus.length) out.remarque = out.remarque || "Aucun passage publié sur cette période (calendrier pas encore publié, ou date passée).";
  console.log(JSON.stringify(out, null, 2));
}

async function cmdProchains(opts) {
  const condition = parseCondition(opts.condition);
  const ref = parseDateSimple(opts.date);
  const heure = opts.heure && opts.heure !== true ? String(opts.heure) : '12:00';
  const hm = /^(\d{1,2})[:hH](\d{2})$/.exec(heure);
  if (!hm) fail('--heure attendue au format HH:MM', { recu: opts.heure });
  ref.setHours(Number(hm[1]), Number(hm[2]), 0, 0);
  const nombre = opts.nombre ? Math.max(1, Math.min(50, Number(opts.nombre) || 5)) : 5;
  const jours = opts.jours ? Math.max(1, Math.min(120, Number(opts.jours) || 30)) : 30;
  const seulementApres = opts.apres === true;

  const types = (filtreOuvrages(opts) || ['1', '2']).filter(t => t !== '0');
  if (!types.length) fail("Ce trajet ne passe pas par le SAS Quinette : il n'y a pas de condition de passage (pont de l'Eure seulement)", { destination: DESTINATIONS[Number(opts.destination)] });

  const today = startOfToday();
  let debut = new Date(ref); debut.setHours(0, 0, 0, 0);
  if (!seulementApres) debut.setDate(debut.getDate() - jours);
  if (debut < today) debut = today;
  const fin = new Date(ref); fin.setHours(0, 0, 0, 0); fin.setDate(fin.getDate() + jours);

  const { passages, moisVides } = await loadCalendrier(debut, fin);
  const now = new Date();
  const candidats = passages
    .filter(p => types.includes(p.type) && p.condition === condition)
    .map(p => {
      const [y, mo, d] = p.date.split('-').map(Number);
      const [h, mi] = p.heure.split(':').map(Number);
      const t = new Date(y, mo - 1, d, h, mi);
      return { p, t, ecart: (t - ref) / 60000 };
    })
    .filter(c => c.t >= now && (!seulementApres || c.ecart >= 0))
    .sort((a, b) => Math.abs(a.ecart) - Math.abs(b.ecart) || a.ecart - b.ecart)
    .slice(0, nombre)
    .map(({ p, ecart }) => {
      const e = Math.round(ecart);
      const j = Math.trunc(Math.abs(e) / 1440), h = Math.trunc((Math.abs(e) % 1440) / 60), mi = Math.abs(e) % 60;
      return { ...avecJour(p), ecart: `${e < 0 ? '-' : '+'}${j ? j + ' j ' : ''}${h} h ${String(mi).padStart(2, '0')}`, avant_reference: e < 0 };
    });

  const out = {
    ok: true,
    condition, libelle_condition: CONDITIONS[condition],
    reference: `${iso(ref)} ${heure.replace(/[hH]/, ':')}`,
    sens: types.map(t => OUVRAGES[t].sens),
    fenetre: { du: iso(debut), au: iso(fin) },
    passages: candidats,
  };
  if (opts.destination) out.destination = DESTINATIONS[Number(opts.destination)];
  if (moisVides.length) out.mois_sans_donnees = moisVides;
  if (!candidats.length) out.remarque = `Aucun passage « ${condition} » dans la fenêtre ; élargir avec --jours (max 120).`;
  console.log(JSON.stringify(out, null, 2));
}

/* ---------- Données utilisateur et installation ---------- */

function cmdDonnees() {
  const existe = f => fs.existsSync(path.join(DATA_DIR, f));
  const bateaux = existe('bateaux') ? fs.readdirSync(path.join(DATA_DIR, 'bateaux')).filter(f => f.endsWith('.json')) : [];
  let playwright = false;
  try { require.resolve('playwright'); playwright = true; } catch (e) {
    try { createRequire(path.join(DATA_DIR, 'package.json')).resolve('playwright'); playwright = true; } catch (e2) { /* absent */ }
  }
  console.log(JSON.stringify({
    ok: true,
    dossier_donnees: DATA_DIR,
    bateau: existe('bateau.json') ? path.join(DATA_DIR, 'bateau.json') : null,
    autres_bateaux: bateaux.map(f => path.join(DATA_DIR, 'bateaux', f)),
    historique: existe('historique.jsonl') ? HISTORIQUE : null,
    captures: OUT_DIR,
    exemple_bateau: EXEMPLE_BATEAU,
    playwright_installe: playwright,
  }, null, 2));
}

function cmdInstaller() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const pkg = path.join(DATA_DIR, 'package.json');
  if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, JSON.stringify({ name: 'vauban-ai-data', private: true }, null, 2) + '\n');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  // La sortie des outils va sur stderr pour garder une sortie JSON propre sur stdout.
  const run = (cmd, args) => spawnSync(cmd, args, { cwd: DATA_DIR, stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' });
  const r1 = run(npm, ['install', '--no-audit', '--no-fund', `playwright@${PLAYWRIGHT_VERSION}`]);
  if (r1.status !== 0) fail("Échec de l'installation de Playwright (npm)", { dossier_donnees: DATA_DIR });
  const cli = path.join(DATA_DIR, 'node_modules', 'playwright', 'cli.js');
  const r2 = run(process.execPath, [cli, 'install', 'chromium']);
  if (r2.status !== 0) fail("Échec du téléchargement de Chromium", { dossier_donnees: DATA_DIR });
  console.log(JSON.stringify({ ok: true, dossier_donnees: DATA_DIR, playwright: path.dirname(cli) }, null, 2));
}

(async () => {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  if (cmd === 'destinations') return console.log(JSON.stringify({ ok: true, destinations: DESTINATIONS }, null, 2));
  if (cmd === 'passages') return cmdPassages(opts);
  if (cmd === 'demande') return cmdDemande(opts);
  if (cmd === 'conditions') return cmdConditions(opts);
  if (cmd === 'prochains') return cmdProchains(opts);
  if (cmd === 'donnees') return cmdDonnees();
  if (cmd === 'installer') return cmdInstaller();
  fail('Commande attendue : destinations | passages | demande | conditions | prochains | donnees | installer');
})().catch(e => fail(e.message));
