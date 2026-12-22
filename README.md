# caudra-models

This repository is the source of Caudra's model list. It holds the curated provider files and a
reviewed import of models.dev. `make build` turns them into `dist/v1/models.json`, which Caudra
reads from `https://models.caudra.ai/v1/models.json`.

## Set up

1. Install the `caudra-models` tool into `.tools/bin`:

	```sh
	make tool
	```

	`make tool` builds the tool from the Caudra commit pinned in `caudra.toml`. To build from a
	local Caudra checkout instead, run `make tool CAUDRA_SRC=<path to the checkout>`.

2. Optional. Install a pre-commit hook that runs `make check`:

	```sh
	make hooks
	```

Run `make help` to list every target.

## Change a model

1. Confirm the change on the provider's own page. The `model-updates` skill lists the sources and apply rules.
2. Edit `providers/<slug>.json` with a `source` URL and a `note` for non-obvious choices. The `$schema` line gives editors completion and validation.
3. Run `make build` to regenerate `dist/` and `schema/`.
4. Run `make check`.
5. Commit the provider file and the regenerated files, and open a pull request.

`make check` fails when `dist/` or `schema/` does not match the sources, so a pull request that
skips step 3 fails CI.

`make check` also compares the data with the published file, `dist/v1/models.json` at
`origin/main`. Run `git fetch origin main` first, or set `PUBLISHED_REF=<commit>`. It fails when
a provider that the published file lists gains a provider-level `requires` token or changes its
`family`, and when a catalog routing change has no acceptance. CI fetches the full history and
compares a pull request with `origin/main`, and a push to `main` with the commit before it.

## Refresh the models.dev import

1. Run `make import`. It downloads `https://models.dev/api.json` into `.tools/`, rewrites
	`import/models-dev.json`, and runs `make build`.
2. Review `git diff import/` before you commit. Every row in the import reaches Caudra's model
	catalog.

## Audit the model data

Run `make audit SINCE=2026-10-01`. It downloads models.dev into `.tools/` and writes
`reports/<UTC date>.md`. Reports are gitignored. `OUT=<path>` chooses another output file.

To compare against a saved catalog without network access:

```sh
make audit MODELS_DEV=/path/to/models-dev.json SINCE=2026-10-01
```

`make import MODELS_DEV=<path>` also skips the download. The underlying command is
`caudra-models audit <data-dir> [--models-dev <file>] [--since DATE] [--out <file>]`.
Without `--models-dev`, it uses the reviewed `import/models-dev.json`. Without `--since`, it
separates new models from older ones at 90 days ago. Without `--out`, it prints to stdout.
The tool never accesses the network.

The report compares prices, reachable long-prompt tiers, input budgets or total context windows,
output limits, deprecations, and scheduled retirements. It also finds missing and unlisted models,
including versions that an older prefix would otherwise swallow. Decision and image models
appear with their source pages for manual review because models.dev does not list them.
The audit compares embedding models with models.dev where it lists them and restates the rest.

Confirm findings on the provider's own page before editing data. `audit/accepted.json` keeps
deliberate differences in `accepted` and working-window or fallback limits in `caps`. Each row
needs a reason. `make check`, `make build`, and the audit validate this file. They reject unknown
values of `field`, unknown providers, invalid model references, duplicate rows, empty
reasons, and caps that no entry holds. Other unknown JSON keys remain forward-compatible.
The skill describes each row's fields. A changed catalog value reports again, and the old
acceptance appears as stale.

The report's "Routing changes" section compares each catalog row's `api`, `env`, and `npm` in
`import/models-dev.json` with the published file. These fields choose the URL and the API key
that Caudra sends a request with. `make import` prints the same section against the previous
import, and lists each `api` that it dropped because it is not HTTPS or HTTP to loopback. Accept
each change under `routing` in `audit/accepted.json` with `provider` (the catalog slug), `field`
(`api`, `env`, or `npm`), `catalog` (the new value as printed, `-` when removed), and `reason`.
`make check` fails while a change has no acceptance. A protected row is a built-in provider's
catalog row, or a row that lists one of that row's environment keys. Caudra keeps its bundled
routing for protected rows, so only a person accepts their changes.

