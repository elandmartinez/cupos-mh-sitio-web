# Cupos Sitio Web — Project Documentation

> **Status:** work in progress · **Last documented:** 2026-12-13 · **Covers commit:** `f36b6a1` + the repository-layer, dashboard-sections, UXonFly design-system, reusable-primitives (`Button`, `CollapsibleCard`, `AddPurchaseModal`), motion (presence + fold hooks), product-card / product-detail-dialog passes, the `PROMPT-02` hardening pass (env guard, untracked artifacts, `404.astro`, `check`/`test` scripts), the **design-system primitives pass** (a `src/components/ui/` barrel, `Skeleton*` loading placeholders, lazily-loaded dialogs) and the **ES/EN i18n pass** (i18next singleton, locale files, `LanguageSwitch`, locale-aware formatters) — the last two are **in the working tree on top of `aab7385`, not yet committed**; plus the **AI-tooling cleanup** (removed `.claude/`/`.cline/`, relocated `.cursor/agents/` → `.agents/agents/`, deleted `uxonfly.md`); plus the **payment-totals pass** (no DB trigger — totals computed in `src/helpers/purchaseTotals.ts` and written via `clientsPurchasesRepository.updateTotals`), the **sales-row edit** navigation and the **first-name / social-media** fields; and the **roles pass** (DB + frontend: `profiles`, `clients_purchases.profile_id`, the polymorphic `purchases_payments` link, `custom_articles_orders` / `articles_orders_payment_track` with their CRUD, the `role`-branching `dashboardApp`, and the read-only `CustomerDashboard`); and the **admin tab-nav pass** (a `role="tablist"` two-tab strip — "Mis productos" / "Mis pedidos" — splitting products + their purchases from custom article orders); and the **custom-article image pass** (a `handmade-article-images` bucket, `customArticleImagesRepository` / `useCustomArticleImages` / `CustomArticleImage`, and an image field in the create/edit modal); and the **custom-order payment simplification** (binary paid flag + agreed price defaulting to 1000 — no small payments or extra charges for custom orders, with `status` / `extra_charges_total` / `client_gave_starter_payment` soft-retired); plus the **customer suggested-products carousel** (a read-only strip of the catalogue's products — image + name cards with side arrows and a green "Adquirir con un asesor" CTA, customers only)
>
> **2026-12-13 — Monster High design refresh** (on `feat/design-refresh-monster-high`):
> lucide icons replace the PNG/glyph icons, violet elevation tokens, shipping tracker
> as an ordered list, key figures, payment confirmation and new card copy. Details in
> `CHANGELOG.md`; the visual contract is `DESIGN.md`.
>
> **2026-12-13 — Admin filters** (on `feat/admin-filters-sales-tabs`): the
> "Mis productos" tab has two sub-tabs, "Productos" and "Productos vendidos"
> (`?view=sold`), which replace its two collapsible sections (`SalesSection` lives
> in the second). `filtersPanel.tsx` + `helpers/listFilters.ts` filter sold
> products and custom orders client-side; this supersedes older descriptions below.
>
> This document describes the project as it exists today: what it does, how it is
> wired together, and what is still rough. Keep it updated as the app grows.

---

## 1. What this project is

An **internal admin web app for managing "cupos"** (order slots/reservations) for a
small reseller business, branded with a *Monster High* theme. It is **not** a public
storefront — everything sits behind a Supabase email/password login. It now serves
**two roles** — `admin` (the current dashboard) and `customer` (a read-only
"my purchases" view) — resolved from `profiles.role` and enforced by RLS (see §9).

The app lets a signed-in operator manage three related things:

| Concept | Spanish UI label | Meaning |
| :-- | :-- | :-- |
| **Product** | Producto | A catalog item / "cupo" being sold (name, description, value, release date, image). |
| **Client purchase** | Compra | A client reserving one product, with an agreed fee and a running paid total. |
| **Payment** | Pago | Money received against a purchase. An **extra fee** (fine / multa) is money owed, stored in its own table. |

The UI ships in **Spanish and English** (ES/EN), chosen at runtime by
`LanguageSwitch` and remembered in `localStorage['cupos.lang']`. Spanish is the
static default — the HTML is built in Spanish, and English arrives with the island
bundle (§8).

## 2. Tech stack

| Layer | Choice | Notes |
| :-- | :-- | :-- |
| Framework | **Astro 7** | Static-first, file-based routing. |
| UI islands | **React 19** | via `@astrojs/react` (JSX runtime `react-jsx`). |
| Language | **TypeScript** | `astro/tsconfigs/strict`. |
| Backend / BaaS | **Supabase** | Auth, Postgres (data + trigger logic), Storage (product images). |
| i18n | **i18next + react-i18next** | ES/EN, resources bundled (no fetch), choice in `localStorage['cupos.lang']`, static default `es`. See §8. |
| Deploy target | **Vercel** | via `@astrojs/vercel` adapter (`.vercel/` present). |
| Styling | **Plain CSS** | Hand-written CSS files + CSS custom properties (no Tailwind). The design system is documented in `DESIGN.md`. |
| Icons | **lucide-react** | The only icon set; bundled into the islands (no network). `emptyState.tsx` keeps its own illustrations. |
| Typography | **Outfit** (Google Fonts) | One family for the whole app, loaded in `Layout.astro` with `display=swap` plus a system fallback stack (degrades gracefully offline). |
| Runtime | **Node ≥ 22.12.0** | enforced by `engines` in `package.json`. |

> Quality gates are wired: `npx tsc --noEmit`, `npm run check` (`astro check`) and
> `npm test` (Vitest) all pass — see [§13](#13-current-status--validation).

## 3. Requirements

- **Node.js ≥ 22.12.0** and npm (per `package.json#engines`).
- A **Supabase project** with the schema and storage bucket described in
  [§9 Data model](#9-data-model).
- A `.env` file (see below).

## 4. Environment variables

Astro exposes any variable prefixed with `PUBLIC_` to the browser. The app reads
exactly two (`src/lib/supabase.ts` and `src/hooks/useProducts.ts`):

```dotenv
# .env
PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
PUBLIC_SUPABASE_KEY=<publishable / anon key>
```

If either is missing, `src/lib/supabase.ts` **names the missing variable** and fails
loudly in two places: it writes a readable Spanish `role="alert"` banner into `#main`
when a document exists (so a misconfigured bundle shows a sentence a human can act on
instead of a blank page), then throws at module load so the build fails too.

> [!IMPORTANT]
> **`.env` is untracked and must stay that way** (`git rm --cached .env` has been
> run; it is in `.gitignore`). The file still exists on local disk. Only the
> *publishable/anon* key belongs in it — **never the Supabase `service_role` key.**
> Because `PUBLIC_*` values are inlined at **build time**, `PUBLIC_SUPABASE_URL` and
> `PUBLIC_SUPABASE_KEY` must be set on the **Vercel project** (Production *and*
> Preview) **before the first deploy**, or the build fails with the guard message
> above. `.env.template` lists the two names with no values.

The ES/EN pass added **no `PUBLIC_*` variable**: both locale files are bundled
modules, so the language choice is runtime state, not build-time config. Nothing
about the deploy shape or the secret surface changed.

## 5. Getting started

```sh
npm install          # install dependencies
npm run dev          # Astro dev server at http://localhost:4321
npm run build        # production build into ./dist (+ .vercel/output)
npm run preview      # serve the built output locally
npm run check        # astro check (type/diagnostic gate)
npm test             # vitest run (unit tests)
npm run test:watch   # vitest in watch mode
npm run astro -- --help
```

This repo's `AGENTS.md` asks agents to run the dev server in the background instead
of blocking a terminal:

```sh
astro dev --background     # start detached
astro dev status           # is it up?
astro dev logs             # tail its output
astro dev stop             # stop it
```

A clean `npm run build` currently succeeds and emits three static pages
(`/index.html`, `/dashboard/index.html` and `404.html`).

Unit tests live next to the code as `src/**/*.test.ts` and run with `npm test`;
`vitest.config.ts` at the repo root sets the `node` environment and the include glob.

## 6. Project structure

```text
cupos-sitio-web/
├── astro.config.mjs        # React integration + Vercel adapter + devToolbar disabled
├── tsconfig.json           # extends astro/tsconfigs/strict, jsx: react-jsx
├── .env                    # PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_KEY (⚠ tracked)
├── .env.template           # names of the two PUBLIC_SUPABASE_* vars, no values
├── vitest.config.ts         # Vitest config: node env, src/**/*.test.ts
├── AGENTS.md               # agent/contributor instructions
├── DESIGN.md               # design system: tokens, components, states, a11y (see §10.5)
├── prompts/                # prompt chain: PROMPT-NN-NAME.md (01 = baseline, 02 = known issues)
├── kill-criteria.md        # blank business-facing scaffold, to be filled in
├── public/                 # served as-is at the site root
│   ├── monster-high-logo.png        # original artwork (1254x1254), not loaded by the app
│   ├── monster-high-logo-192.webp   # used by loginModal.tsx and both dashboards
│   ├── monster-high-background.jpg  # not used by the app
│   ├── favicon.ico / favicon.svg
└── src/
    ├── pages/              # routes (Astro)
    │   ├── index.astro         # "/"          → LoginModal
    │   ├── dashboard.astro     # "/dashboard" → DashboardApp
    │   └── 404.astro           # unknown URLs → static "No encontramos esta página"
    ├── layouts/
    │   └── Layout.astro     # <html> shell, imports theme.css
    ├── components/          # React islands (all default exports)
    │   ├── loginModal.tsx   # email/password sign-in form
    │   ├── dashboardApp.tsx # composes AuthProvider → AuthGuard → Dashboard
    │   ├── authGuard.tsx    # client-side redirect gate
    │   ├── dashboard.tsx    # top bar + two-tab nav (Mis productos / Mis pedidos) + product CRUD/modals
    │   ├── productDetailModal.tsx # what tapping a product card opens: read view + Compras/Editar/Eliminar
    │   ├── button.tsx       # general button: variant/size/icon/loading over theme.css classes
    │   ├── collapsibleCard.tsx # general foldable card (controlled or uncontrolled)
    │   ├── collapsibleSection.tsx # page-level disclosure: heading button + kept-mounted panel
    │   ├── salesSection.tsx # read-only "Mis ventas": every purchase, product joined
    │   ├── purchasesModal.tsx  # per-product purchases: clickable cards → client modal
    │   ├── clientPurchaseModal.tsx # edit a purchase + manage its payments (create reuses it)
    │   ├── emptyState.tsx   # illustration + heading + body + one CTA
    │   ├── productImage.tsx # renders a product image via a signed URL
    │   ├── suggestedProductsCarousel.tsx # customer-only strip of product cards + advisor detail
    │   ├── confirmModal.tsx # destructive-action confirm dialog (built on modal.tsx)
    │   ├── modal.tsx        # shared dialog shell: role=dialog, Escape, focus trap, scroll lock
    │   └── ui/              # cross-screen primitives; import from the barrel
    │       ├── index.ts          # barrel: re-exports each primitive and its prop types
    │       ├── skeleton.tsx      # loading placeholders (first load only — DESIGN.md §7)
    │       └── languageSwitch.tsx # ES/EN segmented control (aria-pressed group)
    ├── context/
    │   └── authContext.tsx  # AuthProvider + useAuth() (Supabase session)
    ├── repositories/        # the ONLY layer that talks to Supabase (see §10.1)
    │   ├── types.ts                    # RepoResult<T> contract + repoSuccess/repoFailure/nowIso
    │   ├── productsRepository.ts       # table `products` (+ the `Product` type)
    │   ├── clientsPurchasesRepository.ts  # table `clients_purchases` (+ product embed)
    │   ├── purchasesPaymentsRepository.ts # table `purchases_payments`
    │   ├── productImagesRepository.ts  # bucket `products-images`: paths, upload, signed URL
    │   └── authRepository.ts           # supabase.auth (session, sign-in, sign-out)
    ├── hooks/               # thin React state over the repositories
    │   ├── useProducts.ts          # products CRUD
    │   ├── useProductImages.ts     # storage upload/rename/delete/signed-url
    │   ├── useClientPurchases.ts   # purchases CRUD + per-product & all-sales caches
    │   ├── usePurchasePayments.ts  # payments CRUD + parent re-read
    │   ├── usePresent.ts           # presence window: holds a surface mounted through its exit
    │   ├── useCollapsiblePanel.ts  # WAAPI fold for disclosure panels (rests `hidden`)
    │   ├── useLanguage.ts          # active language + setLanguage (storage, `lang`, title)
    │   └── useFormatters.ts        # formatCurrency/formatDate bound to the active locale
    ├── helpers/
    │   ├── currency.ts      # formatCurrency(value, locale) — no decimals
    │   └── date.ts          # formatDate(value, locale) — local-midnight safe
    ├── i18n/                # ES/EN resources + language rules (see §8)
    │   ├── index.ts            # the singleton, its idempotent init, applyLanguage/syncDocumentLanguage
    │   ├── languages.ts        # AppLanguage, storage key, resolution + locale-tag rules
    │   ├── types.ts            # `CustomTypeOptions` (typed keys) + `window.__cuposApplyLang`
    │   ├── index.test.ts       # the init order: stored → browser hint → `es`
    │   └── locales/
    │       ├── es.ts / en.ts   # the two resource objects (`es` is the reference locale)
    │       ├── parity.test.ts        # key/plural/empty-string parity, both directions
    │       └── interpolation.test.ts # placeholder + interpolation parity
    ├── lib/
    │   └── supabase.ts      # canonical supabase client (env-guarded)
    ├── styles/
    │   ├── theme.css        # design tokens + globals + shared components
    │   ├── dashboard.css    # dashboard layout + interaction states
    │   └── loginModal.css   # login layout only (tokens come from theme.css)
    └── **/*.test.ts         # colocated Vitest unit tests (helpers, repositories, i18n rules)
```

**Where a component lives.** `src/components/ui/` is the home for **cross-screen
primitives** — anything a second screen could reasonably want. They are imported
from the barrel (`src/components/ui/index.ts`), which re-exports each primitive
by name *and* its prop types. Everything else stays flat in `src/components/` and
is screen-specific: the dashboard's own pieces (`salesSection`, `dashboard`), the
shared dialog shell (`modal`, `confirmModal`) and the app-level leaves. The
dependency arrow points one way — a `ui/` primitive may never import a screen
component. One primitive per file; a variant is a prop, never a `_v2` filename.

## 7. Routes

| Route | File | Rendering | Renders |
| :-- | :-- | :-- | :-- |
| `/` | `src/pages/index.astro` | static shell + `client:load` island | `LoginModal` (sign-in form). |
| `/dashboard` | `src/pages/dashboard.astro` | static shell + `client:only="react"` island | `DashboardApp`. |
| `404` (any unknown path) | `src/pages/404.astro` | static, no island | A short Spanish "not found" card reusing the `.emptyState` primitive, with one link back to `/`. Vercel's `config.json` routes unmatched paths here with `status: 404`. |

Both pages are wrapped in `Layout.astro`, which sets `<title>`, viewport, favicons
and the shared background color token. Each route supplies its own title —
`Iniciar sesión · Gestión de cupos` for `/`, `Panel de gestión · Cupos` for
`/dashboard`. The Astro dev toolbar is disabled in `astro.config.mjs`.

**There are no localized route variants** (`/en/…`, `?lang=en`) — the URL space is
unchanged by i18n. Language is a client-side preference: every route serves one
static document and the island re-renders it in the chosen language. `Layout.astro`
renders the Spanish `<title>`/`<meta description>`/skip link (the build-time truth)
and carries the English counterparts as `data-*` attributes for its inline script —
see §8.

Because there is no `src/middleware.ts`, **there is no server-side route
protection** — `/dashboard` returns the same static shell to everyone. Access
control is enforced client-side by `AuthGuard` *and*, more importantly, by Supabase
**Row Level Security** on the actual data (see [§8](#8-architecture)).

## 8. Architecture

**Astro provides the shell, React provides the app.** Astro ships static HTML plus
small JS islands; everything interactive (auth, CRUD, modals) is React running in
the browser and talking *directly* to Supabase with the anon key.

```
Browser
  │
  ├─ "/" ─────────────► LoginModal (React)
  │                        └─ supabase.auth.signInWithPassword()
  │                              └─ success → window.location = "/dashboard"
  │
  └─ "/dashboard" ───► DashboardApp (React, client-only)
                         AuthProvider (src/context/authContext.tsx)
                           │  • restores session via getSession()
                           │  • subscribes to onAuthStateChange()
                           └─ AuthGuard
                                │  • loading → "Verificando sesión..."
                                │  • no user → redirect to "/"
                                └─ Dashboard (src/components/dashboard.tsx)
                                     ├─ useProducts()          → table `products`
                                     ├─ useProductImages()     → bucket `products-images`
                                     ├─ useClientPurchases()   → table `clients_purchases`
                                     ├─ tablist "Mis productos" / "Mis pedidos"
                                     │    ├─ CollapsibleSection "Mis productos" → product grid
                                     │    ├─ CollapsibleSection "Mis ventas"    → SalesSection
                                     │    │    (read-only rows built from `allPurchases`)
                                     │    └─ PurchasesModal
                                     │         └─ usePurchasePayments() → table `purchases_payments`
                                     └─ CustomArticlesSection → custom article orders (admin CRUD)

  every hook above ──► src/repositories/*Repository (RepoResult<T>) ──► supabase-js
```

Key characteristics:

- **One door to Supabase.** `src/lib/supabase.ts` creates the *only* client
  instance, and the only files that import it are the ones in
  `src/repositories/` — no hook, context or component builds a client of its own.
  (This replaced an earlier setup where `useProducts.ts` created a second
  `GoTrueClient` and `authContext.tsx` imported it from there.)
- **Repository per table, hook per cache.** Each table (plus the storage bucket
  and `supabase.auth`) has one repository in `src/repositories/` that owns the
  Supabase calls and answers with a `RepoResult<T>` — it never throws. Above it
  sits one hook in `src/hooks/` that owns the React state (local merges after a
  write) plus the `loading`/`error` flags.
- **Two shapes of the same purchases.** `useClientPurchases` holds both
  `purchasesByProduct` (per-product, for the Compras modal) and `allPurchases`
  (every purchase with its product embedded, for "Mis ventas"), the latter read
  with `clientsPurchasesRepository.findManyWithProduct()`.
- **Derived totals live in the app, not the database.** There is no trigger.
  `clients_purchases.amount_paid_so_far`, `extra_charges_total` and `is_fully_paid`
  are computed by the client (`computePurchaseTotals`) and written back through
  `clientsPurchasesRepository.updateTotals` after every payment mutation, then
  merged into cache via `applyPurchaseUpdate`.
- **Images are private.** The `products-images` bucket is private, so reads go
  through `createSignedUrl()` (async, expiring, 1 h) rather than `getPublicUrl()`.
  `ProductImage` owns fetching/caching that URL, and `dashboard.tsx` bumps an
  `imageVersion` counter after any upload/rename/delete to defeat browser caching.

### Internationalization (ES/EN)

Two languages ship. Spanish is the **static default** (the HTML is built in
Spanish); English is applied by the island bundle. The pieces:

- **The singleton — `src/i18n/index.ts`.** Built once at module scope with
  `i18next.createInstance()` + `initReactI18next`, with both resource objects
  inlined, `fallbackLng: 'es'`, `supportedLngs: ['es', 'en']`,
  `interpolation.escapeValue: false` (React escapes) and `returnNull: false`
  (a missing key renders its key rather than an empty node). Module identity means
  the two React roots a page can host (`LoginModal`, `DashboardApp`) reuse one
  instance instead of re-initialising it, and HMR does too. In dev only, a
  `missingKey` listener logs the missing key; it is stripped from the build.
- **The rules — `src/i18n/languages.ts`** (imports no i18next, so it is testable in
  plain Node). Resolution order is **stored choice → browser hint → `es`**, and it
  is the singleton's `init({ lng })` that applies it —
  `resolveLanguage(readRawStoredLanguage(), navigator.language)`, covered by
  `src/i18n/index.test.ts`. `resolveLanguage()` ignores an unrecognised stored value
  rather than trusting it, and `readRawStoredLanguage()` exists so the defaulting
  (`readStoredLanguage()`) cannot hide the hint before the rule runs.
  `LOCALE_TAG` maps `es → es-CO`, `en → en-US` and is the single place that mapping
  lives. The choice is persisted under `localStorage['cupos.lang']`; every storage
  access is wrapped, so private mode degrades to the default.
- **The hook — `src/hooks/useLanguage.ts`.** Exposes `{ language, setLanguage }`.
  `language` is always `'es' | 'en'` (never a locale tag), so the switch compares
  exactly. Mounting also syncs the document (`<html lang>` + the shell's copy),
  which is what makes a returning English visitor's Spanish-baked HTML correct.
- **The one apply path.** `setLanguage` → `applyLanguage()` → `changeLanguage()` →
  `writeStoredLanguage()` → `syncDocumentLanguage()`. Every change funnels through
  that function, so the switch, the initial sync and any future caller cannot drift.
- **Typed keys — `src/i18n/types.ts`.** Augmenting i18next's `CustomTypeOptions`
  with `typeof es` makes `t('sales.owed')` a compile-time key: a typo or a stale
  key is a `tsc` error. This is the repo's substitute for a lint rule on copy.
- **The Astro shell.** `Layout.astro` owns three strings i18next cannot reach
  (there is no SSR): the skip link, `<title>` and `<meta description>`. They are
  rendered in Spanish at build time, their English counterparts come from the same
  `en.ts` (looked up by the Spanish title the page passed — no hand-kept map), and
  a tiny `is:inline` script publishes `window.__cuposApplyLang(lang)` to swap them
  and set `<html lang>`/`data-lang`. `syncDocumentLanguage()` calls it. The script
  resolves only a *stored* choice (the bundle owns the browser hint), so a first
  visit from an English browser shows Spanish HTML briefly, then switches.
- **Formatters follow the language.** `useFormatters()` binds the pure helpers to
  the active locale: `useFormatters().formatCurrency(v)` renders `180.000` in
  Spanish and `180,000` in English from the same `Intl` call (§10.4).

**The tradeoff (R2).** The shell's copy is Astro-baked, so a JS-less or
pre-hydration render is Spanish and English costs one brief flash on a first visit.
The alternative — rendering the shell on the server per language — would need a
request-time function and would break the static frame (`AGENTS.md`), so it is
deliberately not done. Costs and the measured bundle delta are in §11 and §13.

## 9. Data model

> There are **no SQL migrations or generated Supabase types in this repo**. The
> schema below is reconstructed from the TypeScript interfaces in the hooks, the
> `select('*')`/`insert` calls, and the code comments. The database itself is the
> source of truth.

### Table `products`

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | int PK | auto-increment; list sorted `id desc`. |
| `created_at` | timestamptz | set by DB. |
| `updated_at` | timestamptz \| null | set by the client on update. |
| `name` | text \| null | used to derive the image storage path. |
| `description` | text \| null | |
| `value` | int \| null | whole pesos (comment says `smallint`). |
| `stock` | int \| null | whole units on hand. |
| `release_date` | date \| null | |
| `image_path` | text \| null | **legacy** — unused; the image lives in the `products-images` bucket. |

Type: `Product` in `src/hooks/useProducts.ts`.

### Table `clients_purchases`

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | int PK | |
| `created_at` | timestamptz | set by DB. |
| `updated_at` | timestamptz \| null | client-set on update. |
| `client_name` | text \| null | |
| `client_first_name` | text \| null | "Nombre de pila" (first name). |
| `client_phone_number` | text \| null | |
| `client_social_media` | text \| null | "Red social de contacto". |
| `is_fully_paid` | boolean \| null | **App-maintained** (no trigger). |
| `agreed_fees` | int \| null | total the client agreed to pay (the *base* price). |
| `amount_paid_so_far` | int \| null | **App-maintained** — sum of received payments. |
| `extra_charges_total` | int \| null | **App-maintained** — sum of fines owed. |
| `product_id` | int \| null | FK → `products.id`. |
| `profile_id` | uuid \| null | FK → `profiles.id` (owner); `null` = walk-in. |
| `status` | varchar \| null | shipping lifecycle enum — one of `PURCHASE_STATUSES` (`shipping_to_locker_abroad` → `at_locker_abroad` → `shipping_to_colombia` → `at_colombia` → `shipping_to_client` → `product_delivered_to_customer`), default `shipping_to_locker_abroad`. |

Type: `ClientPurchase` in `src/hooks/useClientPurchases.ts`. On insert the client
seeds `amount_paid_so_far: 0`, `extra_charges_total: 0` and `is_fully_paid: false`;
afterwards the app writes them through `updateTotals` (they are excluded from the
*form* update input type, so the edit form never touches them). `status` is set
through the create/edit form and defaults to `shipping_to_locker_abroad`.

`profile_id` links the purchase to a `profiles` row; selecting a profile (or
the "Vincular producto al perfil del cliente" button) autofills `client_name`
from `profiles.name` — the only profile field mapped to the purchase.

### Table `purchases_payments`

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | int PK | |
| `created_at` | timestamptz | set by DB. |
| `updated_at` | timestamptz \| null | client-set on update. |
| `client_purchase_id` | int \| null | FK → `clients_purchases.id` (a *regular* purchase's payment). |
| `amount` | int \| null | whole pesos. |
| `article_order_payment_track_id` | int \| null | FK → `articles_orders_payment_track.id` (a *custom order's* payment). Exactly one of `client_purchase_id` / `article_order_payment_track_id` is set (CHECK). |

Type: `PurchasePayment` in `src/hooks/usePurchasePayments.ts`.

### Table `purchases_extra_fees`

Polymorphic, like `purchases_payments`: the parent is one of `client_purchase_id`
(regular purchase) or `article_order_payment_track_id` (custom order), enforced by
a CHECK (exactly one). `reason` is only used for custom orders.

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | int PK | |
| `created_at` | timestamptz | set by DB. |
| `updated_at` | timestamptz \| null | client-set on update. |
| `client_purchase_id` | int \| null | FK → `clients_purchases.id` (regular purchase parent). |
| `article_order_payment_track_id` | int \| null | FK → `articles_orders_payment_track.id` (custom order parent). |
| `reason` | text \| null | why the charge exists (custom orders only). |
| `amount` | int \| null | whole pesos — a **fine owed** (multa) on top of the agreed fee. |

Type: `PurchaseExtraFee` in `src/hooks/usePurchasePayments.ts`.

### Table `profiles`

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | uuid PK | = `auth.users.id` (1:1). |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz \| null | |
| `role` | text \| null | `'ADMIN'` / `'CUSTOMER'`; `DEFAULT 'CUSTOMER'`, no CHECK — `null` acts as customer. No `username` column (login stays email/password). |
| `name` | text \| null | display name — written by the `admin-users` Edge Function (kept in sync with `auth.users.user_metadata.name`). |
| `email` | text \| null | **denormalized copy** of `auth.users.email` (the source of truth), kept in sync by the Edge Function. |

### Table `custom_articles_orders`

Custom orders placed **off-website** (WhatsApp/phone), shown in the website as their
own list — analogous to `products`.

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | bigint PK (identity) | |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz \| null | |
| `name` | varchar \| null | |
| `description` | varchar \| null | |
| `value` | bigint \| null | |
| `date_to_deliver` | date \| null | |
| `image_path` | text \| null | |
| `last_date_to_deliver` | date \| null | |
| `has_date_to_deliver_been_updated` | boolean \| null | |
| `profile_id` | uuid \| null | FK → `profiles.id` (owner). |

### Table `articles_orders_payment_track`

Payment *state* for one custom order (1:1 via `article_order_id`), holding the same
aggregate money fields `clients_purchases` holds inline.

| Column | Type | Notes |
| :-- | :-- | :-- |
| `id` | bigint PK (identity) | |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz \| null | |
| `is_fully_paid` | boolean \| null | the "Está pagado" flag (admin-set) |
| `agreed_fees` | int4 \| null | the agreed price; defaults to 1000 when left blank |
| `amount_paid_so_far` | bigint \| null | `agreed_fees` when paid, else `0` |
| `status` | varchar \| null | **retired** (never written) |
| `extra_charges_total` | bigint \| null | **retired** (never written) |
| `client_gave_starter_payment` | boolean \| null | **retired** (never written) |
| `article_order_id` | bigint \| null | FK → `custom_articles_orders.id`. |

Money flow for a custom order is **binary**: `custom_articles_orders` → (1:1)
`articles_orders_payment_track` holds one agreed price and one paid flag. Small
payments and extra charges are no longer handled for custom orders — the
`purchases_payments` / `purchases_extra_fees` rows on the `article_order_payment_track_id`
side exist only for legacy orders (and, on the `client_purchase_id` side, for
regular `clients_purchases`).

### No triggers — totals are app-owned

There are **no business-logic database triggers or functions**. The app is the
single owner of a purchase's `amount_paid_so_far`, `extra_charges_total` and
`is_fully_paid`: after
every payment or extra-fee mutation it recomputes them from the purchase's
payments *and* extra fees (`computePurchaseTotals` in
`src/helpers/purchaseTotals.ts`) and writes them back through
`clientsPurchasesRepository.updateTotals`.

> The money-table foreign keys have no `on delete cascade`, so deleting a purchase
> (or a custom order) that still has payments or extra fees fails with a
> foreign-key violation — see `SCHEMA.md` §7.

Two **auth-infra** functions *do* exist for the role split (they are not business
logic): `public.is_admin()` (security-definer, read by the RLS policies) and the
`handle_new_user` trigger that creates a `profiles` row on signup. See `SCHEMA.md`.

### Storage buckets & RLS (`products-images`, `handmade-article-images`)

Both are **private**; reads go through `createSignedUrl(path, 3600)` (1-hour signed
URLs). The storage RLS policies are what let a **customer** see images — the table
RLS only hides *which rows* they can reach; the bucket policies let the signed URL
resolve for the images they're allowed to see.

- **`products-images`** — path is `` `${sanitized-name}-${productId}` ``
  (`getProductImagePath`; `sanitizeSegment` strips accents to ASCII, replaces
  non-alphanumeric runs with `-`, trims dashes, lowercases). Admins manage
  (`is_admin()`); **any signed-in user reads** (`auth.uid() is not null`) — there's
  no owner folder, and the `products` RLS already limits which products a customer
  can name.
- **`handmade-article-images`** — path is `` `${profileId}/${orderId}` `` (first
  folder = owning profile, or `unowned` for a walk-in). Admins manage; **customers
  read only their own folder** (`(storage.foldername(name))[1] = auth.uid()::text`).
- Upload uses `upsert: true`; renames/owner-reassignments `storage.move` (a "not
  found" is swallowed because a never-uploaded image is not a failure); deletes use
  `storage.remove`.

The exact policies (idempotent) live in `SCHEMA.md` §6.

## 10. Code reference

### 10.1 Repositories (data access) — `src/repositories/`

`src/repositories/` is the **only** layer that talks to Supabase, and every
function in it resolves to a `RepoResult<T>` and **never throws**:

| Shape | Meaning |
| :-- | :-- |
| `{ ok: true, data: T, error: null }` | Success — `data` is non-null and shaped like the table row. |
| `{ ok: false, data: null, error: string }` | Failure — `error` is a message that is safe to render. |

`types.ts` owns that contract plus its helpers: `repoSuccess(data)`,
`repoFailure(error, fallbackMessage)` (the message is extracted through
`toErrorMessage()`) and `nowIso()` — `updated_at` is client-maintained, so every
write stamps it explicitly.

| Repository | Surface | API |
| :-- | :-- | :-- |
| `productsRepository` | table `products` | `Product`, `Create/Update/PatchProductInput`, `find`, `findMany`, `create`, `update`, `updatePartial`, `updateMany`, `delete`, `deleteMany`. |
| `clientsPurchasesRepository` | table `clients_purchases` | `ClientPurchase`, `ClientPurchaseWithProduct`, `Create/Update/PatchClientPurchaseInput` (incl. `profile_id`), `UpdatePurchaseTotalsInput`, the same verb set, plus `findWithProduct` / `findManyWithProduct` / `updateTotals`. |
| `purchasesPaymentsRepository` | table `purchases_payments` | `PurchasePayment`, `Create/Update/PatchPurchasePaymentInput`, the same verb set, plus `findManyForTracks(trackIds)` for the custom-order side. A payment's parent is `client_purchase_id` **or** `article_order_payment_track_id`. |
| `purchasesExtraFeesRepository` | table `purchases_extra_fees` | `PurchaseExtraFee`, `Create/Update/PatchPurchaseExtraFeeInput`, plus the same verb set. |
| `productImagesRepository` | bucket `products-images` | `PRODUCT_IMAGES_BUCKET`, `SIGNED_URL_EXPIRY_SECONDS` (1 h), `sanitizeSegment`, `getPath`, `upload`, `move`, `remove`, `getSignedUrl`. |
| `authRepository` | `supabase.auth` | `getSession`, `signInWithPassword`, `signOut`, `onAuthStateChange(cb)` → an unsubscribe function. |
| `profilesRepository` | table `profiles` | `Profile`, `ProfileRole`, `findById`, `findMany` (admin-only via RLS) — the role source and the "link a customer" list. |
| `customArticlesOrdersRepository` | table `custom_articles_orders` | `CustomArticleOrder`, `Create/Update/PatchCustomArticleOrderInput`, `find`, `findMany`, `create`, `update`, `updatePartial`, `delete`. |
| `articlesOrdersPaymentTrackRepository` | table `articles_orders_payment_track` | `ArticleOrderPaymentTrack`, `Create/Patch…Input`, `find`, `findByOrderId`, `findManyByOrderIds`, `create`, `updatePartial`, `delete`. |

Conventions worth knowing:

- `delete` / `deleteMany` are keys bound to internal `remove*` functions, because
  `delete` is a reserved word and cannot name a declaration.
- `findMany(options)` accepts `{ productIds?, orderBy? }` and defaults to newest
  first (`created_at desc`) — the order both dashboard lists render in.
- `findManyWithProduct()` selects `*, product:products(*)`, letting PostgREST
  resolve the `clients_purchases.product_id → products.id` foreign key inside a
  single request. That embed is what "Mis ventas" renders; an insert carries no
  joined product, so the hook re-reads the list (`fetchAllPurchases`) instead.
- `create()` seeds `amount_paid_so_far: 0` / `extra_charges_total: 0` /
  `is_fully_paid: false`. From then on those columns are app-owned and written
  through `updateTotals` after each payment/extra-fee mutation — no trigger.

### 10.2 Hooks (React state)

All hooks live in `src/hooks/`, run in the browser, and are thin React-state
wrappers over the repositories in §10.1 — the Supabase calls, and the error
strings they surface, all come from there.

They return `{ data, error }` (or `{ error }`) instead of throwing, while also
keeping an `error` string in state for the UI to render.

Two pairs of hooks wrap no repository. `usePresent()` and `useCollapsiblePanel()`
are **UI-only** (presence windows and the disclosure fold). `useLanguage()` and
`useFormatters()` are **i18n-only** (§8) — one wraps the i18next singleton, the
other binds the pure formatters to the active locale. All four are documented here
alongside the data hooks rather than in §10.1.

#### `useProducts()` — `src/hooks/useProducts.ts`

Re-exports the `Product` type plus `CreateProductInput` / `UpdateProductInput`
(both defined in `productsRepository.ts`) so components keep importing types from
the hook that owns the data. **It no longer creates or exports a Supabase
client** — that used to be a second `GoTrueClient` (§14.2).

| Returns | Description |
| :-- | :-- |
| `products` | `Product[]`, sorted `id desc`. |
| `loading` | `true` during the initial fetch. |
| `error` | Last error message, or `null`. |
| `fetchProducts()` | `productsRepository.findMany()` — re-fetch the full list. Wired to the dashboard refresh button. |
| `addProduct(input)` | `create()` then prepends to state. |
| `updateProduct(id, updates)` | `updatePartial()` — stamps `updated_at`; replaces the row in state. |
| `deleteProduct(id)` | `delete(id)` — removes it from state. |

#### `useProductImages()` — `src/hooks/useProductImages.ts`

Storage-only hook for the `products-images` bucket. Also exports the standalone
helpers `getProductImagePath(product)` and `getProductImageSignedUrl(product, expiresIn = 3600)`.

| Returns | Description |
| :-- | :-- |
| `uploadProductImage(product, file)` | Upserts to the derived path, returns `{ path, url, error }`. |
| `renameProductImage(oldProduct, newProduct)` | Moves the stored file when the name changes; no-op if the path is unchanged; swallows "not found". |
| `deleteProductImage(product)` | Removes the stored file. |
| `getSignedUrl` | = `getProductImageSignedUrl`. |
| `getPath` | = `getProductImagePath`. |

#### `useClientPurchases()` — `src/hooks/useClientPurchases.ts`

Exports `ClientPurchase`, `ClientPurchaseWithProduct`, `CreateClientPurchaseInput`
and `UpdateClientPurchaseInput`. It keeps **two** caches: `purchasesByProduct`
(keyed by `product_id`, for the Compras modal) and `allPurchases`
(`ClientPurchaseWithProduct[]`, for "Mis ventas").

| Returns | Description |
| :-- | :-- |
| `purchasesByProduct` | `Record<productId, ClientPurchase[]>` — the per-product UI. |
| `allPurchases` | Every purchase with its product embedded, newest first. |
| `loading` / `error` | Shared by both fetches; `SalesSection` only shows a spinner when it has no rows yet, so a refresh never blanks the list. |
| `fetchPurchasesForProducts(ids)` | One `.in('product_id', ids)` query (`findMany`), re-buckets rows per product. |
| `fetchAllPurchases()` | `findManyWithProduct()` — the whole "Mis ventas" list with each product joined. |
| `addPurchase(input)` | `create()` (totals seeded at `0` / `false`); prepends to `allPurchases` with `product: null`, so `SalesSection` falls back to `Producto #id` until the list is re-read. |
| `updatePurchase(purchase, updates)` | Client/fee fields only (never the derived totals). |
| `deletePurchase(purchase)` | Deletes the purchase (the money-table FKs have no `on delete cascade` — see `SCHEMA.md`). |
| `applyPurchaseUpdate(purchase)` | Merge/replace one purchase in **both** caches (keeping the joined product in `allPurchases`) — used after payment/extra-fee mutations refresh the app-computed totals. |

#### `usePurchasePayments()` — `src/hooks/usePurchasePayments.ts`

Manages a purchase's **payments** and **extra fees** (two tables), cached keyed by
`client_purchase_id` as `paymentsByPurchase` / `extraFeesByPurchase`.

| Returns | Description |
| :-- | :-- |
| `fetchPaymentsForPurchase(purchaseId)` | `.eq('client_purchase_id', id)`, newest first. |
| `fetchExtraFeesForPurchase(purchaseId)` | Same, against `purchases_extra_fees`. |
| `addPayment(input, agreedFees)` | Inserts, caches, recomputes totals, writes them back, returns `updatedPurchase`. |
| `deletePayment(payment, agreedFees)` | Deletes, caches, recomputes totals, returns `deleted` and `updatedPurchase`. |
| `addExtraFee(input, agreedFees)` | Inserts an extra fee, caches, recomputes totals, returns `updatedPurchase`. |
| `deleteExtraFee(fee, agreedFees)` | Deletes an extra fee, caches, recomputes totals, returns `deleted` and `updatedPurchase`. |

Each mutation recomputes the parent purchase's totals from its payments *and*
extra fees (`computePurchaseTotals`) and writes them back via
`clientsPurchasesRepository.updateTotals` — the app owns the totals; there is no
trigger. The caller passes the purchase's `agreed_fees` so the helper has the base.

#### `useCustomArticlesOrders()` — `src/hooks/useCustomArticlesOrders.ts`

The custom-orders feature for both roles. Returns `orders` (each with its 1:1
`track`), `loading`/`error`, and the actions `fetchOrders`, `addOrder` /
`updateOrder` / `deleteOrder`. RLS scopes every read (a customer's `findMany`
returns only *their* orders), so one hook serves the admin section and the
read-only customer view. Payment is **binary**: the form carries an `is_paid`
flag plus an `agreed_fees` (defaulting to `DEFAULT_AGREED_FEES` = 1000 when
blank); the hook writes `is_fully_paid = is_paid` and `amount_paid_so_far =
is_paid ? agreed_fees : 0`. Small payments and extra charges are no longer
handled for custom orders.

#### `useProfiles()` — `src/hooks/useProfiles.ts`

`{ profiles, loading, error, fetchProfiles }` — the admin-only list of `profiles`
(RLS `profiles_admin_all`) that populates the "link a purchase to a customer
account" selector.

#### `usePresent()` — `src/hooks/usePresent.ts`

UI-only (touches no repository). A **presence window**, so a surface can animate
*out*: React unmounts the instant a `{show && <Modal/>}` flag flips, leaving
nothing to animate, so this hook owns the flag instead. `open(value?)` shows the
surface, `close()` starts the exit, and the payload is only dropped once
`EXIT_MS` (180ms — the JS twin of `--duration-base`) has passed. Renders on
`isPresent`, forwards `isClosing` as the surface's `closing` prop.

| Returns | Description |
| :-- | :-- |
| `value` | The value passed to `open`, still readable for the **whole** exit — a closing dialog never has to cope with its data vanishing (no title flipping "Editar compra" → "Agregar compra" on the way out). |
| `isPresent` | Is there a surface to render at all? Stays `true` through the exit. |
| `isClosing` | `true` only while the exit plays. |
| `open(value?)` | Show the surface. The payload is optional, and `undefined`/`null` is a legitimate value (create mode). |
| `close()` | Begin the exit. |

`prefersReducedMotion()` short-circuits the timer to `0`, and the post-exit
unmount is what rebuilds per-open state (form fields, lazily loaded payments) —
see `useClientPurchases`' caches for why that matters.

#### `useCollapsiblePanel()` — `src/hooks/useCollapsiblePanel.ts`

UI-only. Drives a disclosure panel's fold for `CollapsibleSection` /
`CollapsibleCard`. Returns `{ ref, hidden }`: attach `ref` to the panel and
spread `hidden` onto it.

A collapsed panel *rests* `hidden` — so assistive tech and `aria-controls` see a
normal hidden region — and the hook lifts the attribute only long enough
(`EXPAND_MS` 200 / `COLLAPSE_MS` 160) to play the fold through the Web
Animations API, because `height: auto` cannot be transitioned. Padding lives on
an inner wrapper (`.collapsibleBodyInner` / `.collapsibleCardBodyInner`) so the
panel height animates to a true `0`. `prefers-reduced-motion` skips straight to the end state.

#### `useLanguage()` — `src/hooks/useLanguage.ts`

The active language and the way to change it. Not a data hook: it wraps the i18n
singleton, not a repository.

| Returns | Description |
| :-- | :-- |
| `language` | `'es' \| 'en'` — the normalised language, never a locale tag, so the switch compares it exactly. |
| `setLanguage(next)` | Runs `applyLanguage(next)`: `changeLanguage` → persist to `localStorage['cupos.lang']` → sync the document. Fire-and-forget (`void`). |

Mounting syncs the document (`<html lang>` + `Layout.astro`'s copy) and it also
subscribes to i18next's `languageChanged`, so a change made anywhere is reflected —
not just the ones routed through `setLanguage`. Storage and `document` access live
in the pure `languages.ts` helpers, so the tested surface needs no jsdom.

#### `useFormatters()` — `src/hooks/useFormatters.ts`

Binds the pure date/currency helpers to the active language. Not a data hook
either.

| Returns | Description |
| :-- | :-- |
| `formatCurrency(value)` | `formatCurrency(value, locale)` with the active locale (`es` → `es-CO`, `en` → `en-US`). |
| `formatDate(value)` | `formatDate(value, locale)` with the active locale. |

`Intl` stays the engine — the hook only supplies the locale tag, so `180000`
renders `180.000` in Spanish and `180,000` in English. Memoised on the locale, and
the helpers underneath stay pure and unit-tested (§10.4).

#### `AuthProvider` / `useAuth()` — `src/context/authContext.tsx`

React context exposing `{ session, user, role, loading, signOut }`. On mount it
restores the session with `getSession()`, resolves the role via
`profilesRepository.findById(user.id)`, and keeps both fresh via `onAuthStateChange()`.
A token refresh (same user id) does **not** re-fetch the role, so the screen never
flashes. `role` is `'ADMIN' | 'CUSTOMER'` (a `null` role folds to `'CUSTOMER'`), and
`loading` stays `true` until both the session *and* the role are known, so the router
never renders a screen for the wrong role. `signOut()` calls
`supabase.auth.signOut()` then hard-redirects to `/`.

### 10.3 Components

| Component | File | Responsibility |
| :-- | :-- | :-- |
| `LoginModal` | `loginModal.tsx` | Email/password form calling `supabase.auth.signInWithPassword()`; shows the error in a `role="alert"` region on failure; on success redirects to `/dashboard`. Renders the Monster High logo, a `h1` wordmark ("Gestión de cupos") and labelled, correctly-typed fields (`type="email"`, `autoComplete="username"`, `spellCheck={false}`). Submits through the accent `.submitBtn` with an inline `.spinner` while pending. Loaded with `client:load`. |
| `DashboardApp` | `dashboardApp.tsx` | Thin composition: `<AuthProvider><AuthGuard><DashboardRouter/></AuthGuard></AuthProvider>`; `DashboardRouter` branches on `useAuth().role` → `Dashboard` (admin) or the lazy `CustomerDashboard`. Loaded with `client:only="react"`. |
| `CustomerDashboard` | `customerDashboard.tsx` | The read-only customer screen: top bar plus two sections — "Mis compras" (their `clients_purchases`) and "Mis pedidos personalizados" (their `custom_articles_orders`) — each row showing paid/total, a progress bar and a `Pagado`/`Pendiente` badge, opening a read-only money detail modal. No create/edit/delete anywhere; RLS scopes every query. Between the two sections sits `SuggestedProductsCarousel`. |
| `SuggestedProductsCarousel` | `suggestedProductsCarousel.tsx` | **Customer-only** strip of the catalogue's products, placed between "Mis compras" and "Mis pedidos personalizados". Never auto-advances: side arrows scroll one viewport, each disabled when there is nothing further in that direction. Cards are whole-`<button>`s showing image + name only; tapping one opens a read-only detail (image, name, price) with a green "Adquirir con un asesor" button that is currently inert (it will later open a WhatsApp chat). Reads `products` via `productsRepository.findMany()` and images through `useProductImages`; hides the whole section when the catalogue is empty. |
| `CustomArticlesSection` | `customArticlesSection.tsx` | The admin's "Pedidos personalizados" view, rendered inside the "Mis pedidos" tab: the list of `custom_articles_orders` plus "Nuevo pedido". Self-contained — owns `useCustomArticlesOrders` + `useProfiles` and renders its dialog as a sibling of the section, so folding the section never hides it. |
| `CustomArticleOrderModal` | `customArticleOrderModal.tsx` | The one modal for a custom order: the order + money form (name, description, **image**, value, dates, owner account, agreed price, extra charges, starter-payment flag) and, when editing, the payment management against the order's `articles_orders_payment_track`. The image field mirrors the product form — a file input with a live preview, the current image shown in edit mode (via `CustomArticleImage`), replace-on-save (`upsert` to the `handmade-article-images` bucket) and delete. |
| `AuthGuard` | `authGuard.tsx` | Reads `{ user, loading }` from `useAuth()`. Shows an `aria-live="polite"` spinner + "Verificando sesión…" while loading, redirects to `/` when there is no user, otherwise renders children. |
| `Dashboard` | `dashboard.tsx` | The main screen. Top bar (logo, `user.email`, "Cerrar sesión"), a two-tab strip — **"Mis productos"** / **"Mis pedidos"** (`role="tablist"` with `aria-selected` and arrow-key/Home/End navigation; the inactive panel rests `hidden`) — and, under "Mis productos", two collapsible sections: **"Mis productos"** (a grid of product cards, refresh + "Nuevo producto", a modal product form for name / description / value / release date / image with live preview rendered through `Modal`, and `ConfirmModal` for deletions) and **"Mis ventas"** (`SalesSection`); the "Mis pedidos" tab renders `CustomArticlesSection`, and the refresh + "Nuevo producto" header actions only appear on the products tab. **Each product card is a single `<button>`** — image, name, ID badge, value and purchase count, no controls — and opens `ProductDetailModal`, which is where "Compras", "Editar" and "Eliminar" live; the dialog resolves its product out of the live list so an edit saved from the form shows up behind it, and deleting a product closes it. It also orchestrates `PurchasesModal`. Refreshing re-reads the products *and* every purchase, because a deleted product's purchases cascade away in the database rather than through the hook. Renames the stored image when a product's name changes and bumps `imageVersion` after any image change to defeat browser caching. Section headers carry a one-line summary (`N producto(s)`, `N pendientes · $X por cobrar`, `Todo pagado`). Loading/empty/error states are explicit; the empty state offers the primary action. Every dialog it holds (the product form, the delete confirmation, the detail view) goes through `usePresent`, so they animate out instead of unmounting mid-exit. |
| `CollapsibleSection` | `collapsibleSection.tsx` | The reusable disclosure both dashboard sections are built on. A heading-styled `<button>` (`aria-expanded` + `aria-controls`, stable `useId` ids) toggles the panel; the panel **stays mounted** and *rests* `hidden` (so `aria-controls` always resolves and in-flight state is never thrown away), and `useCollapsiblePanel` lifts the attribute only long enough to fold the height to `0`. Optional `meta` string is right-aligned next to the title, with a lucide chevron as the visual affordance. Deliberately **not** a card — the header is a hairline-ruled row on the page background, so the content it wraps stays the only surface on screen. `defaultOpen` is `true`. |
| `CollapsibleCard` | `collapsibleCard.tsx` | The **card** counterpart to `CollapsibleSection`, and the general foldable surface: a `.card` whose header row toggles a kept-mounted body through `useCollapsiblePanel` (`aria-expanded` + `aria-controls`, stable `useId`). Works uncontrolled (`defaultOpen`) or controlled (`open` + `onToggle`). **No longer used** — the purchases list became clickable summary cards — but kept as a documented primitive. |
| `Button` | `button.tsx` | The general-purpose button: a native `<button>` (never an anchor) carrying the design-system classes. `variant` → `primary` / `secondary` / `ghost` / `ghost-danger` / `danger` / `icon`; `size` → `sm` / `md` / `lg`; plus `icon` (decorative, `aria-hidden`) and `loading` (swaps in `.spinner`, disables, sets `aria-busy`). Every other `<button>` prop passes straight through. |
| `SalesSection` | `salesSection.tsx` | "Mis ventas": every purchase across every product, as hairline-separated rows rather than cards. Each row is a single `<button>` — client name over `producto · teléfono · fecha`, with `pagado de total` (paid vs `agreed_fees + extra_charges_total`) and a `Pagado` / `Pendiente` badge — that opens the edit modal for that purchase via `onOpenPurchase`, so a customer is reachable without searching for their product first. Pending rows sort first, stably. Shows a spinner only when it has no rows yet, so a refresh never blanks the list. |
| `PurchasesModal` | `purchasesModal.tsx` | Everything about one product's clients: each purchase is a clickable summary **card** (client name over phone, a paid/total progress bar, a "Pagado"/"Pendiente" badge) that opens `ClientPurchaseModal` — the single modal for editing a purchase *and* managing its money — two titled sections ("Pagos" and "Cargos extra") each with its own add form and list, plus a delete action. Registering a new purchase reuses that same modal without the money/delete sections. Every dialog is held through `usePresent` and gets its `closing` flag. |
| `ClientPurchaseModal` | `clientPurchaseModal.tsx` | The one modal for a client purchase: the edit form (`client_name`, `client_first_name`, `client_phone_number`, `client_social_media`, `agreed_fees`) plus — when editing — the money (a progress summary, then two titled sections "Pagos" and "Cargos extra", each with its own add form and list) and a delete action. Holds the live purchase in `currentPurchase` so the totals stay current after each save/payment/extra-fee mutation. `product` and `addPurchase` are optional, so the dashboard opens it standalone from the sales list (whose `product` may be deleted). Saving in edit mode keeps it open for continued payment management. Errors render in a `role="alert"` banner; destructive actions are confirmed through `ConfirmModal`. Takes the `closing` flag so it can animate out. |
| `ProductImage` | `productImage.tsx` | Fetches a signed URL for a product and renders `<img>` with explicit `width`/`height` (avoids layout shift) plus `loading="lazy"`; renders nothing while loading and calls `onMissing` when there is no image. Re-fetches only when `product.id`, `product.name` or `imageVersion` change. |
| `ProductDetailModal` | `productDetailModal.tsx` | What tapping a product card opens. Built on `Modal`: the image, then a `<dl>` label/value ledger (ID badge, description, release date, value, purchase count) and the three actions — a full-width "Compras (N)" over a row holding "Editar" and "Eliminar". Purely presentational and action-only: it takes the `product`, the `purchaseCount`, the `imageVersion`/`getSignedUrl` pair for `ProductImage`, the `closing` flag, and `onEdit` / `onDelete` / `onOpenPurchases` callbacks. Each callback opens a **further** dialog on top of this one rather than replacing it, so cancelling lands back on the product (the same nesting `PurchasesModal` uses). |
| `Modal` | `modal.tsx` | The shared dialog shell. `role="dialog"`, `aria-modal`, `aria-labelledby`/`aria-describedby`, Escape to close, backdrop click to close, focus moved in on open and restored to the trigger on close, Tab trapped (only the topmost dialog reacts, so nested confirms work), and a background scroll lock. Takes a `closing` prop from `usePresent`: it adds `.modalOverlay--closing` and stops answering Escape/Tab while the exit plays, so the dialog fades and slides out instead of snapping away. |
| `ConfirmModal` | `confirmModal.tsx` | Destructive-action confirmation built on `Modal` (`title`, `message`, `confirmLabel`, `cancelLabel`, `onConfirm`, `onCancel`, and the `closing` flag passed straight through). Cancel is rendered first so the safe choice sits under the thumb, and the consequence sentence is wired up via `aria-describedby`. |
| `LanguageSwitch` | `ui/languageSwitch.tsx` | The ES/EN control, rendered by **both** screens — the login card and the dashboard top bar (which is why it lives in `ui/`). A `role="group"` labelled by `common.language` holding two `aria-pressed` buttons; `aria-pressed` (not `role="tab"`/`radiogroup`) because these are two toggles over a stored preference and the component owes no arrow-key contract. Each button carries `lang` for its own two-letter label and an `aria-label` naming the target language (`Cambiar a inglés`), so a sighted user reads a compact segment while assistive tech hears an action. Copy-free inside: every string comes from `t()`. |

**Components that take their copy as props are i18n-agnostic by design** —
`Button`, `Modal`, `ConfirmModal`, `EmptyState` — they render whatever string the
caller passes, so they never import i18next. The translating happens in the screen
component, which is also where the `t(...)` keys stay visible in one place.

**Behaviour notes (design refresh).**

- `PurchaseStatusProgress` renders an `<ol>` with `variant` `compact` (list cards)
  or `vertical` (detail dialogs); it exports `statusText()` for row `aria-label`s.
- `ClientPurchaseModal` confirms a payment only when the row was saved. It keeps
  the form on failure and shows a separate alert when the row saved but the
  totals write failed. Extra-fee submits do not yet do this (see §14).
- Product cards show the purchase count and a status line (none / awaiting payment /
  all paid) only once that product's purchases have loaded.
- `SuggestedProductsCarousel` reports `onAvailabilityChange`, so the customer's
  empty purchases state points to it only when suggestions are on screen.

### 10.4 Helpers

- **`formatCurrency(value, locale = 'es-CO')` — `src/helpers/currency.ts`.** Formats
  whole-peso amounts the Colombian way by default (`.` thousands separator, no
  decimals) using `Intl.NumberFormat(locale, { maximumFractionDigits: 0 })`.
  `null`/`undefined` render as `"0"`. The `locale` parameter is what makes the
  English side read naturally: `formatCurrency(180000) === "180.000"` (es-CO) while
  `formatCurrency(180000, 'en-US') === "180,000"`. The hook that supplies the active
  locale is `useFormatters()` (§10.2) — components do not pass it by hand.
- **`formatDate(value, locale = 'es-CO')` — `src/helpers/date.ts`.** Short label via
  `Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })`
  → `"4 de oct de 2026"` (es-CO) / `"Oct 4, 2026"` (en-US); the exact wording is
  ICU-provided. Accepts both shapes Supabase returns: a `date` column
  (`"2026-10-04"`) and a `timestamptz`. A bare `YYYY-MM-DD` is parsed as *UTC*
  midnight by `Date`, which would render as the previous day anywhere west of
  Greenwich (Colombia is UTC-5), so a 10-character value gets an explicit
  `T00:00:00` appended and is read as local midnight. Returns `null` for missing
  or unparseable input so callers can drop the line instead of printing
  `Invalid Date` (used by `SalesSection`).
- **`computePurchaseTotals(payments, extraFees, agreedFees)` — `src/helpers/purchaseTotals.ts`.**
  The money math behind the progress bar, with no database trigger. Sums payments
  into `amount_paid_so_far` and extra fees into `extra_charges_total`, then derives
  `is_fully_paid` from `agreed_fees + extra_charges_total`. Pure and unit-tested.

### 10.5 Styling

| File | Purpose |
| :-- | :-- |
| `src/styles/theme.css` | **Single source of truth** for the design system, imported once by `Layout.astro`. Holds the tokens (color, type scale, spacing, elevation, motion), the globals (`box-sizing`, `body` typography, `:focus-visible`, `prefers-reduced-motion`, `.skipLink`, `.spinner`, `.tabular`, `.textMuted`) **and the shared components**: the form primitives (`.fieldGroup`, `.label`, `.input`, `.textarea`, `.fieldHint`, `.fieldError`), the button set (`.btnPrimary`/`.btnSecondary`/`.btnGhost`/`.btnDanger`/`.btnIcon`/`.btnGhost--danger` plus the `.btnSm`/`.btnLg` size modifiers), the language switch (`.langSwitch` + `.langSwitchOption`, whose pressed state is styled off `[aria-pressed='true']`), the loading placeholders (`.skeleton`, `.skeletonLine` + its `--short`/`--title`/`--label`/`--value`/`--meta` widths, `.skeletonText`, `.skeletonBlock` — a shimmer that `prefers-reduced-motion` stills), `.card` and the foldable `.collapsibleCard*` (header, trigger, title, meta, chevron, actions, body), `.badge` + its six modifiers, `.banner`, `.emptyState*` and `.statusMessage`. It also owns **motion**: the `--duration-*` / `--ease-*` tokens, the `riseIn` entrance utility, and the `prefers-reduced-motion` override that collapses every duration to nothing. Token rationale lives in `DESIGN.md`. |
| `src/styles/dashboard.css` | Dashboard **layout** + dashboard-only classes: `pageContainer`, `topBar`/`topBarLogo`/`userEmail`, `mainContent`, `pageHeader*` (`.pageHeaderText .title` steps 24px → 32px at `640px`; `.pageHeaderActions` centres the refresh/close buttons against the taller CTA), `dashboardBanner` (a `.banner` from theme.css), `productsGrid` with the `product*` card parts (`.card.productCard` is the button surface itself — tighter `--space-12` padding, `productHeader`, `productName`, `productCardMeta`, `productValue`, `productPurchases`, and the bleeding `productImage`), the `productDetail*` internals of the product dialog (image, label/value ledger, stacked description row, full-width primary action + button row), the `purchases*` / `payments*` / `payment*` modal internals (`.purchaseCard` is now a whole-card `<button>` that scales on hover; `.purchaseHeader` puts the name block beside the badge, `.purchaseTitleBlock` stacks the client name over the phone), `modalOverlay`, `formCard`/`formCardHeader`/`form`/`confirmMessage`/`confirmCard`/`buttonGroup`, `fileInput`/`imagePreview*`/`imageRemoveBtn`, `tabList`/`tab`/`tabPanel` (the two-tab nav — a hairline-ruled strip whose active tab is underlined in the accent via `[aria-selected='true']`, and the panel that rests `hidden`), `dashboardSections`, `collapsible*` (heading, trigger, title, meta, chevron, body, and the `.collapsibleBodyInner` padder that lets the fold reach a true `0`), the dialog animations (`fadeIn` / `slideUp` on open at `--duration-slow`, `fadeOut` / `slideDown` under `.modalOverlay--closing`, held with `forwards` until React unmounts), and `salesList` with its `sale*` rows (`saleRow`, `saleMain`, `saleClientName`, `saleMeta`, `saleSide`, `saleMoney`, `saleMoneyTotal`). Layout-only modifiers on the shared buttons (`btnRefresh`, `btnClose`, `purchasesNewBtn`, `paymentSubmitBtn`, `rowRemoveBtn`, `productDetailPrimary`, `productDetailButtonRow`) also live here. Each interaction state (hover/active/focus) sits next to the class it belongs to. Imported by `dashboard.astro`. |
| `src/styles/loginModal.css` | Login screen layout only: `authShell`, `authHero`, `authLogo`, `authEyebrow`, `authWordmark`, `authCard`, `authHeader`, `authTitle`, `authSubtitle`, `authForm`, `submitBtn`. It defines **no palette of its own** — colors and type come from `theme.css`. Imported by `index.astro`. |

There is no CSS framework and no `@apply`/utility layer — components reference the
shared class names above. Tokens live in `theme.css`; page stylesheets own layout.

## 11. Build & deployment

```sh
npm run build      # → dist/  (verified: 3 static pages, ~0.9 s)
npm run preview    # preview the built output
```

The target is a **Vercel static deployment**: static files on the CDN, no functions,
no server. A build at the last documented commit produced `.vercel/output/` using the
**Build Output API v3**:

| Path | Contents |
| :-- | :-- |
| `.vercel/output/static/` | `index.html`, `dashboard/index.html`, `404.html`, `favicon.*`, the logos and background image, and hashed `_astro/*` CSS/JS bundles. |
| `.vercel/output/config.json` | `handle: filesystem` → immutable `cache-control` for `/_astro/*` → a `404` fallback. No route targets a function. |
| `.vercel/output/functions/` | **Does not exist.** This is the proof that no Serverless/Edge function is created. |
| `.vercel/output/server/` | Empty directory emitted by the adapter; nothing is shipped from it. |

`@astrojs/vercel` is configured but **unnecessary for static output** — a plain
`astro build` would deploy identically. It is kept so that adding SSR later does not
require re-plumbing, and it is the thing that makes `.vercel/output` (not `dist/`) the
artifact Vercel consumes. `.vercel/`, `dist/` and `.astro/` are git-ignored and untracked.

### What keeps it static

All of the following are true today. Any one of them breaking turns the deploy into
something that consumes compute:

- `output` is unset, so Astro's default `'static'` applies.
- Both routes are static; all interactivity is inside `client:*` islands, so nothing
  is rendered at request time.
- No `src/middleware.ts`, no `src/pages/api/*`, no `prerender = false`, no Server
  Actions.
- No `astro:assets` usage, so the adapter adds no image-optimization route.
- The build never calls Supabase (the app is a client-side SPA), so it is
  deterministic and can run offline.
- **i18n changes none of that.** Both locale files are bundled modules and the
  language is a runtime `localStorage` preference: no fetch at build or run time,
  no new route, no `PUBLIC_*` variable, no function (§8).

### Bundle budget

The dashboard island's JS is the thing to watch, because i18next is the largest
dependency added since the baseline. Measured with `npm run build` at `aab7385`
and after the i18n pass (uncompressed / gzip over `_astro/*.js`):

| | Baseline | After i18n |
| :-- | :-- | :-- |
| **Eagerly preloaded by `/dashboard`** (`client` + `dashboardApp`) | 223 KB / 67 KB | **203 KB / 63 KB** |
| Whole island payload (every chunk it can load) | 443 KB / 125 KB | 510 KB / 150 KB |
| Shared vendor chunk (Supabase; + i18next after) | 212 KB / 55 KB | 272 KB / 74 KB |

The **ceiling is 250 KB uncompressed for the eagerly-loaded dashboard JS** — the
figure to compare is the first row, and it went *down* (−20 KB) because the dialogs
became `lazy()` chunks (Phase A) while i18next (+60 KB) landed in the shared
vendor chunk. The fallback recorded in the plan (dropping `react-i18next` for a
`useSyncExternalStore` bridge over `i18next`'s own `t()`, ~10 KB saved) was
therefore **not needed** — decided on the real number, not in advance.

The vendor chunk (`client` for React DOM, `ui` for Supabase + i18next) has never
been split, so the *whole-island* figure is what a user on a slow link eventually
downloads; it grew ~67 KB raw / 25 KB gzip. Only the ceiling is enforced, because
the island cannot render at all without the vendor half.

### Deploying

No `vercel.json` is needed: Vercel's Astro preset runs `npm run build` and reads
`.vercel/output`. `engines.node` is `>=22.12.0`, satisfied by Vercel's Node 22 image
(local: v22.20.0). Checklist for a deploy:

- [ ] `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_KEY` set on the Vercel project for
      **Production and Preview**. `PUBLIC_*` values are inlined at build time, so
      they cannot be added after a build.
- [ ] `npm run build` green, and `.vercel/output/functions/` still absent.
- [ ] **RLS verified** on every table (including `profiles`, `custom_articles_orders`
      and `articles_orders_payment_track`) and the storage bucket — a static SPA has
      no server to enforce authorization ([§14](#14-known-issues--tech-debt)).

## 12. Developer & AI tooling

The repo carries configuration for several AI coding assistants, most of it committed in
`b698b2b "created set up files for external AI tools"` — the subagent set described below
was added later:

| Path | What it is |
| :-- | :-- |
| `AGENTS.md` | Contributing/agent guidance: project reference, the non-negotiable **shipping constraint** (static-only frame, see above), design system, dev server in background mode, how UI changes are verified, Astro doc links. |
| `prompts/` | The prompt chain for planned agent work, named `PROMPT-NN-UPPERCASE-NAME.md`. `PROMPT-01` records the baseline (done); `PROMPT-02` covers the §14 fixes. |
| `DESIGN.md` | The design contract for this repo: tokens, type scale, component stylings, states, layout, do's/don'ts and a pre-flight checklist. |
| `.agents/skills/` | Vendored agent skills — Supabase (`supabase`, `supabase-postgres-best-practices`) plus design (`web-design-guidelines` from `vercel-labs/agent-skills`, `redesign-existing-projects` from `Leonxlnx/taste-skill`). |
| `skills-lock.json` | Lockfile for the above (sources + content hashes; see §14 for the two entries without a hash). |
| `.agents/codegraph.md` | CodeGraph usage guide — when to prefer structural search (`codegraph_*`) over grep. |
| `.agents/agents/` | Project **subagents** — one `.md` per agent (YAML `name`/`description` + system prompt). See *Subagents* below. |
| `.codegraph/` | CodeGraph index for this repo (`config.json` + `.gitignore` are committed). |
| `.mcp.json` | Cross-tool MCP config (Claude Code, Cursor, Windsurf, Roo, Codex CLI, …) registering the `codegraph` server over stdio. |
| `opencode.json` | OpenCode project config — registers the `codegraph` MCP server under `mcp.servers`. |
| `.github/workflows/ci.yml` | CI quality gate: `tsc` + `astro check` + `vitest` + `build` + the static-only assertion, on every push and PR. |
| `.github/workflows/deploy.yml` | Deploys the static output to Vercel on push to `master` (needs `VERCEL_TOKEN` / `VERCEL_ORG_ID` / `VERCEL_PROJECT_ID` secrets). |

### Subagents

Five project subagents live in `.agents/agents/`. They exist so independent work runs **in
parallel** in isolated contexts instead of serially inside one conversation: the main agent
can edit while `ui-verifier` checks the layout against `DESIGN.md` and `docs-sync` checks the prose, and none
of those three need the others' context. Delegating also keeps large command output (build
logs, DOM dumps) out of the main context.

| Agent | Delegate to it when | Writes files? |
| :-- | :-- | :-- |
| `gate-verifier` | After any code, config, dependency or style change, and before every commit. Runs `npx tsc --noEmit`, `npm run build`, the static-artifact shape check (no `functions/`, no function route in `config.json`) and the static-only source checks, then reports PASS/FAIL with raw evidence. | No — read-only. |
| `ui-verifier` | After touching `src/components/*.tsx`, `src/styles/*.css`, `src/pages/*.astro` or `src/layouts/*`. Reviews the change against `DESIGN.md` by **reading the source — it never renders or simulates a browser**: targets ≥ 44 px, visible focus ring, contrast via tokens, disclosure ARIA + resting `hidden`, reduced motion, durations/easings traced to tokens. | No — read-only. |
| `docs-sync` | After any change to components, hooks, repositories, routes, styles or tech debt, and after every commit. Audits `DOCUMENTATION.md` / `DESIGN.md` / `CHANGELOG.md` against the code and fixes the drift: stale routes, data model, hook rows, §14 items, §15 history, the date stamp. | Yes, docs only. |
| `data-layer-reviewer` | After touching any repository, hook, query or type. Reviews against the vendored Supabase skills: single client, `RepoResult<T>` never throwing, loading/error states, N+1, cascade assumptions, RLS. | No by default. |
| `commit-steward` | Once changes are verified. Stages **explicit paths** (never `git add -A`, so `dist/` stays out of history) and writes the Conventional-Commits message, including the git-pager and heredoc workarounds this terminal needs. | Commits; does not author code. |

A subagent's `description` field is what drives delegation, so each one is phrased as *when*
to use it and includes "use proactively". Keep them focused on one job each — an agent that
does two things is picked for neither.

### Design tooling

Of the five resources in the shared design-plugin set, three were adopted for
the design-system pass and two were deliberately not:

| Resource | Status |
| :-- | :-- |
| Taste Skill → `redesign-skill` | ✅ Vendored as `.agents/skills/redesign-existing-projects`. Supplied the audit-first protocol: scan → diagnose → fix, in a fixed priority order. |
| Vercel Web Design Guidelines | ✅ Vendored as `.agents/skills/web-design-guidelines`. It fetches the canonical rule list at review time and reports findings as `file:line`. |
| Awesome DESIGN.md | ✅ Adopted as a *convention*: `DESIGN.md` (how it should look) sits alongside `AGENTS.md` (how to build). |
| Playwright CLI | ➖ Not installed, and not wanted: UI is verified from the source, not by rendering it. |
| Image to Code | ➖ Not used. It requires generating design images first; there are no mockups for this app and no image-generation tool in this environment. |

The pass followed the redesign skill's priority order: font swap → color cleanup →
hover/active states → layout & spacing → loading/empty/error states → typography
polish.

### CodeGraph MCP

A CodeGraph MCP server (`codegraph_*` tools) is configured to give agents a
tree-sitter knowledge graph of the TypeScript code. Because CodeGraph only parses
**code** files, `.astro`, `.css` and `.svg` are **not** in the index — searches for
those still need normal text search.

The server is wired up in-repo by two config files, so any MCP-capable assistant that
opens this project picks it up automatically:

- `.mcp.json` — the cross-tool `mcpServers` shape (Claude Code, Cursor, Windsurf, Roo,
  Codex CLI, …): `command: codegraph serve --mcp`.
- `opencode.json` — OpenCode's `mcp.servers` entry (OpenCode does not read `.mcp.json`).

`serve --mcp` resolves the project from the client's `rootUri`, so neither file hard-codes
a path. Requires the `codegraph` CLI on `PATH` (`npm i -g codegraph`).

To (re)build the index for this repo:

```sh
codegraph init -i        # parse + index, writes .codegraph/
codegraph status         # confirm the index is up to date
```

### Continuous integration

Two GitHub Actions workflows, both targeting the `master` branch:

- `ci.yml` runs the shippable-by-default gates (types → `astro check` → tests → build → the
  static-only assertion) on every push and pull request. It uses placeholder `PUBLIC_*` values
  so the gate stays hermetic — no Supabase credentials or secrets required.
- `deploy.yml` deploys the built output to Vercel on push to `master`, via `vercel pull` →
  `vercel build` → `vercel deploy --prebuilt --prod`. It needs three secrets (`VERCEL_TOKEN`,
  `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`) and the `PUBLIC_*` vars set on the Vercel project. A
  dashboard-side Vercel↔GitHub integration achieves the same auto-deploy without any committed
  workflow.

## 13. Current status & validation

| Check | Result |
| :-- | :-- |
| `npm run build` | ✅ passes — 3 static pages (`/index.html`, `/dashboard/index.html`, `404.html`), ~0.9 s. |
| Dev server | `npm run dev` → `http://localhost:4321` (or `astro dev --background`). |
| Types | ✅ `npx tsc --noEmit` clean, `npm run check` (`astro check`) → **0 errors, 0 warnings** (57 files; 5 hints, all pre-existing — four deprecated `FormEvent`s and one unused `React` import). |
| Tests | ✅ `npm test` (`vitest run`) → **43 passing** across 9 files: the pure helpers (`formatCurrency` incl. its `en-US` branch, `formatDate`, `sanitizeSegment`/`getPath`, `getProductImagePath`), the `RepoResult` contract, and the i18n rules (key/plural/empty-string parity **both directions**, placeholder + interpolation parity, the singleton's init order — stored → browser→ `es` — `resolveLanguage`/`normaliseLanguage`, the storage round-trip, and a storage that throws). Node environment, Supabase mocked, hermetic. |
| i18n | ✅ ES/EN, static default `es`, persisted in `localStorage['cupos.lang']`; `Layout.astro`'s three shell strings swap through its inline script. Verified by reading the source + the rules above (no browser simulation) — the interactive toggle needs a manual pass (`plan.md` Phase B gate). |
| Lint / format | ❌ no ESLint/Prettier config yet (see [§14](#14-known-issues--tech-debt)). |
| CodeGraph index | ✅ built (`.codegraph/`), MCP handshake verified. |
| Visual check | ✅ By reading the source: values traced to `theme.css` tokens, layout rules read from the stylesheets. No browser is simulated. |
| Motion check | ✅ By reading the source: durations/easings come from the `--duration-*` / `--ease-*` tokens with `EXIT_MS` in `usePresent.ts` kept in sync with `--duration-base`, and both JS drivers branch on `prefers-reduced-motion`. |
| Static output | ✅ `.vercel/output/static/` written, `.vercel/output/functions/` absent. |
| Design system | Tokens in `src/styles/theme.css`, contract in `DESIGN.md`. Cross-screen primitives live in `src/components/ui/` and are imported from its barrel (§6). |
| Bundle shape | The dashboard's eagerly-loaded JS is **203 KB** (ceiling 250 KB); every dialog is a separate `lazy()` chunk. See §11 *Bundle budget*. |

## 14. Known issues & tech debt

Ordered roughly by how much they matter:

1. ✅ **`.env` untracked; guarded env.** `git rm --cached .env` has been run and
   `.env` is in `.gitignore` (the file stays on local disk). It only ever held
   `PUBLIC_SUPABASE_URL` + `PUBLIC_SUPABASE_KEY` — a *publishable* key, not a
   `service_role`/secret key (verified: no secret key anywhere in the repo). Since
   `PUBLIC_*` values are inlined into the client bundle regardless, this is not a
   leak; but it means **RLS is the only thing protecting the data**. The guard in
   `src/lib/supabase.ts` is now loud *and* legible: it names the missing variable,
   paints a Spanish `role="alert"` banner into `#main` when a document exists, then
   throws so the build fails too. **Remaining precondition:** set both vars on the
   Vercel project (Production + Preview) before the first deploy.
2. **"Mis ventas" reads the whole table.** `fetchAllPurchases()` pulls every row
   of `clients_purchases` with its product embedded — on mount and on every
   refresh (`handleRefresh` re-reads it alongside the products). There is no
   `limit`, no range and no pagination, and the list renders one row per purchase.
   Fine at this scale, not forever: add a limit or paginate before the table gets
   real. (The old duplicate-`GoTrueClient` issue is gone — `src/lib/supabase.ts`
   is now the only client instance.)
3. ✅ **Generated artifacts are ignored/untracked.** `.gitignore` now lists
   `.vercel`, `node_modules`, `.astro/`, `dist/`, `.env` and `.env.local`;
   `git rm -r --cached .astro dist` and `git rm --cached .env` have been run, so the
   tree no longer churns with build/dev output or carries the env file.
4. **Auth is client-side only.** No `src/middleware.ts`, so the `/dashboard` HTML
   shell is publicly served and the redirect happens in the browser. The real
   security boundary is **Row Level Security** — make sure RLS is enabled and
   correct on `products`, `clients_purchases` and `purchases_payments` (and on the
   `products-images` bucket).
5. **"Mis ventas" is read-only.** The list is where the outstanding work is
   visible, but none of it is actionable: to fix a client name, change a fee or
   register a payment you have to find that product in "Mis productos" and open
   its Compras modal. A row action (or a link that opens the right modal) would
   remove the hunt.
6. **Payment edit is unreachable.** `usePurchasePayments().updatePayment` exists but
   no UI calls it; payments can only be added or deleted.
7. **Delete confirmation is consistent for data, not for images.** Purchases and
   payments now go through `ConfirmModal` (like products). The image-remove button
   in the product modal still deletes immediately — the image is re-uploadable, so
   this is low-severity, but an undo would be better.
8. ✅ **Dead code removed.** The Astro starter leftovers (`Welcome.astro` plus its
   `astro.svg`/`background.svg`) and the stray `arroyo_heydi_-_mileage.pdf` have
   been deleted, and the leftover `console.log` in `authGuard.tsx` is gone. Keeping
   the tree free of unrouted files is now a review habit rather than an open item.
9. **Errors are only partly surfaced.** Each hook stores an `error` string, and the
   dashboard now renders both the product error and the purchases error (in its
   own section). Image and payment failures are still silent — `PurchasesModal`
   never receives an `error`, even though every mutation returns one.
10. ✅ **Quality gates started.** `npm run check` (`astro check`) and `npm test`
    (Vitest, 19 tests over the pure helpers and the `RepoResult` contract) exist and
    pass, alongside `npx tsc --noEmit`. **Still open:** no ESLint/Prettier, and
    nothing wires these gates into CI yet.
11. ✅ **Package metadata fixed.** `package.json` now says `"name": "cupos-sitio-web"`
    with a `description` (still no `license` field).
12. **Vendored design skills have no pinned hash.** `web-design-guidelines` and
    `redesign-existing-projects` were added to `skills-lock.json` with their source
    and skill path but **without** a `computedHash` — the algorithm behind the
    Supabase entries isn't reproducible from the file contents (it is not a plain
    `sha256` of `SKILL.md`), and inventing a value would be worse than omitting it.
    A skills CLI may therefore treat them as unpinned.
13. **The display font is remote.** `Layout.astro` loads Outfit from Google Fonts,
    which adds a third-party request and network dependency for the intended look;
    the system fallback stack is what renders offline.
14. **Two colour sources remain possible.** `loginModal.css` no longer defines its own
    palette, but nothing *enforces* that — a future edit could reintroduce local
    tokens. Worth a lint rule if the CSS grows.
15. ✅ **The 404 route points at a real file.** `src/pages/404.astro` emits
    `404.html`, so the adapter's
    `{"src":"^/.*$","dest":"/404.html","status":404}` route now lands on an
    intentional Spanish "not found" page instead of Vercel's generic error.
16. **`allowScripts` in `package.json` is inert here.** npm 10.9.3 (installed locally
    and bundled with Vercel's Node 22 image) does not read that field, so it is
    ignored on both sides; it does not affect the deploy either way.
17. **The `404` page's body copy is Spanish-only.** `src/pages/404.astro` has no
    island, so it cannot call `t()` — an English visitor who mistypes a URL gets a
    Spanish "No encontramos esta página" card. Its `<title>`/`<meta>` *do* swap
    (they come from `Layout.astro`'s shared `data-*-en` payload, verified in the
    built `404.html`), so the gap is only the heading, body and CTA. Accepted:
    one more island for a route that should be rare costs more than it fixes, and
    the page is statically correct either way.
18. **Repository error strings are Spanish-only and untranslated.** The
    `__NOT_FOUND__`-style sentinels and the messages built in
    `src/repositories/*` do not go through `t()` — they predate the i18n pass and
    are surfaced verbatim in the dashboard's `role="alert"` banners. Moving them
    into the resources (`t('errors.…')`) is the next i18n step; the parity test
    would then guard them automatically.
19. **The dashboard's `client` chunk (React DOM, 184 KB) is still the single
    largest script** and has never been code-split. It is not urgent (the island
    cannot render without it), but it is the reason "whole island payload" in §11
    is much larger than the eager figure the ceiling measures.
20. **No `lint` on copy.** Typed keys via `CustomTypeOptions` and the parity test
    catch *missing/extra* keys, but nothing detects a hardcoded Spanish sentence
    left in a component. A lint rule (or a grep-based CI check) would; there is no
    ESLint yet (§14.13).

**Design refresh follow-ups.** When a payment or fee is saved or deleted but
`updateTotals` fails, the purchase totals stay stale until the next payment or
fee mutation recomputes them.

## 15. Git history

| Commit | Subject |
| :-- | :-- |
| `dbcd8e2` | initalized Astro project *(sic)* |
| `fbd15ff` | created login module and started building dashboard page with Auth guard and Auth context to handle session |
| `2e0b0c6` | feat: add hooks for managing client purchases, product images, and purchase payments |
| `3e20ddc` | feat: add confirmation modal for product deletion |
| `7b72590` | feat: implement product image component and currency formatting helper |
| `d5f3cb0` | chore: stop tracking node_modules |
| `b698b2b` | created set up files for external AI tools |
| `f36b6a1` | feat: overhaul design system and guidelines |
| `66f2031` | feat: add collapsible dashboard sections and read-only Mis ventas |
| `2f2d731` | docs: bring the git history table up to date |
| `09026ff` | chore: add project subagents for parallel verification |
| `21231c0` | Refactor code structure for improved readability and maintainability |
| `390fccf` | Add UXonFly design system documentation for consistent UI guidelines and updated the project to follow them. |
| `9ea91d7` | feat: add collapsible panel and presence hooks for UI components |

Rows list feature and scaffold commits; documentation-only commits are not tracked
here.

So the app was built in this order: **Astro scaffold → auth + login → data hooks →
UI polish (confirm modal, images, currency) → repo hygiene (`node_modules`) → AI
tooling → design system → dashboard sections + repository layer → reusable
primitives (`Button`, `CollapsibleCard`, `AddPurchaseModal`) → motion (a presence
hook for dialogs, an animated fold for disclosures) → design-system primitives
(`ui/` barrel, skeletons, lazily-loaded dialogs) → ES/EN i18n.** The domain model
(products → purchases → payments) and the storage layer have existed since `2e0b0c6`.

`9ea91d7` is a single commit that carries **two** passes — the reusable
primitives (documented in `CHANGELOG.md` under "General UI components") and the
motion work on top of them. Prefer splitting them in future; one commit that
changes both the component API and the animation contract is harder to review
and, worse, to revert.

## 16. Suggested next steps

Roughly in priority order:

> **Roles & custom-orders — ✅ shipped.** `authContext` exposes `role`, `dashboardApp`
> branches to `CustomerDashboard` (read-only) vs `Dashboard` (admin), and the admin
> has a "Pedidos personalizados" CRUD. **Remaining:** run the DB fixes in
> `admin_customer_profile_handling_refactor.md` §1 (drop the `profile_id` defaults,
> uppercase `is_admin()`, the polymorphic CHECK, RLS for the two new tables, the
> `payments_select_own` fix, and the `handmade-article-images` bucket) **plus the
> customer read policies for both image buckets now documented in `SCHEMA.md` §6**
> (the `products-images` authenticated-read policy and the
> `handmade-article-images` select-own policy).

1. **Security pass:** ✅ `.env` untracked. Still to do: enable/verify **RLS** on all
   three tables and the storage bucket, set the Supabase env vars on the Vercel
   project, and decide whether `/dashboard` needs server-side protection
   (middleware) instead of a client redirect.
2. ✅ **Consolidated.** `src/lib/supabase.ts` is now the only client instance and
   nothing but `src/repositories/` imports it. The next step along that line is
   generated database types (`supabase gen types`) so the row interfaces in §10.1
   stop being hand-written.
3. ✅ **Artifact churn stopped:** `.astro/`, `dist/` and `.env` are ignored and
   untracked.
4. **Quality gates:** ✅ `astro check` via `npm run check` and a Vitest setup
   (`npm test`, **43 tests / 9 files**) now cover the pure helpers (`formatCurrency`
   incl. `en-US`, `formatDate`, `sanitizeSegment`, `getProductImagePath`), the
   `RepoResult` contract, and the i18n rules (locale parity both directions,
   placeholders, the singleton's init order, `resolveLanguage`, storage). Still
   open: **ESLint + Prettier**,
   and running the gates in CI (a GitHub Action that runs `check` + `test` + `build`).
5. **i18n follow-through:** ✅ ES/EN with a persisted choice on both screens.
   Still open: the repository error strings and the `404` copy are Spanish-only
   (§14.17–§14.18), and nothing lints for a hardcoded sentence (§14.20).
6. **UX consistency:** ✅ purchase/payment deletion now confirms through
   `ConfirmModal`, and both dashboard sections render their own `errorAlert`.
   Still open: image and payment failures are swallowed, `updatePayment` is
   unwired, and the sales list has no actions of its own.
7. **Cleanup:** ✅ the debug `console.log` and the stray `localStorage` write are
   gone, and the unused Astro starter page (`Welcome.astro`) with its
   `astro.svg`/`background.svg` assets and the stray PDF have been deleted.
   Still open: fix `package.json` metadata (§14.11).
8. **Extend the docs:** record the actual Supabase schema (SQL migrations) so this
   file stays the single source of truth.
9. **Design-system follow-through:** ✅ cross-screen primitives live in
   `src/components/ui/` behind a barrel. Still open: the login screen and the
   dashboard field markup is still written twice — extract it the same way `Modal`
   was extracted.
10. **Production readiness:** ✅ `src/pages/404.astro` (§14.15), ✅ loud env guards
    (§14.1). Still to do: set the Supabase vars on the Vercel project before the
    first deploy — then run the [§11](#11-build--deployment)
   checklist.

---

*Generated by documenting the codebase at commit `b698b2b`, then extended with the
design-system pass (see `DESIGN.md`). If you change the architecture, update §6–§10
and bump the "Last documented" line at the top.*

