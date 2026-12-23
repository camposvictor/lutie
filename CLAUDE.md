# Lutiê

Static site (no server) where a customer builds a guitar controller in 3D and shares it by link.
Public and without brand or prices: a shop keeps its own project and mounts this one with its
configuration (`src/editor/mountEditor.tsx`).
Vite, React, TypeScript, three.js through react-three-fiber, zustand. Hosted on Cloudflare Pages.

## Language

- Code, comments, file names, test titles and CSS classes: English.
- Commit messages: pt-BR. Outside contributors may write them in English.
- Text the customer sees and `aria-label`s: pt-BR, with correct accents. The text lives in the
  component that shows it, inside `t("...")`; the sentence is the key of its
  translations in `src/design/messages`. A new sentence without them does not compile. Names from the
  catalog go through `translateName`. Read both while rendering, never in a module constant.
- The site follows the visitor's browser and falls back to English. A shop that does not set
  `language` stays in pt-BR, without the picker, and one that does not set `initialDesign` opens on
  `INITIAL_DESIGN`.

## Commands

- `pnpm dev`: local server.
- `pnpm check`: types, lint, format and unit tests. Run it before every commit.
- `pnpm build && pnpm build:shop`, then `pnpm e2e --project="behaviour-*" --project="site-*"`:
  browser tests. `behaviour` drives the made-up shop of `tests/shop`, which uses every option a shop
  has; `site` checks the published site, without prices. They need Chrome installed. Run one browser
  suite at a time: rendering is by software and starves the machine.
- `pnpm e2e --project="visual-*"`: compares screens with the references in `VISUAL_BASELINE_DIR`.
  References are not in the repository. To create them, build the version you trust and run with
  `--update-snapshots=all`; never do that with the version under test.
- `pnpm deploy` publishes to production. Only when the owner asks.

## Checagens

`pnpm check && pnpm build && pnpm build:shop && pnpm e2e --project="behaviour-*" --project="site-*"`

## Map

| Folder | Holds | May import |
|---|---|---|
| `src/design` | The guitar as data: types, catalog, shop configuration, rules, summary, share link. No React. | nothing |
| `src/state` | The zustand store, undo and what is saved in the browser. | design |
| `src/models` | Contract of the 3D files (`manifest.ts`) and what is available. | design |
| `src/scene` | Everything that uses three.js. | design, state, models |
| `src/editor` | The interface: steps, panels, finale, CSS. | all of them |
| `pipeline` | Turns the original STLs into `public/models`. Node and Python (`uv run`). | types from `src` |

`src/architecture.test.ts` enforces this table, forbids cycles and keeps three.js out of the first
load. If it fails, move the code; do not widen the table. The editor reaches the scene only through
`src/editor/sceneClient.ts`, which loads it on demand.

Tests sit next to the code they test. Create a subfolder only when a folder becomes hard to scan.

## Contracts that must not break

- **Shared links.** `#g=` codes store positions in the lists of `src/design/shareLink.ts`. Add at the
  end of a list; never reorder or remove. Bodies and headstocks have their `linkCode` in the catalog,
  and a shop's own must not repeat one. Customers already have these links.
  `src/state/fixedLinks.test.ts` pins them: if it fails, the code is wrong, not the test.
- **Saved guitar.** The browser keeps it under `polybar:design`. Do not rename the key.
- **3D files.** Set ids, mesh names and groups in `public/models/manifest.json` are used by the
  scene, the pipeline and the GLBs. Change them together and deploy them together.
  `pipeline/manifestContract.test.ts` checks them.
- **Shop.** Prices, brand, color mode and catalog are only known after `mountEditor`: read them while
  rendering, never in a module constant. Every price on screen must disappear with `prices: null`.
  Other projects use `mountEditor`, `Shop`, `FinalAction`, `extendCatalog`, `updatePrices` and
  `vite.shared.ts`.

## Traps

- The interface and the 3D canvas are separate React trees, and either can be late. Do not order
  them with timers or `requestAnimationFrame`: record what was asked in `src/scene/registry.ts` and
  let the scene read it.
- The scene draws on demand. After changing a three.js object outside React, call `invalidate()`.
- GLSL lives inside strings: TypeScript does not check it. After touching a shader, look at the
  screen and the console.
- Lint has two known warnings, in `Stage.tsx` and `useFinale.ts`. Do not add others.
- Original STLs stay out of the repository.
- After a visual change, look at the page at 1440x900 and at 390x844.
