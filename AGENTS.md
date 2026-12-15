# Instructions pour les agents IA

Ce dépôt automatise les demandes de passage (écluse Quinette, pont de l'Eure) de Le Havre Plaisance.

Pour toute demande liée à un passage, une entrée ou une sortie du Port Vauban ou de la Zone Technique de l'Escaut, aux horaires de ces ouvrages ou aux conditions de passage du SAS Quinette (sassement, portes ouvertes, fort courant), lis et suis **`plugins/demande-passage/skills/demande-passage/SKILL.md`** (dans ce fichier, `${CLAUDE_SKILL_DIR}` = `plugins/demande-passage/skills/demande-passage`).

Règles essentielles (détaillées dans le skill) :
- Utiliser `node plugins/demande-passage/skills/demande-passage/scripts/demande-passage.cjs` depuis la racine du dépôt (sortie JSON).
- Toujours faire une simulation et montrer le résumé avant d'envoyer ; `--envoyer` uniquement après confirmation explicite de l'utilisateur.
- Une demande par mouvement ; consulter `~/.vauban-ai/historique.jsonl` pour éviter les doublons.
- Les données de l'utilisateur (bateau, historique, captures) sont dans `~/.vauban-ai/`, hors du dépôt : ne jamais les copier dans le dépôt ni les commiter.
