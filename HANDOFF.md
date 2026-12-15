# Ai Paladini — Transformation Handoff & Execution Tracker

## Project Overview
Luxury digital menu & staff control platform for **Ai Paladini** (Taormina, Sicily).
Stack: Node.js, Express, Mongoose (MongoDB Atlas), JWT (HTTP-only cookies), Multer + Cloudinary, QRCode.

---

## Initial Codebase Audit Findings

### 1. `server.js`
- **Hardcoded Secret:** `const SECRET = 'ai-paladini-secret-2026';` on line 14 must be loaded from `process.env` (`TOKEN_SECRET` / `SECRET` / `JWT_SECRET`).
- **Missing HMAC Verification in `GET /api/session`:** Currently parses `payload.expiry.signature` and checks `expiry`, but never verifies the HMAC signature! Must verify HMAC-SHA256 using `crypto.timingSafeEqual` and reject `NaN` expiry.
- **Missing Cocktails QR Endpoint:** Need `GET /api/admin-qr-cocktails` (protected by `requireApiAdmin`) returning `{ scanUrl, qrDataUrl }` for `/scan?menu=cocktails`.
- **Broken Image Update Parameter (`POST /api/menu/update-image`):** `server.js` destructures `{ id, imagePath }`, while `admin.html` sends `{ id, image }`. Fix to accept `imagePath || image` (plus optional dietary fields).
- **Proxy & Localhost Cookie Compatibility:** `app.set('trust proxy', 1)` needed so `req.protocol` reflects HTTPS behind reverse proxies (Render), and `adminToken` cookie `secure` flag should match HTTPS (`req.secure || req.headers['x-forwarded-proto'] === 'https'`) so localhost HTTP login works cleanly.
- **Incomplete Edit/Add Fields:** `/api/menu/add` only saves `desc_it` & `desc_en` (missing `desc_es`, `desc_de`, `desc_fr`). Need `/api/menu/update-item` (and keep `/api/menu/update-price` compatible) so staff can edit `name`, `price`, all 5 language descriptions (`desc_it`, `desc_en`, `desc_es`, `desc_de`, `desc_fr`), dietary flags, and `image`.
- **Reordering Edge Case:** `/api/menu/reorder-items` can stall if two items in the same category share an identical `sortOrder` (e.g., `999`). Normalize category item `sortOrder` values cleanly before swapping neighbors.
- **Flyer QR Vector Endpoint:** Add `GET /api/flyer-qrs` returning razor-sharp SVG QR payloads for the 5 table flyer QRs (`main`, `cocktails`, `wine`, `desserts`, and Wi-Fi) for any resolved origin.

### 2. `public/menu.html`
- **Cocktails QR Isolation Bug:** `fetchMenu()` and `renderMenu()` only handle `wine` and `desserts`; `?menu=cocktails` currently falls into the main menu branch, AND `?menu=main` currently includes `cocktails`. Must enforce:
  - `main` (or omitted): excludes `wine`, `desserts`, and `cocktails`.
  - `wine`: only `wine`.
  - `desserts`: only `desserts` + `Colazione / Breakfast` (renamed to `Pasticceria / Pastries`, excluding `uova` and `omelette`).
  - `cocktails`: only `cocktails`.
- **Language Switcher Tab Bug:** `setLanguage()` overwrites tab labels by substring matching and does not preserve custom tabs or handle `cocktails` isolation. Use `data-tab-key` attributes cleanly.
- **Incomplete Anti-Screenshot / Content Protection:** Missing `-webkit-touch-callout: none`, keyboard shortcut blocks (`PrintScreen`, `Cmd/Ctrl+P`, `Cmd/Ctrl+S`, `Cmd/Ctrl+Shift+3/4/5`), `@media print { body { display: none !important; } }`, and auto-blur/privacy shield on `visibilitychange` / `window.blur`.
- **Luxury UI/UX Upgrades Needed:** Skeleton loading placeholders, sticky glassmorphic tab bar, interactive dietary filter pills (`All`, `🥕 Vegetarian`, `🌱 Vegan`, `🌾 Gluten-Free`) paired with live search, and sleek item detail modal.

### 3. `public/admin.html` & `public/login.html`
- **`login.html` Broken Logo:** References `/images/logo-text.png` which does not exist in `public/images/`. Use `/ai_paladini_logo_horizontal.png` and upgrade UI.
- **`admin.html` Missing Features:**
  - Missing **Cocktails QR** tab/card.
  - Missing **"Open Printable Table Flyer (PDF)"** button linking to `/flyer.html`.
  - `#manage-tabs` is hardcoded instead of dynamically loaded from `allTabs` (custom tabs didn't appear).
  - Missing up/down item reordering buttons wired to `POST /api/menu/reorder-items`.
  - Cannot edit item `name` or multilingual descriptions (`desc_it`, `desc_en`, `desc_es`, `desc_de`, `desc_fr`).
  - Inline quote bug in `onclick="... '${item.name}' ..."` breaks on apostrophes (e.g., `Beck's`).
  - Mobile responsiveness needs full overhaul for bar/phone/tablet use.

### 4. `public/flyer.html` & `.env.example`
- Both files need to be created from scratch.

---

## Execution Checklist

- [x] `HANDOFF.md` created
- [x] `.env.example` — Environment template for venue owner handover
- [x] `server.js` — Security fixes, `/api/admin-qr-cocktails`, `/api/flyer-qrs`, bug fixes, item edit/reorder hardening
- [x] `public/menu.html` — QR isolation, anti-screenshot/print/blur rules, skeleton loader, dietary filters, item detail modal, luxury UI
- [x] `public/login.html` — Fixed logo, luxury hospitality staff portal UI
- [x] `public/admin.html` — Cocktails QR, Flyer PDF CTA, item reorder buttons, full item & multilingual editor, mobile-first luxury dashboard
- [x] `public/flyer.html` — Print-ready A4 table flyer (text-only top logo, 5 QRs 3+2 layout, dynamic origin fallback)
- [x] Final verification & syntax/endpoint checks

---

## Verification Log
- `node --check server.js`: passed
- Inline `<script>` VM syntax compilation (`public/menu.html`, `public/admin.html`, `public/login.html`, `public/flyer.html`): all passed
- `QRCode.toString(..., { type: 'svg' })` & `QRCode.toDataURL(...)`: verified working with installed `qrcode@1.5.3`
