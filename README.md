# vauban-ai

Automatisation des [demandes de passage](https://www.lehavreplaisance.com/demande-de-passage/) Le Havre Plaisance (écluse Quinette, pont de l'Eure).

## Avec Claude Code

Le skill `.claude/skills/demande-passage` est chargé automatiquement. Il suffit de demander, par exemple :

> Demande un passage pour rentrer à Vauban samedi soir

Claude liste les créneaux, prépare le formulaire, montre le résumé et une capture, puis n'envoie qu'après ta confirmation.

## En ligne de commande

```bash
npm install && npx playwright install chromium
cp data/bateau.example.json data/bateau.json   # puis renseigner son bateau

node scripts/demande-passage.cjs destinations
node scripts/demande-passage.cjs passages --destination 2 --date 2026-06-12
node scripts/demande-passage.cjs demande  --destination 2 --date 2026-06-12 --creneau soir            # simulation
node scripts/demande-passage.cjs demande  --destination 2 --date 2026-06-12 --creneau soir --envoyer  # envoi réel
```

`data/bateau.json`, `data/historique.jsonl` et `data/captures/` restent en local (ignorés par git).
