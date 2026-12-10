# Implementation Deviations Log

Every deviation from [ShopIntent Backend Implementation Plan.pdf](ShopIntent%20Backend%20Implementation%20Plan.pdf) is recorded here so the plan can be updated.

---

## Phase 1: Python ML Service & Artifacts

| File | What Changed | Why |
|---|---|---|
| `features.py`, `export_artifacts.py`, `modeling_fixed.2.ipynb` | Kept `features.py` and `export_artifacts.py` in the project root alongside `modeling_fixed.2.ipynb` instead of moving `modeling_fixed.2.ipynb` and `cleaned_data.csv` (141 MB) into a `notebooks/` subfolder. | Avoids duplicating or breaking notebook paths to the 141 MB `cleaned_data.csv` / `online_shoppers.csv`. |
| `export_artifacts.py` (`bySpecialDay`) | Binned `SpecialDay` using `pd.cut(..., bins=[-0.001, 0, 0.2, 0.4, 0.6, 0.8, 1.0], labels=['0.0', '0.0-0.2', '0.2-0.4', '0.4-0.6', '0.6-0.8', '0.8-1.0'])` and `observed=False` before grouping into `eda.json`. | In `cleaned_data.csv`, `SpecialDay` is continuous with **619,663** unique float values (not the 6 discrete UCI values assumed by the plan). Raw grouping would produce a ~30+ MB `eda.json` and break the UI chart. Matches `EDA_fixed.ipynb`. Kept exact JSON schema keys (`labels`, `sessions`, `rate`). |
| `export_artifacts.py` (`sample_predictions.csv`) | Exported a **stratified 12,330-row sample** drawn from the held-out `X_test`/`y_test` split (`train_test_split(..., train_size=12330, stratify=y_test, random_state=42)`) instead of exporting all `X` (999,990 rows). | `cleaned_data.csv` has 999,990 rows (~141 MB), not 12,330. Seeding ~1M rows into SQL Server would violate the 1 GB MonsterASP.NET free tier limit and stall startup. Drawing from `X_test` ensures Dashboard actual-vs-predicted reflects held-out performance while matching the 12,330 UI sample size. |
| `export_artifacts.py` (`_rate_table`, `open`) | Added `observed=False` to `groupby` for pandas 3.x compatibility and used `with open(pkl_path, 'rb') as f:` instead of an unclosed `open(...)`. | Prevents pandas Categorical warnings and avoids unclosed file handles on Windows. |
| `ml-service/requirements.txt` | Pinned `scikit-learn==1.8.0`, `xgboost==3.2.0`, `pandas==3.1.0`, `numpy==2.4.4` (matching Python `3.11.9`) instead of `1.9.1 / 3.4.1 / 3.0.6 / 2.5.4` (Python `3.12`). | Matches the actual local training environment so `pipe.pkl` unpickles cleanly with zero parity drift. |
| `ml-service/test_api.py` | Created standalone test script for Section 3.8 verification. | Plan provided the test snippet inline in Section 3.8; saved it as a runnable file. |

---

## Phases 2–4: .NET 9 Backend, SQL Server & Auth

