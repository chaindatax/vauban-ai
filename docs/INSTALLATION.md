# Installer le skill dans son agent

Le skill est un dossier autonome, [`plugins/demande-passage/skills/demande-passage/`](../plugins/demande-passage/skills/demande-passage/) :

| Fichier | Rôle |
|---|---|
| `SKILL.md` | Les instructions : quand agir, quelles infos demander, confirmation obligatoire avant tout envoi. Format ouvert *Agent Skills* (en-tête `name` / `description`). |
| `scripts/demande-passage.cjs` | L'outil (Node.js, sortie JSON). |
| `bateau.example.json` | Modèle de fiche bateau. |

Ce dossier est empaqueté en **plugin Claude Code** (`plugins/demande-passage/`), publié par le catalogue de plugins de ce dépôt (`.claude-plugin/marketplace.json`). Le même dossier sert tel quel pour les autres agents.

**Données de l'utilisateur** : `~/.vauban-ai/` (ou le dossier indiqué par la variable `VAUBAN_AI_HOME`). On y trouve `bateau.json`, `bateaux/`, `historique.jsonl` et `captures/`. Elles ne sont jamais dans le dossier du skill. Une mise à jour ou une réinstallation ne les touche donc pas, et plusieurs agents peuvent les partager.

**Ce dont l'agent a besoin :**
- **Node.js 18+**, la possibilité de **lancer une commande** et un **accès à internet** : `www.lehavreplaisance.com`, et `cdn.jsdelivr.net` pour la demande de passage, dont le formulaire charge sa bibliothèque de validation depuis ce site.
- `conditions` et `prochains` (calendrier, conditions du SAS Quinette) n'ont besoin de rien d'autre.
- `passages` et `demande` pilotent un navigateur (Playwright + Chromium, environ 150 Mo). Hors d'un clone du dépôt, la commande `installer` les installe une fois dans `~/.vauban-ai/`. L'agent la propose quand elle manque.

| Agent | Méthode | Niveau |
|---|---|---|
| Claude Code (terminal, desktop, IDE) | Plugin, depuis le catalogue `chaindatax/vauban-ai` | ✅ Recommandé |
| Claude Code sur le web | Plugin ou dépôt, avec un environnement qui autorise le site du port | ✅ |
| Claude.ai / Claude Desktop (chat) | Import du dossier du skill en ZIP | ⚠️ Dépend de l'accès réseau du bac à sable |
| OpenAI Codex (CLI / IDE) | Dossier du skill ou `AGENTS.md` | ✅ Avec accès réseau |
| ChatGPT (chat, mode agent) | Instructions seules ; le navigateur de ChatGPT remplit le formulaire | ⚠️ Pas de script, moins fiable |
| Cursor, Copilot, Gemini CLI, autres | `AGENTS.md` ou dossier du skill | ✅ Si l'agent a un terminal |

---

## Claude Code : plugin (recommandé)

Dans une session Claude Code :

```
/plugin marketplace add chaindatax/vauban-ai
/plugin install demande-passage@vauban-ai
```

Avec Claude Code 2.1.275 ou plus récent, une seule commande suffit : `/plugin install demande-passage --marketplace chaindatax/vauban-ai`.

Depuis un terminal (scripts, postes à équiper) :

```bash
claude plugin marketplace add chaindatax/vauban-ai
claude plugin install demande-passage@vauban-ai            # --scope project pour le partager dans un dépôt d'équipe
```

Ensuite, dans n'importe quel dossier : « Quelles sont les conditions du sas samedi pour sortir de Vauban ? ». Au premier usage, l'agent demande les informations du bateau et crée `~/.vauban-ai/bateau.json`. À la première demande de passage, il propose d'installer Playwright.

- Mise à jour : `/plugin marketplace update vauban-ai`, ou `claude plugin update demande-passage@vauban-ai`.
- Désinstallation : `claude plugin uninstall demande-passage@vauban-ai`. `~/.vauban-ai/` est conservé ; le supprimer à la main si besoin.
- Le skill s'appelle `demande-passage:demande-passage` (vérifier avec `/skills`). Il se déclenche tout seul d'après la demande.

### Dans un clone du dépôt (développement)

```bash
git clone https://github.com/chaindatax/vauban-ai.git && cd vauban-ai
npm install && npx playwright install chromium
claude
```

Le skill est chargé comme skill de projet : `.claude/skills/demande-passage` est un lien vers le dossier du plugin. Sous Windows, il faut que git crée les liens symboliques (`git config core.symlinks true`). Pour tester le plugin tel qu'il sera installé : `claude --plugin-dir ./plugins/demande-passage`, puis `/reload-plugins` après une modification. Avant de publier : `claude plugin validate .` et `claude plugin validate ./plugins/demande-passage`.

