# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary — the operator/owner of "Corazon de melon".** One person running a
  small reseller business that books **cupos** (reservation slots) for limited
  Monster High items. They work from a **phone, one-handed, often in a hurry**,
  logging reservations, client purchases, payments, fines, and off-website custom
  orders. Speed and clarity outrank expression.
- **Secondary — the customer.** A read-only "my purchases / my orders" view of
  their own balances and paid state. They cannot create, edit, or delete anything;
  Row Level Security is the actual boundary.

## Product Purpose

A private admin web app for managing **cupos** — reservation slots for limited
Monster High items — sold by a single reseller. It tracks the full money life of
each reservation: the catalog item, the client's purchase, every payment received,
fines owed, and a shipping lifecycle. Off-website custom orders ("pedidos
personalizados") get their own list with a binary paid/agreed-price state. Success
is one operator holding a clear, always-current picture of who has reserved what,
who has paid, and what is still owed — plus each customer seeing their own slice.

## Positioning

It is not a generic storefront or CRM. It is a reservation-slot ledger for a
specific reseller: the **cupo** model (a limited item reserved by a specific
client, with an agreed fee and a running paid total) is the mechanism a
neighboring product could not truthfully copy. Its second defining claim is that
the **customer sees their own balances** through a read-only view, not by asking
the operator.

## Operating Context

- Money is **whole Colombian pesos**, no decimals.
- Spanish is primary (locale `es-CO`); English is a full secondary (`en-US`).
- Purchases carry a **shipping lifecycle** (shipped to an overseas locker → at
  locker abroad → shipping to Colombia → at Colombia → shipping to client →
  delivered).
- **Fines ("multas")** are money owed on top of the agreed fee, tracked separately.
- Custom orders arrive **off-website** (WhatsApp / phone) and are entered by hand.
- A shipping-stage enum, per-purchase agreed fees, and per-order money state are
  the day-to-day vocabulary.

## Capabilities and Constraints

- **Two roles** — `admin` (full dashboard) and `customer` (read-only self-service) —
  resolved from `profiles.role`; **RLS is the security boundary**, the frontend
  role-branching is UX only.
- **No business-logic triggers/functions in Postgres.** Purchase totals and
  paid state are computed client-side and written back by the app.
- **Static deploy only** (Vercel). No server compute, hermetic build, no
  build-time network. Config via `PUBLIC_*` env vars inlined at build time.
- **Images are private** storage buckets; every read is a short-lived signed URL.
- Two languages ship as bundled resources (no fetch); Spanish is the static default.
- Terminology: **cupo** (reservation slot) · **producto** (catalog item) ·
  **compra** (client purchase) · **pago** (payment) · **multa** (fine) ·
  **pedido personalizado** (custom order).
- **Open decision:** whether the read-only customer view grows into a public
  storefront / marketing site has been flagged as *possible*, not committed.

## Brand Commitments

- **Business name: "Corazon de melon".** This is the primary identity for any
  future public surface; treat it as the shop name rather than an internal codename.
- The applied visual identity is a **Monster High theme**: the brand accent is the
  Monster High violet (`#522e93`), taken from the client's logo, and Monster High
  logo assets are used in the login and dashboard. The incumbent visual world is
  documented in `DESIGN.md`.
- Spanish-first voice; no formal tone guidelines beyond the shipped ES/EN copy.

## Evidence on Hand

- Monster High logo assets in `public/` (`monster-high-logo.png`,
  `monster-high-logo-color.png`), favicons.
- No testimonials, case studies, press, or real customer data are available — and
  none should be fabricated by future work.

## Product Principles

1. **Money clarity before decoration.** The ledger must always answer "who
   reserved what, who paid, who owes" unambiguously; totals are never approximate.
2. **One-handed phone speed.** The operator uses this in a hurry, often with one
   hand; tap targets and scannability beat ornament.
3. **The real user's context is law.** Spanish-first, whole Colombian pesos,
   shipping stages and fines are the operator's world — copy and formats follow it.
4. **RLS is the boundary.** The database enforces what each role can see; the
   frontend only reflects it.
5. **Shippable as static.** Any change must keep the one-command static deploy
   intact, or it is not finished.

## Accessibility & Inclusion

- Standard web accessibility (focus management, ARIA, `prefers-reduced-motion`,
  contrast) is a committed baseline and is specified in `DESIGN.md`.
- No product-specific accessibility requirement beyond that baseline has been
  established.
