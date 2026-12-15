# Installer le skill dans son agent

Le skill tient en deux parties :

1. **Les instructions** : [`.claude/skills/demande-passage/SKILL.md`](../.claude/skills/demande-passage/SKILL.md). Elles disent à l'agent quand agir, quelles infos demander et qu'il faut une confirmation avant tout envoi. Le fichier suit le format ouvert *Agent Skills* : un dossier contenant un `SKILL.md` avec un en-tête `name` / `description`.
2. **L'outil** : [`scripts/demande-passage.cjs`](../scripts/demande-passage.cjs), un script Node.js + Playwright qui pilote un vrai navigateur sur le site du port. Les commandes `conditions` et `prochains` (conditions du SAS Quinette, lues dans le calendrier des passages) n'utilisent pas de navigateur : Node.js 18+ et l'accès à `www.lehavreplaisance.com` suffisent.

L'agent doit donc pouvoir **lancer une commande** (Node.js) et **accéder à internet**, au minimum à `www.lehavreplaisance.com` et `cdn.jsdelivr.net`. Ce dernier sert la bibliothèque de validation du formulaire ; sans elle, le formulaire ne fonctionne pas.

| Agent | Méthode | Niveau |
|---|---|---|
| Claude Code (terminal, desktop, web) | Skill natif, rien à faire dans le dépôt | ✅ Recommandé |
| Claude.ai / Claude Desktop (chat) | Import du skill en ZIP | ⚠️ Dépend de l'accès réseau du bac à sable |
| OpenAI Codex (CLI / IDE) | Skill ou `AGENTS.md` | ✅ Fonctionne avec un accès réseau |
| ChatGPT (chat, mode agent) | Instructions seules, le navigateur de ChatGPT remplit le formulaire | ⚠️ Pas de script, moins fiable |
| Cursor, Copilot, Gemini CLI, autres | `AGENTS.md` ou copie du dossier skill | ✅ Si l'agent a un terminal |

## Prérequis communs (agents qui lancent le script)

```bash
git clone https://github.com/chaindatax/vauban-ai.git
cd vauban-ai
npm install
npx playwright install chromium
cp data/bateau.example.json data/bateau.json   # ou laisser l'agent le créer au premier usage
```

Test rapide, sans rien envoyer :

```bash
node scripts/demande-passage.cjs passages --destination 2 --date AAAA-MM-JJ
```

---

## Claude Code

### Dans ce dépôt (le plus simple)

Le skill est déjà dans `.claude/skills/demande-passage/`. Claude Code le charge automatiquement dès qu'il est lancé depuis le dossier du dépôt :

```bash
cd vauban-ai
claude
> Demande un passage pour rentrer à Vauban samedi soir
```

Vérifier qu'il est bien chargé : taper `/skills`, ou demander « quels skills as-tu ? ».

### Depuis n'importe quel dossier (skill personnel)

Copier le dossier dans les skills utilisateur et indiquer où se trouve le script :

```bash
mkdir -p ~/.claude/skills
cp -r .claude/skills/demande-passage ~/.claude/skills/
```

Dans `~/.claude/skills/demande-passage/SKILL.md`, remplacer la phrase « Lancer depuis la racine du dépôt » par le chemin absolu du clone, par exemple `cd ~/vauban-ai && node scripts/...`.

### Claude Code sur le web (claude.ai/code)

L'environnement cloud doit autoriser `www.lehavreplaisance.com`, `lehavreplaisance.com` et `cdn.jsdelivr.net` dans son accès réseau. Un environnement « vauban-ai » configuré ainsi existe déjà. Il faut le sélectionner au lancement d'une session sur ce dépôt.

## Claude.ai / Claude Desktop (chat)

