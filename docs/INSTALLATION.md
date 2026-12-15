# Installer le skill dans son agent

Le skill est un dossier autonome, [`plugins/demande-passage/skills/demande-passage/`](../plugins/demande-passage/skills/demande-passage/) :

| Fichier | Rôle |
|---|---|
| `SKILL.md` | Les instructions : quand agir, quelles infos demander, confirmation obligatoire avant tout envoi. Format ouvert *Agent Skills* (en-tête `name` / `description`). |
| `scripts/demande-passage.cjs` | L'outil (Node.js, sortie JSON). |
| `bateau.example.json` | Modèle de fiche bateau. |

Ce dossier est empaqueté en **plugin Claude Code** (`plugins/demande-passage/`), publié par le catalogue de plugins de ce dépôt (`.claude-plugin/marketplace.json`). Le même dossier sert tel quel pour les autres agents.

**Données de l'utilisateur** : `~/.vauban-ai/` (ou le dossier indiqué par la variable `VAUBAN_AI_HOME`). On y trouve `bateau.json`, `bateaux/` et `historique.jsonl`. Elles ne sont jamais dans le dossier du skill. Une mise à jour ou une réinstallation ne les touche donc pas, et plusieurs agents peuvent les partager. Là où il n'y a pas de dossier durable (bac à sable de Claude.ai), les infos du bateau sont passées en options.

**Ce dont l'agent a besoin :** **Node.js 18+**, la possibilité de **lancer une commande**, et l'accès à **`www.lehavreplaisance.com`** (ce nom exact). Rien d'autre : le script fait les mêmes requêtes HTTP que les pages du site, sans navigateur ni dépendance.

Un mode de secours, `--navigateur`, remplit le formulaire dans Chromium. Il demande en plus Playwright (environ 150 Mo, commande `installer`) et l'accès à `cdn.jsdelivr.net`. Il ne sert que si la méthode HTTP échoue.

