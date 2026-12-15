---
name: demande-passage
description: Faire une demande de passage (écluse Quinette / pont de l'Eure) auprès de Le Havre Plaisance via le formulaire https://www.lehavreplaisance.com/demande-de-passage/. Utiliser quand l'utilisateur veut entrer ou sortir du Port Vauban ou de la Zone Technique de l'Escaut, connaître les horaires de passage d'un jour, connaître les conditions de passage du SAS Quinette (sassement, portes ouvertes / passage normal, fort courant) ou trouver les passages d'un de ces types les plus proches d'une date, ou envoyer / préparer une demande de passage.
---

# Demande de passage – Le Havre Plaisance

Tout passe par le script `scripts/demande-passage.cjs` de ce skill (sortie JSON) :

```bash
node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" <commande> [options]
```

`${CLAUDE_SKILL_DIR}` est le dossier qui contient ce `SKILL.md`. Si ton agent ne remplace pas cette variable (agents autres que Claude Code), utilise le chemin absolu de ce dossier.

**Données de l'utilisateur** (bateau, historique, captures) : dans `~/.vauban-ai/` (ou `$VAUBAN_AI_HOME`), jamais dans le dossier du skill. La commande `donnees` donne les chemins exacts et dit si Playwright est installé.

## Trajets (`--destination`)

| N | Trajet | Ouvrages |
|---|--------|----------|
| 1 | Port Principal → Zone Technique de l'Escaut (entrée) | SAS Quinette |
| 2 | Port Principal → Port Vauban (entrée) | SAS Quinette + Pont de l'Eure |
| 3 | Port Vauban → Zone Technique de l'Escaut (sortie) | Pont de l'Eure |
| 4 | Zone Technique de l'Escaut → Port Principal (sortie) | SAS Quinette |
| 5 | Zone Technique de l'Escaut → Port Vauban (entrée) | Pont de l'Eure |
| 6 | Port Vauban → Port Principal (sortie) | Pont de l'Eure + SAS Quinette |

« Rentrer à Vauban depuis la mer » = 2, « sortir de Vauban en mer » = 6. Si l'intention est ambiguë, demander.
**Une demande par mouvement** (consigne du site) : un aller-retour = deux demandes (ex. 6 puis 2).

## Déroulé

1. **Bateau** : lancer la commande `donnees` et lire le fichier indiqué par `bateau`. S'il est `null`, demander à l'utilisateur nom, immatriculation, longueur (m), type (voilier / moteur / multicoque), email, téléphone, et créer `~/.vauban-ai/bateau.json` sur le modèle de `exemple_bateau`. Ce sont des données personnelles : ne pas les copier ailleurs.
2. **Mouvement** : déterminer trajet, date (AAAA-MM-JJ, résoudre « demain », « samedi »… à partir de la date du jour) et créneau souhaité (matin / soir). Le site n'accepte que des dates dans les 12 mois à venir.
3. **Créneaux disponibles** :
   ```bash
   node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" passages --destination 2 --date 2026-06-12
   ```
   Présenter les créneaux (période + heures des ouvrages). Si aucun, le dire et proposer un autre jour.
4. **Simulation** (rien n'est envoyé) :
   ```bash
   node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" demande --destination 2 --date 2026-06-12 --creneau soir [--commentaire "..."]
   ```
   `--creneau` accepte `matin`, `soir` ou le numéro `item` renvoyé par `passages`. Montrer le résumé et la capture (`capture`) à l'utilisateur.
5. **Confirmation explicite obligatoire** : n'envoyer qu'après un « oui / envoie » de l'utilisateur sur ce résumé précis. Puis relancer la même commande avec `--envoyer`.
6. **Compte rendu** : rapporter `ok`, `message_site` et `url_apres_envoi`. Si `ok` est `false`, montrer `erreurs_formulaire` et la capture après envoi ; ne pas renvoyer automatiquement (risque de doublon). Chaque envoi est journalisé dans `historique.jsonl` (dossier des données) : le consulter avant d'envoyer pour éviter une demande en double.

## Conditions de passage du SAS Quinette

Source : le [calendrier des passages](https://www.lehavreplaisance.com/calendrier-des-passages/), lu en HTTP simple (pas de navigateur, rien n'est envoyé). Chaque passage du SAS Quinette a une condition :

| `condition` | Légende du site | Remarque |
|---|---|---|
| `sassement` | Passage en sassement | Environ 30 minutes dans le sas |
| `portes-ouvertes` | Passage en portes ouvertes | Le « passage normal » (alias `normal`) |
| `fort-courant` | Passage avec fort courant dans le sas | Prudence, prévoir l'amarrage |

Le pont de l'Eure n'a pas de condition (horaires seulement). Les trajets 3 et 5 ne passent pas par le SAS Quinette. Filtrer avec `--destination <1-6>` (sens déduit du trajet) ou `--sens entree|sortie` (entrée = depuis le Port Principal vers le bassin).

- **Conditions d'un jour ou d'une période** (« comment se passe le sas samedi ? ») :
  ```bash
  node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" conditions --date 2027-01-09 --destination 6
  node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" conditions --date 2027-01-08 --au 2027-01-11 --sens entree   # 3 mois max
  ```
  Lire `resume` (par jour : `quinette` = « heure sens : condition », `pont_de_l_eure` = horaires). `--detail` ajoute la liste complète.
- **Passages d'un type les plus proches d'une date** (« le prochain passage en portes ouvertes après le 15 ? », « quand éviter le fort courant ? ») :
  ```bash
  node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" prochains --condition portes-ouvertes --date 2027-01-15 --destination 2 [--heure 18:00] [--nombre 5] [--jours 30] [--apres]
  ```
  Trié par proximité avec la date (`--heure`, 12:00 par défaut) ; `ecart` et `avant_reference` indiquent de combien avant / après. `--apres` ne garde que les passages après la référence ; `--jours` élargit la fenêtre (30 par défaut, 120 max). Les passages déjà passés sont exclus.
- `mois_sans_donnees` : mois dont le calendrier n'est pas encore publié par le port. Le dire à l'utilisateur plutôt que de conclure qu'il n'y a pas de passage.
- Pour une demande de passage, on peut annoncer la condition du créneau choisi (même date, même heure du SAS Quinette que dans `passages`).

## Autres demandes courantes

- **Horaires seulement** (« quels passages vendredi ? ») : étape 3 uniquement, ne rien remplir ni envoyer.
- **Aller-retour / plusieurs mouvements** : une simulation + une confirmation par mouvement (l'utilisateur peut confirmer les deux d'un coup après avoir vu les deux résumés).
- **Autre bateau** : créer `~/.vauban-ai/bateaux/<nom>.json` (même format que l'exemple) et passer `--bateau bateaux/<nom>.json` (chemin relatif au dossier des données, ou absolu). Ne pas écraser `bateau.json`.
- **Modifier le bateau** (longueur, téléphone…) : éditer `~/.vauban-ai/bateau.json` et montrer le résultat.
- **Historique / doublon** : lire `~/.vauban-ai/historique.jsonl` (une ligne JSON par envoi) et résumer date, trajet, créneau, `ok`.

## Règles

- Jamais de `--envoyer` sans confirmation explicite de l'utilisateur pour cette demande.
- Ne pas boucler ni envoyer en masse : c'est le formulaire public d'un port.
- La demande n'est pas une réservation confirmée : la capitainerie répond (email / téléphone).

## Dépannage

- Le script a besoin d'accéder à `www.lehavreplaisance.com` et `cdn.jsdelivr.net` (bibliothèque de validation du formulaire).
- `passages` et `demande` pilotent un navigateur (Playwright + Chromium). Si le script répond « Playwright est introuvable », prévenir l'utilisateur (téléchargement d'environ 150 Mo) puis lancer une fois :
  ```bash
  node "${CLAUDE_SKILL_DIR}/scripts/demande-passage.cjs" installer
  ```
  `conditions` et `prochains` n'en ont pas besoin (Node.js 18+ suffit).
- Si le site change (champs renommés), les sélecteurs sont en tête de `cmdDemande` / `loadPassages` dans le script.
