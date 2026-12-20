# thrifty-camel web

The web app for thrifty-camel, built with Next.js (App Router, TypeScript) and Tailwind CSS.
It works on computers and phones: a sidebar and top bar on wide screens, a bottom tab bar with a
big + button on phones. All the data comes from the Rust backend in the folder above this one.

## Run it

1. Start the backend first (see `../README.md`). It listens on http://localhost:3000.
2. In this folder:

   ```
   npm install
   cp .env.example .env.local     # set API_BASE_URL if the backend runs somewhere else
   npm run dev
   ```

3. Open http://localhost:3001, create an account and add a vehicle.

`npm run build` then `npm start` runs the production build, also on port 3001.

To see the super admin pages, make your account super admin with the SQL line in `../README.md`,
then log out and log in again (the role travels inside the log-in token).

## How it talks to the backend

The browser never holds the token. Log-in and sign-up go to this app's own
`/api/session/login` and `/api/session/signup`, which call the backend and keep the token in an
httpOnly cookie that page scripts can't read. Every data call from a page goes to
`/api/backend/<path>`, which adds `Authorization: Bearer <token>` and forwards it to the backend's
`/api/<path>`. Calls that change data are only accepted from this site's own pages.
`src/proxy.ts` sends anyone without the cookie to the log-in page; the backend still checks the
token on every request.

`API_BASE_URL` is only read on the server, so the backend's address is never sent to browsers,
and the backend's open CORS setting isn't needed for this app.

## Pages

| Page | What it shows |
|---|---|
| `/` | Landing page |
| `/signup`, `/login` | Create an account, log in |
| `/dashboard` | Six totals for the date range, monthly cost, odometer, due next, fuel economy |
| `/logs` | Fuel, daily trips and service tabs, each with add, edit and delete |
| `/reminders` | Km reminders for oil, alignment, filters, tune-up, brakes, tyres |
| `/reports` | Totals for any dates, one vehicle or all |
| `/prices` | Fuel prices by date (the super admin adds and edits them) |
| `/vehicles` | Add, rename and delete vehicles |
| `/photos` | Notebook photo import (placeholder for now) |
| `/admin` | Super admin counts across all accounts |

The vehicle picker, the date range (This month, Last month, Last 30 days, All time) and the
+ Add entry button sit in the top bar and apply to every page.

## Files

```
src/proxy.ts                      redirects for pages that need a log-in
src/app/api/session/*             log in, sign up, log out (sets or clears the cookie)
src/app/api/backend/[...path]     forwards data calls to the Rust API with the token
src/app/(app)/*                   the signed-in pages, sharing one layout
src/components/app-context.tsx    the signed-in user, vehicles, picked vehicle and date range
src/components/app-shell.tsx      sidebar, top bar, phone tab bar
src/components/entry-dialog.tsx   add or edit a fuel fill, trip day or service
src/lib/api.ts                    fetch helper for the pages
src/lib/types.ts                  the backend's JSON shapes
```