| Agent | Méthode | Niveau |
|---|---|---|
| Claude Code (terminal, desktop, IDE) | Plugin, depuis le catalogue `chaindatax/vauban-ai` | ✅ Recommandé |
| Claude Code sur le web | Plugin ou dépôt, avec un environnement qui autorise le site du port | ✅ |
| Claude.ai, Claude Desktop, **Claude iPhone / iPad / Android** | Import du dossier du skill en ZIP + domaine autorisé | ✅ Testé sur iPhone |
| OpenAI Codex (CLI / IDE) | Dossier du skill ou `AGENTS.md` | ✅ Avec accès réseau |
| ChatGPT (chat, mode agent) | Instructions seules ; le navigateur de ChatGPT remplit le formulaire | ⚠️ Pas de script (pas d'internet dans son bac à sable), moins fiable |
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

Ensuite, dans n'importe quel dossier : « Quelles sont les conditions du sas samedi pour sortir de Vauban ? ». Au premier usage, l'agent demande les informations du bateau et crée `~/.vauban-ai/bateau.json`. Rien d'autre à installer.

- Mise à jour : `/plugin marketplace update vauban-ai`, ou `claude plugin update demande-passage@vauban-ai`.
- Désinstallation : `claude plugin uninstall demande-passage@vauban-ai`. `~/.vauban-ai/` est conservé ; le supprimer à la main si besoin.
- Le skill s'appelle `demande-passage:demande-passage` (vérifier avec `/skills`). Il se déclenche tout seul d'après la demande.

### Dans un clone du dépôt (développement)

```bash
git clone https://github.com/chaindatax/vauban-ai.git && cd vauban-ai
claude
```

`npm install && npx playwright install chromium` n'est utile que pour tester le mode `--navigateur`.

Le skill est chargé comme skill de projet : `.claude/skills/demande-passage` est un lien vers le dossier du plugin. Sous Windows, il faut que git crée les liens symboliques (`git config core.symlinks true`). Pour tester le plugin tel qu'il sera installé : `claude --plugin-dir ./plugins/demande-passage`, puis `/reload-plugins` après une modification. Avant de publier : `claude plugin validate .` et `claude plugin validate ./plugins/demande-passage`.

**Publier une nouvelle version** : modifier les fichiers sous `plugins/demande-passage/`, augmenter `version` dans `plugins/demande-passage/.claude-plugin/plugin.json`, fusionner dans `main`. Les utilisateurs la reçoivent à la prochaine mise à jour du catalogue.

### Claude Code sur le web (claude.ai/code)

L'environnement cloud doit autoriser `www.lehavreplaisance.com`, `lehavreplaisance.com` et `cdn.jsdelivr.net` dans son accès réseau. Un environnement « vauban-ai » configuré ainsi existe déjà : le sélectionner au lancement d'une session sur ce dépôt.

## Claude.ai, Claude Desktop, Claude mobile (iPhone, iPad, Android)

Le skill tourne dans le bac à sable d'exécution de code de Claude, sur les serveurs d'Anthropic : il marche donc aussi depuis l'application mobile. Testé le 15/12/2026 depuis un iPhone : Node.js 22 présent, requêtes vers le site du port en 200.

1. **Créer le ZIP** du dossier du skill (il contient déjà le script) :
   ```bash
   cd plugins/demande-passage/skills && zip -r demande-passage.zip demande-passage
   ```
2. **Activer l'exécution de code** : sur claude.ai, **Paramètres → Capacités**.
3. **Autoriser le site du port** dans l'accès réseau du bac à sable (même page, ou réglage de l'administrateur sur un compte d'organisation) : ajouter **`www.lehavreplaisance.com`** à la liste des domaines autorisés.
   - Le nom exact compte : avec `lehavreplaisance.com` seul, le bac à sable répond 403.
   - Éviter l'option « tous les domaines » : une liste courte limite ce qu'une page piégée pourrait faire faire à Claude.
4. **Importer le skill** : **Paramètres → Capacités** (ou **Skills**, selon la version) → **Importer un skill** → le ZIP. Il est ensuite disponible sur tous tes appareils.
5. **Renseigner le bateau** : le bac à sable n'a pas de dossier durable. Créer un **Projet** (par exemple « Bateau ») et mettre dans ses instructions :
   ```
   Mon bateau pour les demandes de passage Le Havre Plaisance :
   nom « Mon Bateau », immatriculation LH 123456, longueur 9,5 m, voilier,
   email moi@example.com, téléphone 06 00 00 00 00.
   ```
   Le skill passe ces informations au script en options. On peut aussi les donner dans la conversation, ou les confier à la mémoire de Claude.
6. **Utiliser** depuis le téléphone, dans ce projet : « Quelles sont les conditions du sas samedi pour sortir de Vauban ? », puis « Fais la demande pour le soir ». Claude montre le résumé et attend ta confirmation avant d'envoyer.

**Limites** : pas d'historique d'une conversation à l'autre (Claude te demande si la demande a déjà été faite), et pas de mode `--navigateur` dans le bac à sable.

## OpenAI Codex (CLI, extension IDE)

Codex lit les fichiers `AGENTS.md` et, dans les versions récentes, les skills au même format `SKILL.md`.

- **Option 1, `AGENTS.md`** : lancer `codex` depuis un clone du dépôt. Le fichier [`AGENTS.md`](../AGENTS.md) renvoie vers le skill.
- **Option 2, skill** : copier le dossier `plugins/demande-passage/skills/demande-passage` dans le répertoire de skills de Codex (`~/.codex/skills/` selon la documentation de ta version). Les chemins n'ont pas à être modifiés : le `SKILL.md` indique d'utiliser le dossier du skill quand `${CLAUDE_SKILL_DIR}` n'est pas remplacé.

Codex tourne par défaut dans un bac à sable sans réseau. Il faut l'autoriser pour ce projet : mode d'approbation qui permet l'accès réseau, ou réglage `network_access` de la sandbox dans `~/.codex/config.toml`, selon la version. Les données sont lues dans `~/.vauban-ai/` : Codex et Claude Code partagent donc le même bateau et le même historique.

## ChatGPT (chat)

L'environnement de code de ChatGPT n'a pas accès à internet : le script ne peut pas y joindre le site du port. Deux possibilités :

- **Mode agent** (navigateur intégré de ChatGPT) : créer un **Projet** ou un **GPT personnalisé** et coller dans ses instructions le contenu du `SKILL.md`, **sans** les commandes du script. Ajouter : « Utilise ton navigateur pour remplir https://www.lehavreplaisance.com/demande-de-passage/ et lire https://www.lehavreplaisance.com/calendrier-des-passages/ ; montre-moi un récapitulatif et attends ma confirmation avant de cliquer sur Envoyer ». Renseigner les infos du bateau dans les instructions ou la mémoire. C'est plus lent et moins fiable que le script, mais il n'y a rien à installer.
- **Connecteur (serveur MCP)** : piste pour plus tard. Les commandes du script seraient exposées comme outils MCP sur un serveur hébergé (une petite fonction serverless suffit, puisqu'il n'y a plus de navigateur).

## Autres agents (Cursor, GitHub Copilot, Gemini CLI, Windsurf, Cline…)

Tout agent capable d'ouvrir un terminal fonctionne de la même façon :

- Dans un clone du dépôt, beaucoup lisent `AGENTS.md` à la racine. Sinon, ajouter une règle projet (`.cursor/rules/…`, `.github/copilot-instructions.md`, `GEMINI.md`…) contenant : « Pour toute demande de passage Le Havre Plaisance, suis `plugins/demande-passage/skills/demande-passage/SKILL.md` ».
- Ceux qui reconnaissent le format Agent Skills : copier le dossier du skill dans leur dossier de skills.
- Vérifier que l'agent a le droit d'accéder au réseau.

## Sécurité et bonnes pratiques

- `~/.vauban-ai/bateau.json` contient ton email et ton téléphone. Ne le colle pas dans un prompt public et ne le copie pas dans un dépôt.
- L'agent ne doit **jamais** utiliser `--envoyer` sans ta confirmation explicite. Cette règle figure dans le skill ; si tu adaptes les instructions pour un autre agent, garde-la.
- Une demande par mouvement. Pas d'envoi en boucle : c'est le formulaire public du port.
- Si le site change (champs renommés, nouvelle protection anti-spam), le script échoue proprement avec un message d'erreur, avant tout envoi si le formulaire n'a plus la forme attendue. Il faut alors mettre à jour `scripts/demande-passage.cjs` ; en attendant, `--navigateur` peut dépanner sur un ordinateur.
