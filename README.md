# vauban-ai

Automatisation des [demandes de passage](https://www.lehavreplaisance.com/demande-de-passage/) Le Havre Plaisance (écluse Quinette, pont de l'Eure) par un agent IA.

L'agent liste les créneaux proposés par le site, remplit le formulaire, montre un résumé et une capture, puis **n'envoie qu'après ta confirmation**.

- Installation dans ton agent (Claude Code, Claude.ai / Desktop, ChatGPT / Codex, autres) : [docs/INSTALLATION.md](docs/INSTALLATION.md)
- Instructions de l'agent : [.claude/skills/demande-passage/SKILL.md](.claude/skills/demande-passage/SKILL.md)

## Exemples de prompts

### Demandes simples

> Demande un passage pour rentrer à Vauban samedi soir.

> Je sors de Vauban demain matin pour aller en mer, fais la demande.

> Prépare une demande pour aller du Port Principal à la Zone Technique de l'Escaut le 12 juin, créneau du matin.

### Consulter les horaires sans rien envoyer

> Quels sont les horaires de passage du pont de l'Eure vendredi ?

> Quels passages sont proposés pour rentrer à Vauban ce week-end ? Ne fais aucune demande.

> Compare les créneaux matin et soir du 20 juin pour sortir de Vauban.

### Conditions de passage du SAS Quinette (sassement, portes ouvertes, fort courant)

> Comment se passe le SAS Quinette samedi pour sortir de Vauban : sassement, portes ouvertes ou fort courant ?

> Quels sont les passages en portes ouvertes les plus proches du 15 janvier pour rentrer à Vauban ?

> Je veux éviter le fort courant : quels sont les prochains passages en sassement après le 20 décembre en sortie ?

### Aller-retour et plusieurs mouvements

> Je sors de Vauban samedi matin et je rentre dimanche soir : prépare les deux demandes.

> Je vais au chantier de l'Escaut le 3 mai et je reviens à Vauban le 10 : fais les demandes de passage.

### Avec un commentaire ou un autre bateau

> Demande un passage pour rentrer à Vauban mardi soir, et ajoute en commentaire : « arrivée possible avec 15 min de retard, VHF canal 9 ».

> Fais la demande avec le bateau de mon ami : « Alizé », moteur, 8,2 m, immatriculation LH 654321. Contact : son email et son téléphone.

### Suivi et gestion

> Montre-moi les demandes de passage que j'ai déjà envoyées.

> Est-ce que j'ai déjà fait une demande pour samedi ? Je ne veux pas de doublon.

> Mets à jour la longueur de mon bateau : 10,4 m.

### Première utilisation

> Configure mon bateau pour les demandes de passage : « Mon Bateau », voilier, 9,5 m, immatriculation LH 123456, moi@example.com, 06 00 00 00 00.

À chaque demande, l'agent montre le résumé (trajet, date, horaires des ouvrages, bateau, contact) et attend un « oui », « envoie » ou « c'est bon » avant d'envoyer.

## En ligne de commande (sans agent)

```bash
npm install && npx playwright install chromium
cp data/bateau.example.json data/bateau.json   # puis renseigner son bateau

node scripts/demande-passage.cjs destinations
node scripts/demande-passage.cjs passages --destination 2 --date 2026-06-12
node scripts/demande-passage.cjs demande  --destination 2 --date 2026-06-12 --creneau soir            # simulation
node scripts/demande-passage.cjs demande  --destination 2 --date 2026-06-12 --creneau soir --envoyer  # envoi réel

# Conditions du SAS Quinette (calendrier des passages, sans navigateur)
node scripts/demande-passage.cjs conditions --date 2027-01-09 --destination 6
node scripts/demande-passage.cjs conditions --date 2027-01-08 --au 2027-01-11 --sens entree
node scripts/demande-passage.cjs prochains --condition fort-courant --date 2026-12-20 --sens sortie --nombre 3
```

`--condition` : `sassement`, `portes-ouvertes` (ou `normal`), `fort-courant`. Filtrer par `--destination <1-6>` ou `--sens entree|sortie`.

| `--destination` | Trajet |
|---|---|
| 1 | Port Principal → Zone Technique de l'Escaut (SAS Quinette) – entrée |
| 2 | Port Principal → Port Vauban (SAS Quinette + pont de l'Eure) – entrée |
| 3 | Port Vauban → Zone Technique de l'Escaut (pont de l'Eure) – sortie |
| 4 | Zone Technique de l'Escaut → Port Principal (SAS Quinette) – sortie |
| 5 | Zone Technique de l'Escaut → Port Vauban (pont de l'Eure) – entrée |
| 6 | Port Vauban → Port Principal (pont de l'Eure + SAS Quinette) – sortie |

`data/bateau.json`, `data/historique.jsonl` et `data/captures/` restent en local (ignorés par git).