## Run the daily survey

`.caudra/hooks/model-watch.ts` is a Caudra hook. Once a day at 07:00 UTC it sets the session's
goal to a survey that follows the `model-updates` skill: it imports and audits models.dev, reads the
skill's sources, commits confirmed changes on `main` one provider at a time, and writes
`reports/<UTC date>.md`. Once `make build` leaves no diff and `make check` passes, the session
pushes `main` with `git push origin main` and checks that the `publish` run succeeds.
`.caudra/permissions.toml` denies force pushes, and a push that no rule allows or denies asks
first. Review the report's findings for a person after each run.

A hook belongs to one session and fires only while that session is open. Arm it from a Caudra
session in this checkout, in Auto or autopilot so the survey's commands run without prompts:

```js
await hooks.arm({
	name: "model-watch",
	on: [{ kind: "schedule", cron: "0 7 * * *" }, { kind: "goal_finished" }],
	action: { source: { file: ".caudra/hooks/model-watch.ts" } },
	args: { first_since: "2026-12-14", continuation_limit: 30 },
	limits: { max_per_hour: 4, max_turns_per_hour: 2 },
	timezone: "UTC",
	expires: "30d",
});
```

`first_since` is the first survey's start date. A survey whose goal ends `met` moves the next
start date to its own run date. Any other ending leaves it, so the next run covers the same days.
A day with a run already started, or a session busy with another goal, is skipped.
`hooks.disarm("model-watch")` stops it, and a hook expires after at most 30 days.

## Format rules for v1

Every Caudra release that reads v1 must keep working with every later v1 file.

- Changes are additive only. A new field is optional and has a default that keeps the old
	behaviour.
- Renaming a field, changing its type, or changing what a value means needs format v2.
- Clients ignore fields they do not know.
- If a model needs new Caudra code, list a token in the model entry's `requires`. A Caudra build
	that does not know the token hides the entry, and an explicit request for it fails with "needs
	a newer Caudra". Ship the code that handles the token in Caudra before you use the token here.
- Never add a provider-level `requires` token or change the `family` of a provider that a
	published file lists. A Caudra build that does not know the token or family drops the whole
	provider. A provider-level token is only for a new provider, before any published file lists
	it without one. `make check` enforces this rule.

### Request behaviour

These optional fields belong to each model entry. An absent field adds no special behaviour.
Serialization omits absent fields.

| Field | Meaning |
| --- | --- |
| `api` | OpenAI API selection, either `chat_completions` or `responses`. It applies to prefix matches, including dated snapshots. Coding Plan models and `-codex` IDs always use Responses. |
| `plan_context_window` | OpenAI Coding Plan entitlement and its context cap in tokens. It applies only when the ID equals one of the entry's `prefixes`. OAuth clamps the model's window to this cap. An absent field grants no entitlement, except for the `-codex` protocol rule. |
| `supports_thinking` | Z.AI thinking-support override. `true` enables support and `false` disables it. It applies only to exact IDs in `prefixes`, not dated or preview suffixes. An absent field leaves other capability sources unchanged. |

`api` is an open string enum. Clients preserve unknown values and classify the entry as unsupported
instead of guessing a request format. Unknown object fields remain ignored. The validator bounds
`plan_context_window` by the same 100,000,000-token limit as other windows.

The initial field values reproduce the ID rules in older Caudra binaries, so these entries need no
new `requires` token. A later edit that changes request behaviour must use a token if an older
binary's ID rules would send a different request. Merely adding a field does not make older
binaries understand it.

## Reference

### `updated_at`

`updated_at` is the time the content last changed. `make build` hashes the payload into
`content_sha256`. If the hash equals the one in the existing `dist/v1/models.json`, the build keeps
the old `updated_at`. Otherwise it stamps the current UTC time, or `NOW=<RFC 3339 time>` when you
pass it. A build with no content change leaves `git status` clean.

