# Chart Studio frontend

The page of [Animated Chart Studio](../README.md): a React app with a chart studio, a statistical
summary, XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR workspaces, the account pages, and the pages of saved work. It talks to the [backend](../backend/README.md) for reading files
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
  App.tsx        the frame of every page (the header and the footer) and the list of pages
  api.ts         the calls to the backend and the shapes of its answers
  store.ts       the table loaded in the chart tab, and the saved chart opened there (Zustand)
  auth/          accounts: the calls (api.ts), the signed-in user (store.ts), error texts, safe redirects
  access/        plans: the calls (api.ts), what the user may use (store.ts), prices and periods (format.ts)
  payments/      buying: the calls for buyers and admins (api.ts) and the error texts (errors.ts)
  admin/         the admin pages: their calls (api.ts), error texts, and audit log texts
  projects/      saved work: the calls (api.ts), opening saved work (saved.ts), turning saved
                 settings back into each tool's state (restore.ts), error texts and sizes
  legal/         the texts of the terms, privacy and refund pages, in English and Persian
  site/          the seller's details and the refund period from the server (api.ts)
  pages/         one component per address: the studio, sign in, sign up, forgotten and new
                 password, email confirmation, the account page, the pricing page, the payment
                 page (/payments/:id), the projects (/projects) and a project (/projects/:id),
                 and the admin pages: payments, accounts, an account, plans and prices, and the
                 audit log (/admin/...); the terms, privacy and refund pages (/terms, /privacy,
                 /refunds) and the contact page (/contact), in LegalPage.tsx
  chart/         functions that turn data and settings into a chart: options, colour ranges,
                 magnifier, XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR charts, export
  components/    the parts of the page: the workspace every spectrum tool runs in, with its
                 controls (spectrum/), chart studio, summary panel, data table, upload panel,
                 ribbon, XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR workspaces and results, the save button (SaveWork), the
                 usage meter, the pieces of the project pages, and the footer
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
  `/reset-password` are opened from links in emails; `/projects` and `/projects/:id` are the saved
  work. nginx (and the dev server) send every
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
- **Saving**: each tool has a **Save** button (`components/SaveWork.tsx`). The first save asks
  for the project and a name, saves the file (once per project) and then the analysis with its
  settings and result; later saves write over it. What a tool saves is built by
  `projects/restore.ts` (`xrdSettings`, `ramanSettings`, `ftirSettings`, `chartSettings`) and read back by the
  matching `restore...` functions, which check every field, so an old save still opens.
- **Opening saved work** goes through the studio's address: `/?open=<analysis>` or
  `/?file=<file>&tool=<tool>`. The studio downloads the saved file, reads it again like a new
  upload, opens the tool's tab and restores the settings and the result (without running the
  analysis again), then clears the address. A tool's workspace takes the opened work as its
  `opened` prop and starts again from it.
- **Admin pages** live under `/admin`, inside `components/AdminLayout.tsx`, which lets only admins
  in and shows a tab for each part. Each change on them answers with the changed account or plan,
  so the page shows the server's own state.
- **Content-Security-Policy**: in Docker, nginx sends the page a policy that allows only the
  site's own scripts, styles, fonts and server (`security-headers.conf`). So no inline
  `<script>`, no files from a CDN and no calls to other sites: anything like that needs the policy
  changed first.
- **Errors from the API** are shown with the page's own texts (`auth/errors.ts`,
  `payments/errors.ts`, `projects/errors.ts`), since the server's messages are in English only.
  The saved-work endpoints send a `code` with each refusal, which `ApiError.code` carries.

## Tests

`npm test` runs every `*.test.ts` and `*.test.tsx` file next to the code it tests.

- Functions in `src/chart/` are tested directly. Some tests draw the chart with the real library
  as an SVG string, so a chart that cannot be drawn fails in the tests and not on the page.
- Components are tested with Testing Library. The chart itself is replaced by a stand-in there,
  because the test browser has no canvas.
- The backend is not needed: its answers are stubbed. `src/test-utils.tsx` has the helpers:
  `stubApi` answers requests by method and path, `sentBody` and `sentForm` give what a request
  sent, `renderPage` shows one page at an address and reports where it sent the user, and
  `renderApp` shows the whole app.

## Adding a spectrum tool

Each spectrum type has a tab in the ribbon. A tab that is not built yet shows a "coming soon"
panel with a link to its roadmap issue.

Every tool runs in the same workspace, `components/spectrum/SpectrumWorkspace.tsx`: reading the
file, choosing its columns, checking the data, analysing, identifying, saving and opening again
are done there once ([ADR 0008](../docs/adr/0008-shared-spectrum-engine.md)). A tool describes
only what is its own, as `components/RamanWorkspace.tsx` does:

1. In `src/spectra/tabs.ts`, set the `issue` of the tab to `null`. A paid tool then shows a lock
   for users whose plan does not include it, by itself.
2. Write its `SpectrumTool`: its id, colour and texts, its column checks (`src/chart/...Data.ts`),
   how to read its settings (`src/chart/...Options.ts`), its calls to the API (`api.ts`), its
   ribbon groups as a `Settings` component built from `FieldInputs` and `ChoiceButtons`, and its
   `Results` panel. Export a workspace that wraps it, and show it in `pages/StudioPage.tsx` when
   its tab is chosen.

   Two parts are optional. A tool that names its findings in the analysis itself, as FTIR names
   functional groups, leaves out `identify` and `readTolerance`; the workspace then makes no
   second call. A tool can give `guessChoices`, which sets its choices from a newly read file:
   FTIR guesses whether the intensity is transmittance or absorbance from the column.
3. Put its texts in `src/i18n/`, in both languages.
4. Let its work be saved: add its code to `SAVABLE_TOOLS` in `projects/api.ts`, and its
   `...Settings` and `restore...` functions to `projects/restore.ts`; the tool description
   points to them.

## In Docker

`Dockerfile` builds the page with Node and serves `dist/` with nginx on port 8080. Its base images
come from Docker Hub, or from the mirror named by the build argument `REGISTRY`, which
`docker compose` takes from `DOCKER_REGISTRY` in `.env` (see the main README). `nginx.conf`
passes `/api`, `/health`, `/docs` and `/openapi.json` on to the backend service, and includes
`security-headers.conf` in each place that serves the page. Start both parts
with `docker compose up --build` in the folder above.
