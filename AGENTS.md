# Notes for coding agents

## Build and preview

The system Ruby (2.6 on macOS) cannot build this site. Use Ruby 3.3 from mise and a UTF-8 locale, or the diagram plugin fails with `invalid byte sequence in US-ASCII`.

On this Mac, Homebrew installs mise at `/opt/homebrew/bin/mise`. The VS Code sandbox can hide it from `which` or report `operation not permitted: mise` even when it's installed. In that sandbox, request approval to run the build and link checks outside the sandbox (`sandbox_permissions: "require_escalated"`). Don't reinstall mise or fall back to system Ruby.

Use a temporary destination to avoid overwriting `_site`, which the author may be serving on port 4173. Run both checks in the same shell so they share the destination:

```sh
site_dir=$(mktemp -d /tmp/kiwi-hops.XXXXXX) &&
  LANG=en_US.UTF-8 mise exec ruby@3.3 -- env BUNDLE_PATH=vendor/bundle JEKYLL_ENV=production bundle exec jekyll build -d "$site_dir" &&
  LANG=en_US.UTF-8 mise exec ruby@3.3 -- env BUNDLE_PATH=vendor/bundle bundle exec htmlproofer "$site_dir" --disable-external
```

CI runs the same checks against `_site`.

## Checking pages in a browser

The theme comes from `localStorage['journal-theme']` and the language from `localStorage['journal-language']` or a `?lang=` link, not from OS settings. Diagram SVGs are inlined in both languages, wide and narrow, so they must not use `id` attributes.
