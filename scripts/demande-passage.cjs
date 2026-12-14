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
 *             [--commentaire "..."] [--bateau data/bateau.json] [--envoyer]
 *       Remplit le formulaire. Sans --envoyer : simulation (capture d'écran, rien n'est envoyé).
 *       Avec --envoyer : clique sur « Envoyer » et journalise dans data/historique.jsonl.
 *
 *   destinations
 *       Affiche la liste des trajets.
 *
 * Sortie : JSON sur stdout (pour être lu par Claude ou un autre outil).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const URL_FORM = 'https://www.lehavreplaisance.com/demande-de-passage/';
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'data', 'captures');

const DESTINATIONS = {
  1: 'Port Principal → Zone Technique de l’Escaut (SAS Quinette) – Entrée',
  2: 'Port Principal → Port Vauban (SAS Quinette + Pont de l’Eure) – Entrée',
  3: 'Port Vauban → Zone Technique de l’Escaut (Pont de l’Eure) – Sortie',
  4: 'Zone Technique de l’Escaut → Port Principal (SAS Quinette) – Sortie',
  5: 'Zone Technique de l’Escaut → Port Vauban (Pont de l’Eure) – Entrée',
  6: 'Port Vauban → Port Principal (Pont de l’Eure + SAS Quinette) – Sortie',
};
const TYPES = { voilier: '1', moteur: '2', multicoque: '3' };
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

async function openForm() {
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
  const p = path.resolve(ROOT, file || 'data/bateau.json');
  if (!fs.existsSync(p)) fail(`Fichier bateau introuvable : ${p} (copier data/bateau.example.json)`);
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
    fs.appendFileSync(path.join(ROOT, 'data', 'historique.jsonl'), JSON.stringify(result) + '\n');
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exit(1);
  } finally { await browser.close(); }
}

(async () => {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  if (cmd === 'destinations') return console.log(JSON.stringify({ ok: true, destinations: DESTINATIONS }, null, 2));
  if (cmd === 'passages') return cmdPassages(opts);
  if (cmd === 'demande') return cmdDemande(opts);
  fail('Commande attendue : destinations | passages | demande');
})().catch(e => fail(e.message));
