# Gubate

Website for the paintings of Gülçin Balta Tezcan.

- `web/`: the site and the admin panel (React + Vite). Admin lives at `/#/yonetim`.
- `api/`: the API (Hono). Stores one JSON document and the images.
- `vercel.json`: deploys both as one Vercel project (Vercel Services).

## Run locally

Needs Node 22.9 or newer and pnpm.

```sh
cp api/.env.example api/.env   # then fill in ADMIN_PASSWORD and SESSION_SECRET
pnpm run deps                  # installs api/ and web/ dependencies
pnpm run dev                   # api on :3001, site on :5173
```

Locally the data is written to `api/.data/` (ignored by git). Until the first save from the
admin panel, the site shows the seed data in `api/src/seed.ts`.

## Deploy to Vercel

1. Import the repository in Vercel.
2. Storage > Create > Blob, access **Public**, and connect it to the project.
3. Set `ADMIN_PASSWORD` (8+ characters) and `SESSION_SECRET` (32+ random characters) in the
   project's environment variables.
4. Deploy.

With a Blob store connected, the API keeps the site document and the images there. Nothing else is
stored anywhere, so a backup is a copy of that store.

Every save writes the document twice: to `data/site.json`, which visitors read, and to a new numbered
file under `data/rev/` (`site-00000042.json`). A file overwritten in place can be served stale for up
to a minute, so the admin panel starts from the number in `data/site.json` and asks for the following
numbers by name until one is missing. The last 60 numbered files are kept and double as backups.

This is built around the Blob allowance. Uploading and listing are "advanced operations" (2,000 a
month on the Hobby plan); looking a file up by name is not. Nothing in the API lists the store. A save
costs 2 advanced operations and a new painting 5 (three image sizes, then one save).

Prices are for the admin panel only. The API leaves them out of what visitors get, and because the
Blob store is public they are also kept out of the stored paintings: the document holds them
encrypted (`api/src/sealed.ts`) under a key made from `SESSION_SECRET`. **Changing `SESSION_SECRET`
makes the stored prices unreadable**, so note them down first if you ever need to change it.

## Data model

`api/src/types.ts` defines the document. `web/src/types.ts` is a copy: change both together.

Each painting carries three colours (`palette`: ground, accent 1, accent 2). They drive the ink-wash
background and are suggested automatically at upload (`web/src/ink/palette.ts`), then editable.
