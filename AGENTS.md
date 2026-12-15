# Instructions pour les agents IA

Ce dépôt automatise les demandes de passage (écluse Quinette, pont de l'Eure) de Le Havre Plaisance.

Pour toute demande liée à un passage, une entrée ou une sortie du Port Vauban ou de la Zone Technique de l'Escaut, aux horaires de ces ouvrages ou aux conditions de passage du SAS Quinette (sassement, portes ouvertes, fort courant), lis et suis **`.claude/skills/demande-passage/SKILL.md`**.

Règles essentielles (détaillées dans le skill) :
- Utiliser `node scripts/demande-passage.cjs` depuis la racine du dépôt (sortie JSON).
- Toujours faire une simulation et montrer le résumé avant d'envoyer ; `--envoyer` uniquement après confirmation explicite de l'utilisateur.
- Une demande par mouvement ; consulter `data/historique.jsonl` pour éviter les doublons.
- Ne jamais commiter `data/bateau.json`, `data/historique.jsonl` ni `data/captures/`.
