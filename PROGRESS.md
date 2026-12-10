# ShopIntent Backend — Implementation Progress

**Current Status:** Phases **1–7, 9, and Handoff/Deploy Prep COMPLETED & VERIFIED locally.**
**Remaining:** Frontend integration (Phase 8 UI wiring) and user-owned Production deployment steps (Phase 10 — see [DEPLOY.md](DEPLOY.md)).

---

## Definition of Done (Plan Section 13.3) Status Table

| # | Plan Section 13.3 Criterion | Status | Notes |
|---|---|---|---|
| 1 | `dotnet build` with 0 errors and all `dotnet test` green | **verified locally** | `dotnet build` (0 warnings, 0 errors); `ShopIntent.Tests` passed **30 / 30** tests. |
| 2 | `test_api.py` prints `parity OK` and `validation OK` | **verified locally** | Verified in a fresh Python `3.11.9` venv (`parity OK on 50 rows`, `validation OK`). |
| 3 | All 5 Auth screens (`Register`, `Login`, `Forgot`, `Code`, `Reset`) working (real email or Demo mode) | **verified locally** / **pending me** | All 5 flows verified locally via `ConsoleMailer`; live Gmail SMTP (`Email:Password`) is **pending me** / **pending production**. |
| 4 | Dashboard shows 12,330-row Sample matching `reconcile.py` | **verified locally** | `SampleSeeder` (12,330 test-split rows) & `reconcile.py` passed (`OK`); frontend UI rendering is **pending production** (Phase 8 UI integration). |
| 5 | Uploading `test_sessions.csv` returns `201`; table, export, and charts update | **verified locally** | `201` (`600` rows), `/summary`, `/sessions`, `/export`, and `reconcile.py` passed; UI wiring is **pending production**. |
| 6 | All `TestData/bad/` files return expected results from Section 11.1 | **verified locally** | All 13 `TestData/bad/*.csv` files + `> 10 MiB` `413 csv_too_large` passed. |
| 7 | `Single Visit` & `What-If` return predictions; identical inputs yield `delta = 0` | **verified locally** | Both `/api/predict/single` (valid + `400` missing field) and `/api/predict/whatif` (`delta = 0`) passed. |
| 8 | `Behavior Insights`, `Feature Importance`, and `Model Performance` match Notebook numbers | **verified locally** | Endpoints verified against Notebook-exported JSON artifacts (`999,990` EDA sessions, `XGBoost` `0.3708`); UI chart rendering is **pending production**. |
| 9 | Stopping ML service returns clean `503` with no partial batch saved | **verified locally** | Confirmed `503 ml_unavailable` on `/predict/single` & `/batches` with 0 partial DB rows saved. |
| 10 | `/api/health` on live URL returns `db: up`, `ml: up`, `modelVersionMatches: true` | **verified locally** / **pending production** | Passed in both Development and Production dry run (`./publish`); live URL check is **pending production** / **pending me**. |
| 11 | No secrets in Repo and `Auth:ExposeResetCode = false` in Production | **verified locally** / **pending me** | Secrets in `user-secrets`, `appsettings.Production.json` git-ignored, `appsettings.Production.example.json` uses placeholders; GitHub push is **pending me**. |
| 12 | Full local backup stack working + demo screen recording | **verified locally** / **pending me** | Full local stack verified (`ml-service` + `ShopIntent.Api` + `Shop intent` DB); demo recording video is **pending me**. |

---

## Completed Artifacts & Deliverables
- **ML Service & Artifacts:** [features.py](features.py), [export_artifacts.py](export_artifacts.py), [modeling_fixed.2.ipynb](modeling_fixed.2.ipynb), [pipe.pkl](pipe.pkl) (`6,226,866` bytes, `XGBoost`, threshold `0.3708`, version `af60922da4`), `artifacts/`, [test_api.py](test_api.py), `ml-service/` (`features.py`, `api.py`, `requirements.txt`, `pipe.pkl`, `.gitignore`).
- **Backend (`net9.0`):** `backend/ShopIntent.Api/` (`Common/`, `Domain/`, `Auth/`, `Csv/`, `Ml/`, `Controllers/`, `Data/`, `Migrations/`, `appsettings.Production.example.json`, `ShopIntent.Api.http`) + `backend/ShopIntent.Tests/` (`PlanTests.cs`).
- **Handoff & Deployment Prep:** [openapi.json](openapi.json) (`26` paths), [HANDOFF.md](HANDOFF.md), [DEPLOY.md](DEPLOY.md), [README.md](README.md), [DEVIATIONS.md](DEVIATIONS.md), [.gitignore](.gitignore), [reconcile.py](reconcile.py).
