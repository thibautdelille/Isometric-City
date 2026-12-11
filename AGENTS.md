# Instructions for coding agents

These apply to any agent working in this repo (Claude Code, Cursor, Codex…). They're Rodin's rules, for a game.

## Keep the docs current

The docs are part of the change. When a change adds, removes or alters something a player sees or does, update the docs in the same change, without being asked:

1. **`docs/city.md`**, the player's guide: what they see and what it does, not how the code does it.
2. **`README.md`** only when running it changed, or for a headline feature. It stays a short overview that links to the docs.
3. **`docs/architecture.md`** when you add a file, a vendored library or a script, or change what a model field means.

In your summary of the change, say which docs you updated, or why none needed it.

## Rules for the code

- **No build step.** Plain DOM in `public/app.js`; three.js and cannon-es are vendored ES modules in `public/vendor/`. No bundler, no framework.
- **Few dependencies.** Node's standard library; nothing to `npm install`.
- **Local and safe.**
  - The server listens on 127.0.0.1 only and checks the Host header. It only serves files. Hosted (city.tibo.dev), it listens wider only for the names in `PUBLIC_HOSTS`.
  - The game keeps its state in the browser's localStorage, under `isocity.*`.
  - Destructive actions take a second click to confirm (New world).
- **The City's copied files stay unchanged.** Everything in `public/city/` is copied from Rodin (see `docs/architecture.md`). Use its options, or wrap it from `app.js` and `world.js`. To take a newer City, copy Rodin's committed `public/city/` over it whole and note the commit in `docs/architecture.md`.
- **Match the code around you.** Each file starts with a comment on what it's for; comments say why.

## Check before you finish

- `node --check` every JavaScript file you changed.
- Run it (`npm start`, port 5180) and look at what you changed, with the console open.
- Never commit secrets or personal data: tokens, keys, `.env` files, real email addresses, a user's own paths, or `public/tokens.css`. Read the staged diff before committing.
- Commit messages: the area first, then what changed, in the present tense ("City: curve the roads round their corners", "Cards: build a garage from its spot"). The body says what players will see, and why.
