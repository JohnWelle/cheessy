# Cheessy

A personal chess study app for replaying, reviewing and annotating games.

## Development setup

### Requirements

- Node.js 22.x (LTS)
- npm (included with Node.js)

### Run locally

Clone the repository, then from its root:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173).

To verify a production build:

```sh
npm run build
npm run preview
```

The current development server runs the Vite frontend only; it does not emulate Vercel API routes. The game-storage adapter is not implemented yet, so the app uses its bundled sample games when the game API is unavailable. Importing games and saving annotations are not functional yet. No environment variables are required to run the demo UI.

## Deployment

Vercel is connected to this GitHub repository:

- `main` is the production branch.
- Pull requests and other branches receive Vercel preview deployments.

The GitHub Actions workflow runs the TypeScript/Vite production build for pull requests and pushes to `main`.

## Current scope

The repository contains the initial React/TypeScript UI, chess replay components, API route scaffolding and a Chess.com importer. Persistent storage and end-to-end import/annotation flows are still to be implemented.
