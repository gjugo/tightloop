# 0005: The repo root is the plugin

- Date: 2026-12-31
- Status: accepted

## Context

Claude Code, Codex and OpenCode should install the same `skills/` folder. Codex's documentation shows plugins only in a
subfolder, `plugins/<name>/`.

## Decision

The plugin is the root of the repo, for all agents. The marketplace files point to `./`.

This was tested with Codex 0.180.0: it installs a plugin from `./`, and accepts `.claude-plugin/plugin.json` as its
manifest.

## Alternatives

- **`plugins/tightloop/`.** The documented form for Codex, and it would keep development files out of the plugin. It
  adds two folder levels to a repo with one plugin.

## Consequences

One short layout and no copies. Development files such as `docs/` are installed too, which costs disk space but no
tokens. `claude plugin validate` warns that the root `CLAUDE.md` isn't loaded for users; that is intended. If Codex stops
accepting `./`, the plugin has to move.
