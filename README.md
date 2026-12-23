# Lutiê

**Plastic lutherie. Build your Clone Hero guitar in 3D.**

### [Open Lutiê in your browser](https://camposvictor.github.io/lutie/)

[![A guitar built in 3D with Lutiê](docs/images/editor.jpg)](https://camposvictor.github.io/lutie/)

*[Leia em português](README.pt-BR.md)*

## What it is

[Clone Hero](https://clonehero.net) is a free rhythm game played with a guitar-shaped controller. Some
players 3D print their own, from open kits such as the
[Polybar System](https://www.printables.com/model/277183-polybar-system-3d-printed-guitar-controllers).
That means many parts and many colors, and you only see them together once everything is printed.

Lutiê shows you the guitar first. Pick the shape and the colors in the browser, turn the model around
in 3D, and leave with a picture, a summary of the parts and a link that opens the same guitar. It is
free, works on computers and phones, and needs no account.

"Lutiê" is how Brazilians write *luthier*, the person who builds guitars.

## What it is for

- **Printing your own:** settle the colors before spending filament, and use the summary as a list.
- **Ordering from someone:** send the link instead of describing each part in messages.
- **Just playing around:** build one, put your name on it and show your friends.
- **Writing code:** study or adapt a complete 3D configurator made with React and three.js.

## What you can change

| | Options |
|---|---|
| Size | Guitar, or the short-neck Mini |
| Body | Stratocaster, XPlorer, Les Paul, Warlock or Marceline Axe (guitar only); solid or hollow |
| Headstock | Any of the five models, or none |
| Colors | Two main colors, or a different one for each of the 16 parts |
| Frets | The game's five colors, a single color, or translucent with LEDs |
| Name | Up to 15 letters on the neck; the Mini has no room for it |

The screen has two themes, Stage and Poster, and speaks six languages: 🇺🇸 English, 🇧🇷 Portuguese,
🇪🇸 Spanish, 🇫🇷 French, 🇩🇪 German and 🇮🇹 Italian. It follows your browser's language and falls back to
English. Change it with the flag on the screen or in the address, with `?lang=` and `en`, `pt`, `es`,
`fr`, `de` or `it`.

| Stage | Poster |
|---|---|
| ![Final screen in the Stage theme](docs/images/final-stage.jpg) | ![Final screen in the Poster theme](docs/images/final-poster.jpg) |

Lutiê does not sell guitars and does not create files for printing. To print one, download the
originals from the page of the models' author.

**Source-available, for noncommercial use.** Commercial use needs permission. See
[Licenses](#licenses).

## Running it

You need [Node.js](https://nodejs.org) 22.12 or newer and [pnpm](https://pnpm.io) 10.

```sh
pnpm install
pnpm dev
```

| Command | What it does |
|---|---|
| `pnpm check` | Types, lint, format and unit tests |
| `pnpm build` | Builds the site into `dist/` |
| `pnpm preview` | Serves `dist/` locally |
| `pnpm build:shop` | Builds the made-up shop used by the tests into `dist-shop/` |
| `pnpm e2e --project="behaviour-*" --project="site-*"` | Browser tests over both builds; needs Chrome |

[CLAUDE.md](CLAUDE.md) explains the folders and the rules of the code.

## Publishing your own copy

The [`site.yml`](.github/workflows/site.yml) workflow checks every pull request and publishes the
`main` branch to GitHub Pages. In your copy of the repository, open **Settings > Pages** and choose
**GitHub Actions** as the source. The address is found automatically.

To publish elsewhere, run `SITE_URL=https://your-address/ pnpm build` and upload `dist/`. `SITE_URL`
lets search engines in and creates the preview that social networks show for the link.

## Translating

Sentences are written in Portuguese in the components, inside `t("...")`, and the translations live in
[`src/design/messages`](src/design/messages). For a new language, copy `en.ts`, translate the values
and add the language to [`language.ts`](src/design/language.ts) and its flag to
[`Flag.tsx`](src/editor/Flag.tsx). `pnpm check` reports missing and unused sentences. If you are a
native speaker and something sounds odd, corrections are very welcome.

## Adapting it for a shop

The public project has no brand and no prices. A shop keeps its own project, with this one as a
submodule or folder, and mounts the editor with its configuration:

```tsx
mountEditor(root, { shop, finalAction, catalog, drawings });
```

| Option | What it changes | Where its type is |
|---|---|---|
| `shop` | Name, language, logo, brand link, project link, contacts, prices, color mode, opening guitar, theme and picture name | `src/design/shop.ts` |
| `finalAction` | What people do with the finished guitar; by default, copy the summary and share | `src/editor/finalAction.ts` |
| `catalog` | The shop's bodies, headstocks, names and examples | `src/design/catalog/extend.ts` |
| `drawings` | Drawings of those models on buttons and thumbnails | `src/editor/silhouettes.ts` |

`updatePrices` changes prices with the page open. The shop's 3D files go over the ones here with
`layeredPublic`, from `vite.shared.ts`. [tests/shop](tests/shop) is a complete example.

A shop that sells needs **two permissions**: one from the owner of this code and one from Three Pieces
Controllers, who own the 3D models. Neither replaces the other.

## Limits of the models

- The five bodies come from kits published by Three Pieces Controllers.
- The meshes were converted, simplified and adjusted for the screen. **They are not meant for
  printing**: download the originals from the author's page.
- Sizes, fits and colors are a preview. The printed part may differ.
- The original STLs are not in the repository. Only people rebuilding the models need them.

## Licenses

| Part | License |
|---|---|
| Code and documentation | [PolyForm Noncommercial 1.0.0](LICENSE) |
| 3D models in `public/models/`, and drawings and pictures made from them | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| Fonts in `public/fonts/` | SIL Open Font License 1.1 |
| Dependencies | Their own |

In short, and without replacing the license text: you can study, use in personal projects, modify and
share, with no commercial purpose, keeping the license and the notices.
[THIRD_PARTY.md](THIRD_PARTY.md) has the details, with a summary in English.

Copyright holder of the code: **Victor Hugo**. Anyone sharing the project must keep this notice:

> Required Notice: Copyright 2026 Victor Hugo

To use it in a shop or a paid service, open an issue saying who will use it and for what. Issues are
public: leave out personal data and amounts. Opening one does not grant permission, which is only
valid in writing and covers only the code. For the models, talk to Three Pieces Controllers.

## Credits

- **3D models:** Polybar System and Vampire Frame, by
  [Three Pieces Controllers](https://www.printables.com/model/277183-polybar-system-3d-printed-guitar-controllers),
  modified here. The Polybar System was created by roadsidebomb, with the collaborators listed in
  [THIRD_PARTY.md](THIRD_PARTY.md).
- **Fonts:** Fira Sans, and modified, renamed versions of Mona Sans and Londrina Solid.

An independent project, not affiliated with or endorsed by Three Pieces Controllers or Clone Hero.
Guitar and character names belong to their owners and only identify the shapes.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.
