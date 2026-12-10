# ShopIntent — Frontend Handoff Guide

## 1. Local Dev Base URLs
- **ASP.NET Core API (HTTP):** `http://localhost:5287`
- **ASP.NET Core API (HTTPS):** `https://localhost:7070`
- **OpenAPI Spec:** [openapi.json](openapi.json) (live in Development at `http://localhost:5287/openapi/v1.json`)
- **REST Request Collection:** [backend/ShopIntent.Api/ShopIntent.Api.http](backend/ShopIntent.Api/ShopIntent.Api.http)
- **CORS Allowed Origins (Dev):** `http://localhost:5173`, `http://localhost:3000`, `http://127.0.0.1:5500`

---

## 2. How to Run the Full Stack Locally

### Terminal 1 — Python ML Service (`http://127.0.0.1:8000`)
```powershell
cd ml-service
.\.venv\Scripts\activate
$env:ML_API_KEY="dev-key-123"
uvicorn api:app --host 127.0.0.1 --port 8000
```

### Terminal 2 — ASP.NET Core API (`http://localhost:5287`)
Development secrets (`Jwt:Key`, `Auth:CodePepper`, `Ml:ApiKey`) are already stored in `dotnet user-secrets` and the SQL Server database (`SEIF-ESLAM\SEIF`, database `Shop intent`) is migrated and seeded with `12,330` held-out sample sessions.
```powershell
cd backend\ShopIntent.Api
dotnet run
```
> **Note:** In Development, `RateLimit:AuthPerMinute` is set to `100` in `appsettings.Development.json` (`10` in Production).

---

## 3. Demo Account & Password Reset Flow
1. **Create a user:** Call `POST /api/auth/register` (or run request `#1` in [ShopIntent.Api.http](backend/ShopIntent.Api/ShopIntent.Api.http)) with `{ fullName, storeName, email, password, acceptTerms: true }`.
   - Password rules (enforced on both Register and Reset): `>= 8` chars, at least 1 uppercase letter, and at least 1 digit or symbol.
2. **Sign in:** Call `POST /api/auth/login` with `{ email, password, rememberMe }`. Pass `Authorization: Bearer <accessToken>` on all protected requests.
3. **Sample Dashboard on first login:** Calling `GET /api/batches/latest` automatically returns the `12,330`-row Sample batch (`isSample: true`) until the user uploads a CSV.
4. **Forgot Password (local Dev):** `Email:Provider` is set to `Console`, so the 6-digit verification code is printed to the API terminal output (`EMAIL (console mode) to ... | Your 6-digit code is ...`).

---

## 4. Authoritative API Contract & Notes
- **API Contract:** See **Section 10** (*"عقد الـ API للفرونت"*, pages 83–91) of [ShopIntent Backend Implementation Plan.pdf](ShopIntent%20Backend%20Implementation%20Plan.pdf).
- **Real Model Values (from `/api/meta`):** Active model is `XGBoost`, version `af60922da4`, optimal threshold **`0.3708265423774719`** (~`0.371`), and `10` known months (`Feb, Mar, May, June, Jul, Aug, Sep, Oct, Nov, Dec` — note `"June"`, not `"Jun"`). Read these dynamically from `GET /api/meta` and `GET /api/reference/defaults`.
- **Single Visit vs What-If:** `POST /api/predict/single` and `POST /api/predict/whatif` require the 7 core fields (`date`, `visitorType`, `productRelated`, `productRelated_Duration`, `bounceRates`, `exitRates`, `pageValues`); omitted optional fields default from `defaults.json` and `Date`.
