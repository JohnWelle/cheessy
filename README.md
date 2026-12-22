# Cheessy

A personal chess study app for replaying, reviewing and annotating games.

## Development setup

### Requirements

- Node.js 22.x (LTS)
- npm (included with Node.js)

### Run locally

Clone the repository, then from its root:

    npm install
    npm run dev

Open the local URL printed by Vite (normally http://localhost:5173).

To verify a production build:

    npm run build
    npm run preview

The local Vite development server runs the frontend only; it does not emulate Vercel API routes. The UI therefore falls back to bundled sample games when the game API is unavailable. Real imports and persistent storage run in Vercel Functions.

## Vercel configuration

The project uses a public Vercel Blob store connected to the Vercel project. Vercel Functions access it through Vercel OIDC; no Blob token is required when the project connection supplies OIDC credentials.

Configure these environment variables in the Vercel project:

- CHESSCOM_USERNAME: Chess.com username whose public games are imported.
- IMPORT_SECRET: long random secret required as a Bearer token by POST /api/import.
- DOODLES_GITHUB_TOKEN: GitHub token with Contents read/write access to the private `JohnWelle/cheessy-doodles` repository. Used only by the server-side diagnostics endpoint.

The diagnostics endpoint also maintains a shared active-game registry in the existing Vercel Blob store. It admits at most five distinct game IDs globally; a game lease expires after two minutes without diagnostic activity. The Observer UI applies the same five-session limit within each tab, while the server enforces the global limit across tabs and clients. Rejected game IDs are reported in the Observer UI rather than silently evicting an existing session.

Redeploy after changing environment variables.

## Game API

Game records are stored as canonical JSON in the public Blob object games.json. The game records are already public Chess.com data, so the Blob object is public as well. Writes still require the Vercel function's server-side credentials; the import endpoint is separately protected by IMPORT_SECRET.

- GET /api/games: list and filter imported games.
- GET /api/games/:id: retrieve one game, including its PGN.
- POST /api/import: fetch, normalize and save Chess.com games. Requires Authorization: Bearer <IMPORT_SECRET>.

A successful import returns fetched, normalized, saved and skipped counts.

Annotation persistence and authentication for annotation routes are not implemented yet.

## Deployment

Vercel is connected to this GitHub repository:

- main is the production branch.
- Pull requests and other branches receive Vercel preview deployments.

The GitHub Actions workflow runs the TypeScript/Vite production build and tests for pull requests.
