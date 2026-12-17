# For The Wynne — Brand Guidelines

> **Version 2.0 · November 2026** · Replaces the Ecletra brand (v1.2).
> This file is self-contained. Copy this `brand/` folder (from the website repo, `K33k0/forthewynne`) into any project (or paste this file into an AI assistant) to give it full brand context.

---

## Quick reference

| Item | Value |
| --- | --- |
| Name | **For The Wynne** (three words, each capitalised) |
| Short form | **FTW** |
| Domain | `forthewynne.uk` (always lowercase) |
| What it is | Personal brand with a portfolio, made by one person |
| Typefaces | Inter (main text; fallback: Arial, sans-serif) · JetBrains Mono (tagline, code-style accents) |
| Primary colour | Indigo `#4338CA` |
| Accent colour | Pink `#FF2D87` (reserved for the W) |
| Colour balance | About 70% indigo family, 30% pink |
| Primary logo | "FTW" with the W in pink, the tagline `> For The Wynne_` (JetBrains Mono) centred beneath |
| Icon / favicon | "FTW" monogram only |
| Tokens | `tokens.css`, `palette.json` (same folder) |

---

## 1. Brand foundations

**What it is.** For The Wynne is a personal brand and portfolio: one person's projects, software and creative work, in one place.

**The story.** The name is a pun. The surname Wynne sounds like "win", and "FTW" ("for the win") is gaming slang from the World of Warcraft era. Put together, "for the win" becomes "For The Wynne".

**The promise.** Honest, well-made work, shown plainly. Confident without being self-important.

**History.** The brand was previously Ecletra, an unused name with no customers or audience. Nothing needs to carry over except the colours and typeface.

---

## 2. Name usage

| Context | Correct | Incorrect |
| --- | --- | --- |
| Headings, body copy, page titles | For The Wynne | ForTheWynne, For the Wynne, FOR THE WYNNE |
| Web address | forthewynne.uk | ForTheWynne.uk |
| Short form, icons, handles | FTW | ftw, F.T.W., Ftw |
| First mention when FTW is used later | For The Wynne (FTW) | FTW with no context |

**Caution:** "FTW" on its own can be read as crude slang. Outside icons and favicons, show the full name beside or near it.

---

## 3. Logo system

There are two marks, and both use the same letterforms.

### Primary lockup
- **Custom lettering, not a font.** F, T and W are drawn by hand from straight strokes (the geometry is in `make_logo.py`).
- **One shared top bar** runs across the F and T and into the first stroke of the W.
- **The bar is a gradient:** it stays the same indigo as the F and T stems above them, then blends through violet to pink in the gap between the T and the W, so it is fully pink before it meets the W. On dark backgrounds the blend skips violet and goes straight from Indigo Light to pink, because violet is darker than both and shows as a dip. The F and T stems are indigo and the W is solid pink. The W is the pun on Wynne, and the bar draws the eye to it.
- **The whole mark is slanted 10° to the right** for forward motion.
- **The tagline is set like a terminal prompt in a monospace font:** `> For The Wynne_`, centred beneath. The `>` and the cursor `_` are pink; the words are Ink (Ink Light on dark).
- **The cursor blinks** like a console: on for 0.53 s, off for 0.53 s, a hard on/off with no fade. See *Blinking cursor* below.
- In the single-colour versions the gradient is dropped, and the connected bar alone makes the mark recognisable.
- Use it for the site header, social banner, CV, portfolio PDFs and anywhere with room.

### Monogram
- "FTW" only, with the same pink W.
- Use it for the favicon, app and home-screen icons, and social avatars.

### Approved variants
| Variant | F, T | W | Background |
| --- | --- | --- | --- |
| Dark (default) | Indigo Light `#8B83F5` | Pink `#FF2D87` | Charcoal `#0F1123` |
| Light | Indigo `#4338CA` | Pink `#FF2D87` | Cloud `#F4F5FF` |
| Single-colour white | White | White | Any dark |
| Single-colour dark | Ink `#171629` | Ink `#171629` | Any light |


### Blinking cursor
The `_` at the end of the tagline is the brand's one piece of motion.

- **Built in:** every lockup SVG blinks by itself, using CSS inside the file (`.cursor`, 1.06 s cycle, `steps(1,end)`). It works when the logo is placed with `<img>` or inline, with no extra code.
- **Accessibility:** the blink stops, with the cursor left visible, when the visitor has *reduce motion* turned on (`prefers-reduced-motion`).
- **Static uses:** in PDFs, print, PNG exports and the social card the cursor is simply shown solid. Never export it in its "off" state.
- **Where it blinks:** only in the logo, and at most once per page (normally the site header). Don't add blinking to other text, buttons or headings.
- **Elsewhere on the site:** the same prompt style (`> text_` with a blinking pink cursor) may be used for one hero line or a 404 page, with the same timing. Use this CSS:

```css
.ftw-cursor { color: var(--ftw-pink); animation: ftw-blink 1.06s steps(1, end) infinite; }
@keyframes ftw-blink { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ftw-cursor { animation: none; } }
```

### Files (`logo/`)
All letters are converted to vector outlines, so no font needs to be installed. Open `logo/preview.html` to see every variant together.