| File | What Changed | Why |
|---|---|---|
| `backend/global.json`, `backend/ShopIntent.Api/ShopIntent.Api.csproj` | Targeted `net9.0` (`global.json` pinned to `9.0.201`) and `Microsoft.*` packages pinned to `9.*` (`9.0.23`) instead of `net10.0` / `10.*`. | Local machine has `.NET 9.0.201` and `.NET 8.0.428` SDKs installed (no `.NET 10` SDK), per user instruction to use `.NET 9`. |
| `backend/ShopIntent.Api/ShopIntent.Api.csproj` | Pinned `CsvHelper` to `33.*` (`33.1.0`) instead of unversioned latest (`34.1.0`). | `CsvHelper 34.1.0` removed `CsvHelper.Configuration` and refactored `CsvReader`; `33.*` preserves exact compatibility with `GlobalUsings.cs` and `SampleSeeder.cs` (and future `CsvIngestService.cs`). |
| `backend/ShopIntent.Api/ShopIntent.Api.csproj` | Pinned `MailKit` to `4.*` (`4.18.2`) instead of unversioned latest (`5.0.0`). | `MailKit 5.0.0` changed `SmtpClient.SendAsync` parameter signature; `4.*` preserves `await client.SendAsync(msg, ct);` in `Auth/Mailers.cs`. |
| `backend/ShopIntent.Api/appsettings.json` | Set `ConnectionStrings:Default` to `Server=SEIF-ESLAM\SEIF;Database=Shop intent;Trusted_Connection=True;TrustServerCertificate=True`. | Configured for the user's SQL Server 2022 instance (`SEIF-ESLAM\SEIF`) and database name (`Shop intent`). |
| `backend/ShopIntent.Api/Program.cs` | Kept `// [S7] builder.Services.AddScoped<CsvIngestService>();` commented out. | Section 7 (`CsvIngestService` & controllers) is deferred until the updated plan export. |
| `backend/ShopIntent.Api/Auth/TokenService.cs` | Extracted `StageRefresh` helper so `RefreshAsync` marks the old token `RevokedAt`, sets `ReplacedByHash`, and adds the new token in a single `SaveChangesAsync`. | Avoids two separate non-atomic `SaveChangesAsync` calls while keeping the exact API response and rotation/reuse-revocation semantics. |
| `backend/ShopIntent.Api/Auth/AuthController.cs` (`Reset`) | Added `await um.SetLockoutEndDateAsync(user, null);` after `ResetAccessFailedCountAsync(user)`. | `ResetAccessFailedCountAsync` alone does not clear `LockoutEnd`; ensures a locked-out user can sign in immediately after resetting their password. |
| `backend/ShopIntent.Api/ShopIntent.Api.http` | Set `@host = http://localhost:5287`. | Matches the HTTP profile port generated in `Properties/launchSettings.json`. |

---

## Phases 5–7 & 9: CSV Ingestion, Controllers & Testing

| File | What Changed | Why |
|---|---|---|
| `backend/ShopIntent.Api/Program.cs` | Uncommented `CsvIngestService` registration (`[S7]`) without any signature changes. | Completes Phase 5 dependency injection. |
| `backend/ShopIntent.Tests/ShopIntent.Tests.csproj` | Targeted `net9.0` (instead of `net10.0`) and linked `..\ShopIntent.Api\Data\**\*` into test output. | Matches the `net9.0` target of `ShopIntent.Api`. |
| `backend/ShopIntent.Api/TestData/make_test_data.py`, `reconcile.py` | Saved Section 11 test generator in `TestData/` and `reconcile.py` in project root. | Matches relative paths in `ShopIntent.Api.http` (`./TestData/...`). |
| `.gitignore` | Added `.venv/`, `artifacts/`, `bin/`, `obj/`, `publish/`, `appsettings.Production.json`, `*.pfx`, and generated `TestData` CSVs. | Keeps secrets, build outputs, and large generated test files out of Git (Section 12.2–12.3). |

---

## Phase 8 & Phase 10 Prep: Handoff, Configurable Rate Limit & Production Dry Run

