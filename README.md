# ultracord.dev

The website of [Ultracord](https://github.com/acasamit/ultracord), served by GitHub Pages from
the `main` branch.

Plain HTML, CSS and JavaScript modules, no build step. The theme catalog is read at runtime from
`https://assets.ultracord.dev/themes/index.json`, which the main repository publishes.

- `index.html` and `themes.js`: the home page, every theme with a search box, a sort order and a
  dark or light filter. `themes.html` is the old address and sends there.
- `theme.html` and `theme-page.js`: one theme's page, as `theme.html?name=<name>`.
- `create.html` and `create.js`: the theme maker. It runs the same readability checks as the store
  and proposes a theme by opening GitHub's new file page with the file filled in.
  `create.html?from=<name>` starts from a theme of the store.
- `site.js`: the navigation and copy buttons, on every page. `theme-kit.js`: the theme catalog,
  cards, the Discord sketch and the contrast rules, shared by the pages.

The pages repeat the same header and footer, so a change to the menu goes in each of them.

## Preview locally

```sh
python -m http.server 8000
```

Then open `http://localhost:8000/`. To preview the catalog with your own data, put a JSON file next
to `index.html` and add `?themes=./your-file.json` to a theme page (only honored on localhost).

## License

Code under GPL-3.0-or-later. The Anton font is under the SIL Open Font License (`fonts/OFL.txt`).
