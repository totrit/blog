# Kiwi Hops

- [Architecture and operations](docs/architecture.md) — where writing, comments and likes live, how to moderate, and how to back up D1.
- [Post a note from your phone](docs/architecture.md#post-a-note-from-your-phone) or [preview the journal locally](#local-preview).
- [Private admin: Google sign-in and deployment](docs/architecture.md#private-editor-setup) for writing and [moderating comments](docs/architecture.md#moderate-comments).

## How the site builds

Kiwi Hops is a standalone Jekyll site. Write [essays](_posts/) and [notes](_notes/) in Markdown. Change the design in [layouts](_layouts/), [shared components](_includes/) and [journal assets](assets/journal/) without editing the writing.

To offer an essay in both languages, add `_translations/<essay-slug>.md` with its own `title` and `lang`. Both versions share one URL, comments and likes; readers see the one matching their browser or language choice. Lists show readers using English only the entries available in English; readers using Chinese see everything. Diagrams are SVGs in [diagrams](assets/journal/diagrams/), referenced as an image on its own line; the build inlines them so they follow the site's fonts and theme. An optional `<name>.narrow.svg` beside a diagram replaces it on phones.

The [Pages workflow](.github/workflows/pages-deploy.yml) adds [production settings](_config.production.yml) and publishes site changes pushed to `main` after the build and link checks pass. See [deployment boundaries](docs/architecture.md#deployment-boundaries).

## Local preview

With Ruby 3.3 and Bundler, run:

```sh
BUNDLE_PATH=vendor/bundle bundle install
JEKYLL_ENV=production BUNDLE_PATH=vendor/bundle bundle exec jekyll serve --port 4173
```

Open `http://127.0.0.1:4173/`. The [default configuration](_config.yml) disables live feedback even when using production URLs for sharing. Chrome or Chromium is needed to generate share cards and posters.

## License

Based on [Chirpy Starter](https://github.com/cotes2020/chirpy-starter). See the [MIT license](LICENSE).