| File | What Changed | Why |
|---|---|---|
| `backend/ShopIntent.Api/Program.cs`, `appsettings.json`, `appsettings.Development.json` | Added `RateLimit:AuthPerMinute` config option (`10` default in `appsettings.json`, `100` in `appsettings.Development.json`) instead of hardcoded `PermitLimit = 10`. | Prevents manual/automated frontend testing in Development from hitting the strict 10/min cap while keeping `10/min` in Production. |
| `ml-service/.gitignore`, `test_api.py` | Moved `test_api.py` to project root (pointing to `ml-service/` and `artifacts/`), removed `ml-service/artifacts/`, and added `ml-service/.gitignore` (excludes `.venv/`, `__pycache__/`, `artifacts/`, `.env*`, secrets). | Keeps `ml-service/` strictly containing only what Render needs (`features.py`, `api.py`, `requirements.txt`, `pipe.pkl`, `.gitignore`). |
| `backend/ShopIntent.Api/appsettings.Production.example.json`, `openapi.json`, `HANDOFF.md`, `DEPLOY.md` | Added placeholder production config example, exported OpenAPI v3 spec (`26` paths), frontend handoff doc, and Render/MonsterASP.NET deployment guide. | Prepares Phase 8 frontend handoff and Phase 10 production deployment without exposing secrets. |

---

## Phase 11: Same-Origin Frontend Integration (`wwwroot`)

> **Note:** The frontend in `frontend/` (promoted from `Front-end/shopintent/shopintent/frontend/` to top-level `frontend/`) is a static vanilla HTML/CSS/ES-module SPA using hash routing (`location.hash`, `#/...`) rather than React/Vite/CRA, so no `npm ci` / bundler step is needed and `app.MapFallbackToFile("index.html");` in `Program.cs` was skipped.

| File | What Changed | Why |
|---|---|---|
| `frontend/assets/js/app.js` | Triggered `GET /api/health` once at module startup (`startupHealth`) and reused it in `shell()`. | Warms the ML service immediately when the app loads (before login) per Section 10 / startup contract. |
| `frontend/assets/js/store.js` | Updated `currentBatch()` to call `GET /api/batches/latest` (catching `404`) instead of `GET /api/batches`. | Frozen `.NET` API (`BatchesController.cs`) exposes `/api/batches/latest`, not `GET /api/batches` (which returned `404/405`). |
| `frontend/assets/js/pages/dashboard.js` | Hid `batchPicker` when `<= 1` batch exists; guarded missing `totals.avgProbability` and missing `probabilityHistogram` (falling back to segment counts from the API). | `.NET` `Summary` DTO does not return `avgProbability` or `probabilityHistogram`; accessing `hist.labels` crashed the Dashboard. |
| `frontend/assets/js/pages/upload.js` | Replaced `GET /api/batches` with `GET /api/batches/latest` (404-safe), checked CSV error `code` values explicitly (`csv_validation_failed`, `csv_missing_columns`, `csv_too_many_rows`, `csv_empty`), and added `.catch(...)` on template download. | Fixes `404/405` on Upload page load and aligns error handling with `ProblemDetails.code`. |
| `frontend/assets/js/pages/predict.js` | Guarded `p.models` and `p.factors` in `single()` before calling `.map(...)`. | `.NET` `PredictionDto` returns only the active model prediction without `models` or `factors` arrays; `.map(...)` crashed Single Visit. |
| `frontend/assets/js/pages/analytics.js` | Guarded missing `d.byPageValues` in `insights()`, using `d.byWeekend` in the 4th KPI card and omitting the `byPageValues` chart card when absent. | `backend/ShopIntent.Api/Data/eda.json` does not contain `byPageValues`, which caused `Cannot read properties of undefined` on Behavior Insights. |
| `frontend/assets/js/pages/data.js` | Checked `Array.isArray(c.allowed)` before calling `.join(", ")`, falling back to string `c.allowed` or `c.example`. | `.NET` `ColumnSpec.Allowed` is a `string?` (e.g. `"New_Visitor, Returning_Visitor, Other"`), not an array; `.join()` crashed Data Samples. |
| `frontend/.gitignore`, `scripts/build_frontend.ps1`, `backend/ShopIntent.Api/wwwroot/` | Added `.gitignore`, created one-command `build_frontend.ps1` sync script, and copied clean frontend assets into `wwwroot/`. | Enables same-origin serving from `ShopIntent.Api` and repeatable publishing to MonsterASP.NET without `node_modules`, `.map`, or `.env` files. |