The build refuses a changed snapshot whose time is not later than the committed file's, and a
`NOW` more than 5 minutes ahead of the machine's clock. `make check` fails when the committed
file's `updated_at` is more than 5 minutes in the future. Caudra installs a downloaded file only
when it is newer than the one it has, so a time in the future would block later publishes.

### Signing

The `publish` workflow runs on every push to `main`. It checks the repository, signs
`dist/v1/models.json` with the `CAUDRA_MODELS_SIGNING_KEY` secret, and verifies the signature with
the public key in the `CAUDRA_MODELS_PUBLIC_KEY` repository variable. It uploads `models.json`,
`models.json.sig`, and `schema.json` as the `models-v1` artifact. Then it sends a
`models-published` dispatch to `caudra/infra`, which verifies the signature and deploys the
artifact to `models.caudra.ai`. The dispatch needs the `WEBSITE_DISPATCH_TOKEN` secret.

The private key never enters this repository. `.gitignore` excludes `*.pkcs8` and `*.sig`.
`caudra-models keygen <path>` creates a key pair and prints the public key and its key id.

To rotate the key:

1. Run `caudra-models keygen` to create the new key pair.
2. Add the new public key to Caudra's trusted keys next to the old one, and ship a Caudra release.
3. Wait until users run releases that trust the new key. Releases that trust only the old key
	reject a file signed with the new key.
4. Replace the secret and the repository variable with the new key pair.
5. Remove the old public key from Caudra's trusted keys in a later release.

### Make targets

| Target | What it does |
| --- | --- |
| `make tool` | Installs `caudra-models` into `.tools/bin` from the commit in `caudra.toml` |
| `make check` | Validates the data, compares it with the published file at `PUBLISHED_REF` (default `origin/main`), and fails if `dist/` or `schema/` is stale |
| `make build` | Writes `dist/` and `schema/`. `NOW=` sets the time for a changed snapshot |
| `make import` | Downloads models.dev, rewrites `import/models-dev.json`, and builds |
| `make audit` | Downloads models.dev and writes `reports/<UTC date>.md`. `MODELS_DEV=`, `SINCE=`, and `OUT=` override its inputs and output |
| `make hooks` | Installs a pre-commit hook that runs `make check` |

### Layout

| Path | Contents |
| --- | --- |
| `caudra.toml` | The Caudra git URL, commit, toolchain, and features that `make tool` builds from |
| `providers/index.json` | The ordered list of built-in provider slugs |
| `providers/<slug>.json` | One provider. `models_from` copies another provider's models, generations, price periods, and availability |
| `decision-models.json` | The models behind decision endpoints |
| `image-models.json` | The models behind `image_generate`, with their prices and capabilities, per image backend |
| `embedding-models.json` | Embedding model prices per embedding backend |
| `import/models-dev.json` | The reviewed models.dev import |
| `audit/accepted.json` | Accepted catalog differences, routing changes, and deliberate caps, each with a reason |
| `.caudra/permissions.toml` | Shell rules that allow a plain `git push origin main` and `git branch -d`, and deny `git branch -D`, other pushes to `main`, deleting `main`, force pushes, and merges |
| `.caudra/skills/model-updates/SKILL.md` | Provider sources, survey instructions, and apply rules |
| `.caudra/hooks/model-watch.ts` | The hook that starts the daily survey |
| `reports/` | Ignored audit and survey reports |
| `schema/*.v1.json` | Generated JSON schemas for the authoring files and the snapshot |
| `dist/v1/models.json` | The built snapshot |
| `dist/v1/schema.json` | The snapshot's JSON schema |
| `.github/workflows/` | `check` runs `make check` on pull requests and on `main`. `publish` signs and uploads |

## License

This repository is licensed under the Apache License 2.0. See `LICENSE`.

The models.dev data in `import/models-dev.json` and in the `catalog` section of
`dist/v1/models.json` keeps its upstream MIT license. See `NOTICE`.