1. Zipper le dossier du skill **avec le script** :
   ```bash
   mkdir -p /tmp/skill/demande-passage
   cp .claude/skills/demande-passage/SKILL.md /tmp/skill/demande-passage/
   cp -r scripts data/bateau.example.json package.json /tmp/skill/demande-passage/
   (cd /tmp/skill && zip -r demande-passage.zip demande-passage)
   ```
   Dans la copie du `SKILL.md`, adapter les chemins : `scripts/…` et `data/…` deviennent relatifs au dossier du skill.
2. Dans Claude : **Paramètres → Capacités** (ou **Skills**, selon la version). Activer l'exécution de code, puis **Importer un skill** et choisir le ZIP.
3. **Limite** : le code tourne dans un bac à sable dont l'accès internet est restreint. Sur un compte d'organisation, un administrateur peut autoriser des domaines supplémentaires ; à défaut, le script ne pourra pas joindre le site. Dans ce cas, utiliser Claude Code, ou Claude Desktop avec l'extension **Claude in Chrome** : Claude remplit alors le formulaire dans ton propre navigateur en suivant les instructions du `SKILL.md`.

## OpenAI Codex (CLI, extension IDE)

Codex lit les fichiers `AGENTS.md` et, dans les versions récentes, les skills au même format `SKILL.md`.

- **Option 1, `AGENTS.md`** : le dépôt contient un [`AGENTS.md`](../AGENTS.md) qui renvoie vers le skill. Il suffit de lancer `codex` depuis le dossier du dépôt.
- **Option 2, skill** : copier le dossier dans le répertoire de skills de Codex (`~/.codex/skills/` selon la documentation de ta version) et adapter les chemins comme pour Claude.

Codex tourne par défaut dans un bac à sable sans réseau. Il faut l'autoriser pour ce projet : mode d'approbation permettant l'accès réseau, ou réglage `network_access` de la sandbox dans `~/.codex/config.toml`, selon la version.

## ChatGPT (chat)

ChatGPT ne lance pas de script local sur ton ordinateur. Deux possibilités :

- **Mode agent** (navigateur intégré de ChatGPT) : créer un **Projet** ou un **GPT personnalisé** et coller dans ses instructions le contenu du `SKILL.md`, **sans** la partie « commandes du script ». Ajouter : « Utilise ton navigateur pour remplir https://www.lehavreplaisance.com/demande-de-passage/ ; montre-moi un récapitulatif et attends ma confirmation avant de cliquer sur Envoyer ». Renseigner les infos du bateau dans les instructions ou la mémoire.
  - C'est plus lent et moins fiable que le script, mais il n'y a rien à installer.
- **GPT avec « Actions »** : cela exige d'exposer le script derrière une API HTTP hébergée. Ce n'est pas fourni ici et ce n'est pas recommandé pour un usage personnel.

## Autres agents (Cursor, GitHub Copilot, Gemini CLI, Windsurf, Cline…)

Tout agent capable d'ouvrir un terminal dans le dépôt fonctionne de la même façon :

- Beaucoup lisent `AGENTS.md` à la racine (déjà présent). Sinon, ajouter une règle projet (`.cursor/rules/…`, `.github/copilot-instructions.md`, `GEMINI.md`…) contenant : « Pour toute demande de passage Le Havre Plaisance, suis `.claude/skills/demande-passage/SKILL.md` ».
- Certains reconnaissent directement le format Agent Skills : copier le dossier `demande-passage` dans leur dossier de skills.
- Vérifier que l'agent a le droit d'accéder au réseau.

## Sécurité et bonnes pratiques

- `data/bateau.json` contient ton email et ton téléphone : il est ignoré par git. Ne le colle pas dans un prompt public et ne le commite pas.
- L'agent ne doit **jamais** utiliser `--envoyer` sans ta confirmation explicite. Cette règle figure dans le skill, mais si tu adaptes les instructions pour un autre agent, garde-la.
- Une demande par mouvement. Pas d'envoi en boucle : c'est le formulaire public du port.
- Si le site change (champs renommés, nouvelle protection anti-spam), le script échouera proprement avec un message d'erreur ; il faudra alors mettre à jour les sélecteurs dans `scripts/demande-passage.cjs`.
