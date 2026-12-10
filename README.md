# ShopIntent

Predicting Online Shopper Purchase Intention (`ASP.NET Core 9` + `SQL Server` + `FastAPI` + same-origin SPA in `frontend/`).

## Live Deployment
- **Web App & API:** https://shopintent-api.runasp.net/
- **Swagger UI:** https://shopintent-api.runasp.net/swagger
- **Health Check:** https://shopintent-api.runasp.net/api/health

## Implemented Scope
Phases **1–7 & 9** (Plan Sections 3–9 & 11) are implemented and verified:
- **Phase 1 (`ml-service/`):** FastAPI scoring service (`pipe.pkl`, `XGBoost`, threshold `0.3708`, version `af60922da4`) + 10 notebook-exported artifacts (`artifacts/`).
- **Phases 2–3 (`backend/ShopIntent.Api`):** `.NET 9` API foundation, EF Core `AppDbContext`, SQL Server (`SEIF-ESLAM\SEIF`, DB `Shop intent`), `MlClient` (500-row chunking + 3 retries), `SampleSeeder` (12,330 stratified held-out test rows).
- **Phase 4 (`Auth/`):** Register, Login, Refresh (with rotation & reuse revocation), Logout, Me, Forgot Password, Verify Reset Code, Reset Password.
- **Phases 5–7 (`Csv/`, `Controllers/`):** `Columns`, `template.csv`, `DateFeatures`, `CsvIngestService`, `BatchesController`, `PredictController`, `ReferenceController`, `ModelsController`, `InsightsController`, `HealthController`.
- **Phase 9 (`backend/ShopIntent.Tests`, `TestData/`, `reconcile.py`):** 30 xUnit tests + end-to-end CSV/reconciliation/fault tests.

> **Note on .NET Target Version:** The backend targets **`net9.0`** with `Microsoft.*` packages pinned to **`9.*`** (`9.0.23`), `CsvHelper 33.*` (`33.1.0`), and `MailKit 4.*` (`4.18.2`) because the local machine has `.NET SDK 9.0.201` (and `8.0.428`) installed without `.NET 10`. No C# application code changes were required for `.NET 9` compatibility. See [DEVIATIONS.md](DEVIATIONS.md) for details.

## Running Locally

### 1. Python ML Service (`ml-service`)
```powershell
cd ml-service
.\.venv\Scripts\activate
$env:ML_API_KEY="dev-key-123"
uvicorn api:app --host 127.0.0.1 --port 8000
```

### 2. ASP.NET Core API (`backend/ShopIntent.Api`)
User secrets are already initialized for Development (`Jwt:Key`, `Auth:CodePepper`, `Ml:ApiKey`).
```powershell
cd backend\ShopIntent.Api
dotnet run
```
- Dev HTTP URL: `http://localhost:5287` (HTTPS: `https://localhost:7070`)
- OpenAPI JSON: `http://localhost:5287/openapi/v1.json`
- Full REST test collection: [backend/ShopIntent.Api/ShopIntent.Api.http](backend/ShopIntent.Api/ShopIntent.Api.http)

### 3. Running Tests
```powershell
# Python ML parity & validation tests (run from project root)
.\ml-service\.venv\Scripts\python.exe test_api.py

# .NET xUnit tests (30 tests)
cd backend; dotnet test ShopIntent.Tests/ShopIntent.Tests.csproj

# Export vs Summary reconciliation check
python reconcile.py results.csv summary.json
```
