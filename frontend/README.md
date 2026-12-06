# Chart Studio frontend

The page of [Animated Chart Studio](../README.md): a React app with a chart studio, a statistical
summary, XRD and Raman workspaces, and the account pages. It talks to the [backend](../backend/README.md) for reading files
and for the analysis.

## Run it

You need Node 26, and the backend running on http://localhost:8000.

~~~bash
npm ci
npm run dev
~~~

The page is on http://localhost:5173. The dev server passes `/api` and `/health` on to the
backend, so the page and the API share one address, as they do in Docker. It keeps the page's
address in the request, so the backend accepts it as coming from its own site.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the dev server with live reload. |
| `npm run build` | Checks the types and builds the page into `dist/`. |
| `npm run preview` | Serves the built page, to try it before a release. |
| `npm run lint` | Checks the code with oxlint. |
| `npm test` | Runs the tests once with Vitest. |

## Layout

~~~text
src/
  main.tsx       starts the app inside the router
  App.tsx        the frame of every page (the header) and the list of pages
  api.ts         the calls to the backend and the shapes of its answers
  store.ts       the loaded table (Zustand)
  auth/          accounts: the calls (api.ts), the signed-in user (store.ts), error texts, safe redirects
  access/        plans: the calls (api.ts), what the user may use (store.ts), prices and periods (format.ts)
  payments/      buying: the calls for buyers and admins (api.ts) and the error texts (errors.ts)
  pages/         one component per address: the studio, sign in, sign up, forgotten and new
                 password, email confirmation, the account page, the pricing page, the payment
                 page (/payments/:id) and the admin page of payments (/admin/payments)
  chart/         functions that turn data and settings into a chart: options, colour ranges,
                 magnifier, XRD and Raman charts, export
  components/    the parts of the page: chart studio, summary panel, data table, upload panel,
                 ribbon, XRD and Raman workspaces and results
  i18n/          the texts, in English and Persian
  spectra/       the list of spectrum tabs
~~~

## How it is put together

- **Charts** are drawn with Apache ECharts. Everything a chart shows is worked out by plain
  functions in `src/chart/` that return an option object. The components only hand that object to
  the chart. This keeps the logic testable without a browser.
- **Only the needed parts of ECharts** are loaded, in `src/chart/echartsSetup.ts`. The export code
  is loaded when the first export is asked for.
- **Texts** live in `src/i18n/`. Every text has an English and a Persian version; add both. In
  Persian the page runs right to left, so use the Tailwind classes that follow the direction
  (`ms-`, `me-`, `ps-`, `pe-`, `text-start`) instead of left and right.
- **Themes**: the dark theme is the class `dark` on the page. Charts are drawn again with the
  matching ECharts theme when it changes.
- **State**: the loaded table is in a small Zustand store, and so is the signed-in user
  (`auth/store.ts`, asked for once when the page opens). The settings of a chart stay in the
  component that owns them.
- **Pages** have their own addresses, with React Router: `/` is the studio; `/signin`,
  `/signup`, `/forgot-password` and `/account` are the account pages; `/verify-email` and
  `/reset-password` are opened from links in emails. nginx (and the dev server) send every
  address to `index.html`, so a link straight to a page works.
- **Paid tools**: `access/store.ts` asks `/api/v1/access` what the user may use, again whenever
  someone signs in or out. A built tool that is not included gets a lock on its tab and the
  `LockedTool` panel instead of its workspace. This is only for the page: the server checks every
  paid request itself. Prices are shown in tomans; tools not built yet are marked "coming soon"
  on the pricing page.
- **Buying**: the pricing page's "Buy" opens a card transfer and goes to its page, which shows
  the exact amount (tomans and rials), the card with copy buttons, and "I have paid". A waiting
  payment is asked for again every 20 seconds, so the confirmation shows by itself. Admins get an
  "Admin" button and `/admin/payments`, where a payment is found by the amount on the bank's
  message (Persian digits and separators are understood) and confirmed.
- **Errors from the API** are shown with the page's own texts (`auth/errors.ts`), since the
  server's messages are in English only.

## Tests

`npm test` runs every `*.test.ts` and `*.test.tsx` file next to the code it tests.

- Functions in `src/chart/` are tested directly. Some tests draw the chart with the real library
  as an SVG string, so a chart that cannot be drawn fails in the tests and not on the page.
- Components are tested with Testing Library. The chart itself is replaced by a stand-in there,
  because the test browser has no canvas.
- The backend is not needed: its answers are stubbed. `src/test-utils.tsx` has the helpers:
  `stubApi` answers requests by method and path, `renderPage` shows one page at an address and
  reports where it sent the user, and `renderApp` shows the whole app.

## Adding a spectrum tool

Each spectrum type has a tab in the ribbon. A tab that is not built yet shows a "coming soon"
panel with a link to its roadmap issue.

1. In `src/spectra/tabs.ts`, set the `issue` of the tab to `null`. A paid tool then shows a lock
   for users whose plan does not include it, by itself.
2. Build its workspace as a component, like `components/RamanWorkspace.tsx`, and show it in
   `App.tsx` when its tab is chosen.
3. Put its chart logic in `src/chart/` and its texts in `src/i18n/`, in both languages.

## In Docker

`Dockerfile` builds the page with Node and serves `dist/` with nginx on port 8080. `nginx.conf`
passes `/api`, `/health`, `/docs` and `/openapi.json` on to the backend service. Start both parts
with `docker compose up --build` in the folder above.
