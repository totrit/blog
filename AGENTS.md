# Notes for coding agents

## Build and preview

The system Ruby (2.6 on macOS) cannot build this site. Use Ruby 3.3 from mise, and set a UTF-8 locale, or the diagram plugin fails with `invalid byte sequence in US-ASCII`:

```sh
LANG=en_US.UTF-8 mise exec ruby@3.3 -- env BUNDLE_PATH=vendor/bundle JEKYLL_ENV=production bundle exec jekyll build
```

Add `-d /tmp/<dir>` to build somewhere other than `_site`, which the author may be serving on port 4173 for preview. CI runs the same build, then `bundle exec htmlproofer _site --disable-external`.

## Checking pages in a browser

The theme comes from `localStorage['journal-theme']` and the language from `localStorage['journal-language']` or a `?lang=` link, not from OS settings. Diagram SVGs are inlined in both languages, wide and narrow, so they must not use `id` attributes.