| File | Use |
| --- | --- |
| `logo.svg` | Primary lockup, for light backgrounds |
| `logo-dark.svg` | Primary lockup, for dark backgrounds |
| `logo-white.svg` | Single-colour white |
| `logo-ink.svg` | Single-colour dark |
| `ftw.svg` | Monogram, transparent background, for light backgrounds |
| `ftw-dark.svg` | Monogram, transparent background, for dark backgrounds |
| `ftw-tight.svg` / `ftw-tight-dark.svg` | Monogram cropped tight (no square padding), for headers on light / dark |
| `ftw-icon.svg` | App icon / favicon on Charcoal (default) |
| `ftw-icon-light.svg` | App icon on Cloud |
| `ftw-icon-square.svg` | Full-bleed icon on Charcoal, for Apple touch icons |
| `ftw-icon-maskable.svg` | Android / PWA maskable icon (monogram inside the safe zone) |

### Protection rules
- **Clear space:** at least the height of the T on every side.
- **Minimum size:** lockup 120 px wide (the tagline can't be read below that); monogram 16 px.
- **Do:** use the approved artwork, keep the aspect ratio, and keep contrast high.
- **Do not:** stretch, skew, rotate, add drop shadows or glows, recolour outside the palette, put the tagline above FTW, or place the mark on busy backgrounds.


---

## 4. Colour system

**70% indigo, 30% pink.** This is a guide to visual weight, not a pixel formula. Indigo carries the mass; pink marks the point of emphasis (the W, a key link, one highlight per screen).

| Name | Hex | Role |
| --- | --- | --- |
| Indigo | `#4338CA` | Primary colour; F and T in light mode; buttons |
| Indigo Light | `#8B83F5` | Primary colour in dark mode |
| Violet | `#7C3AED` | Gradient bridge between indigo and pink |
| Lavender | `#A78BFA` | Highlights, labels, links on dark backgrounds |
| Pink | `#FF2D87` | Selective accent; the W |
| Charcoal | `#0F1123` | Dark background |
| Surface Dark | `#171A33` | Cards and panels in dark mode |
| Cloud | `#F4F5FF` | Light background |
| Surface Light | `#FAFAFF` | Cards and panels in light mode |
| Ink | `#171629` | Text in light mode |
| Ink Light | `#ECEBF7` | Text in dark mode |
| Muted | `#686779` / `#A3A1B8` | Secondary text (light / dark mode) |

**Brand gradient:** Indigo `#4338CA` → Violet `#7C3AED` → Pink `#FF2D87`. Use it sparingly, on hero accents or dividers and never behind body text.

---

## 5. Typography

**Inter** is the main typeface; **JetBrains Mono** is used only for the logo tagline and code-style accents. The website self-hosts `inter-latin.woff2` and `jetbrains-mono-latin.woff2`.

| Use | Weight | Notes |
| --- | --- | --- |
| FTW in the logo | Custom lettering | Not set in a font |
| Logo tagline and code-style accents | JetBrains Mono Regular | Free under the SIL Open Font License; the font and licence are in `fonts/` |
| Headlines | 700 Bold or 600 Semibold | Sentence case |
| Interface copy | 500 Medium | Buttons, navigation |
| Body | 400 Regular | 16 px minimum, line height 1.6 |

---

## 6. Voice and messaging

**Smart, not self-important.** Write as a real person, not a pretend company.

- First person ("I built…"), never the corporate "we".
- Useful before flashy: say plainly what you made and what it achieved.
- Friendly, technically confident and direct.
- Specific results over inflated promises.
- British English spelling.
- The name carries the joke, so keep "win" puns and gamer jargon out of serious portfolio write-ups. The occasional light gaming nod is fine.

**Positioning line:** *I make things. Mostly to make other things easier.*

**Supporting line:** Apps, tools and automation, built out of curiosity, necessity and a healthy dislike of repetitive tasks.

---

## 7. Applications

| Touchpoint | Mark | Spec |
| --- | --- | --- |
| Website header | Primary lockup | SVG |
| Browser favicon | Monogram | 32 × 32 PNG + SVG |
| Apple touch icon | Monogram on solid Charcoal | 180 × 180 PNG |
| Android / PWA icons | Monogram | 192 and 512 PNG; test safe areas, launcher masks and monochrome rendering |
| Social share card | Primary lockup on Charcoal | 1200 × 630 PNG |
| Social avatars | Monogram | Square, centred, with clear space |
| Product listings | Text | "by For The Wynne" |

On the website, put the work first, follow it with an honest one-person About page, and keep the layout uncluttered.

---

## 8. File handoff

| Need | File | Status |
| --- | --- | --- |
| Brand rules (this file) | `BRAND.md` | Done |
| Colour tokens (CSS) | `tokens.css` | Done |
| Colour tokens (JSON) | `palette.json` | Done |
| Primary lockup masters | `logo/logo*.svg` | Done |
| Monogram and icon masters | `logo/ftw*.svg` | Done |
| Favicon / app icon PNGs | Exported from `logo/ftw-icon*.svg` to the website's `dist/assets/` | Done |
| Social card | `social-card.png` in the website's `dist/assets/` | Done |

Trademark clearance has not been checked.