**Publier une nouvelle version** : modifier les fichiers sous `plugins/demande-passage/`, augmenter `version` dans `plugins/demande-passage/.claude-plugin/plugin.json`, fusionner dans `main`. Les utilisateurs la reçoivent à la prochaine mise à jour du catalogue.

### Claude Code sur le web (claude.ai/code)

L'environnement cloud doit autoriser `www.lehavreplaisance.com`, `lehavreplaisance.com` et `cdn.jsdelivr.net` dans son accès réseau. Un environnement « vauban-ai » configuré ainsi existe déjà : le sélectionner au lancement d'une session sur ce dépôt.

## Claude.ai / Claude Desktop (chat)

1. Créer le ZIP du dossier du skill, qui contient déjà le script :
   ```bash
   cd plugins/demande-passage/skills && zip -r demande-passage.zip demande-passage
   ```
2. Dans Claude : **Paramètres → Capacités** (ou **Skills**, selon la version). Activer l'exécution de code, puis **Importer un skill** et choisir le ZIP.
3. **Limite** : le code tourne dans un bac à sable dont l'accès internet est restreint. Sur un compte d'organisation, un administrateur peut autoriser des domaines supplémentaires ; sinon, le script ne joint pas le site. Le navigateur (Playwright) n'est en général pas disponible dans ce bac à sable : `conditions` et `prochains` sont les commandes les plus susceptibles d'y marcher. Pour les demandes de passage, utiliser Claude Code, ou Claude Desktop avec l'extension **Claude in Chrome** : Claude remplit alors le formulaire dans ton propre navigateur en suivant les instructions du `SKILL.md`.

## OpenAI Codex (CLI, extension IDE)

Codex lit les fichiers `AGENTS.md` et, dans les versions récentes, les skills au même format `SKILL.md`.

- **Option 1, `AGENTS.md`** : lancer `codex` depuis un clone du dépôt. Le fichier [`AGENTS.md`](../AGENTS.md) renvoie vers le skill.
- **Option 2, skill** : copier le dossier `plugins/demande-passage/skills/demande-passage` dans le répertoire de skills de Codex (`~/.codex/skills/` selon la documentation de ta version). Les chemins n'ont pas à être modifiés : le `SKILL.md` indique d'utiliser le dossier du skill quand `${CLAUDE_SKILL_DIR}` n'est pas remplacé.

Codex tourne par défaut dans un bac à sable sans réseau. Il faut l'autoriser pour ce projet : mode d'approbation qui permet l'accès réseau, ou réglage `network_access` de la sandbox dans `~/.codex/config.toml`, selon la version. Les données sont lues dans `~/.vauban-ai/` : Codex et Claude Code partagent donc le même bateau et le même historique.

## ChatGPT (chat)

ChatGPT ne lance pas de script local sur ton ordinateur. Deux possibilités :

- **Mode agent** (navigateur intégré de ChatGPT) : créer un **Projet** ou un **GPT personnalisé** et coller dans ses instructions le contenu du `SKILL.md`, **sans** les commandes du script. Ajouter : « Utilise ton navigateur pour remplir https://www.lehavreplaisance.com/demande-de-passage/ et lire https://www.lehavreplaisance.com/calendrier-des-passages/ ; montre-moi un récapitulatif et attends ma confirmation avant de cliquer sur Envoyer ». Renseigner les infos du bateau dans les instructions ou la mémoire. C'est plus lent et moins fiable que le script, mais il n'y a rien à installer.
- **Connecteur (serveur MCP)** : prévu dans une étape ultérieure. Il faudra exposer les commandes du script comme outils MCP sur un serveur hébergé.

## Autres agents (Cursor, GitHub Copilot, Gemini CLI, Windsurf, Cline…)

Tout agent capable d'ouvrir un terminal fonctionne de la même façon :

- Dans un clone du dépôt, beaucoup lisent `AGENTS.md` à la racine. Sinon, ajouter une règle projet (`.cursor/rules/…`, `.github/copilot-instructions.md`, `GEMINI.md`…) contenant : « Pour toute demande de passage Le Havre Plaisance, suis `plugins/demande-passage/skills/demande-passage/SKILL.md` ».
- Ceux qui reconnaissent le format Agent Skills : copier le dossier du skill dans leur dossier de skills.
- Vérifier que l'agent a le droit d'accéder au réseau.

## Sécurité et bonnes pratiques

- `~/.vauban-ai/bateau.json` contient ton email et ton téléphone. Ne le colle pas dans un prompt public et ne le copie pas dans un dépôt.
- L'agent ne doit **jamais** utiliser `--envoyer` sans ta confirmation explicite. Cette règle figure dans le skill ; si tu adaptes les instructions pour un autre agent, garde-la.
- Une demande par mouvement. Pas d'envoi en boucle : c'est le formulaire public du port.
- Si le site change (champs renommés, nouvelle protection anti-spam), le script échoue proprement avec un message d'erreur ; il faut alors mettre à jour les sélecteurs dans `scripts/demande-passage.cjs`.
