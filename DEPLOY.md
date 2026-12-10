# ShopIntent — Production Deployment Guide (Free Hosting)

Follows **Section 12** of [ShopIntent Backend Implementation Plan.pdf](ShopIntent%20Backend%20Implementation%20Plan.pdf).

---

## Part A — ML Service on Render (Free Web Service)

### 1. Repository Check
`ml-service/` contains only what Render needs:
- `features.py`
- `api.py`
- `requirements.txt` (pinned to `Python 3.11.9`, `scikit-learn==1.8.0`, `xgboost==3.2.0`, `pandas==3.1.0`, `numpy==2.4.4`)
- `pipe.pkl` (`6,226,866` bytes — well below GitHub's 100 MB limit)
- `.gitignore` (excludes `.venv/`, `artifacts/`, `__pycache__/`, `.env*`, secrets)

### 2. Render Service Settings
- **Type:** Web Service
- **Repo:** Your GitHub repository
- **Root Directory:** `ml-service`
- **Runtime:** `Python`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn api:app --host 0.0.0.0 --port $PORT`
- **Instance Type:** `Free`
- **Health Check Path:** `/health`
- **Environment Variables:**
  - `ML_API_KEY` = `<long random secret>` (must match `Ml:ApiKey` in `.NET`)
  - `PYTHON_VERSION` = `3.11.9`

### 3. Verify Render Deployment
```powershell
# 1) Wake & check health (first request after sleep takes ~1 min)
curl https://<your-render-service>.onrender.com/health

# 2) Confirm auth blocks missing key (expect 401)
curl -i https://<your-render-service>.onrender.com/meta

# 3) Confirm prediction with key (expect 200)
curl -X POST https://<your-render-service>.onrender.com/predict `
  -H "X-Api-Key: <ML_API_KEY>" `
  -H "Content-Type: application/json" `
  -d '[{"Administrative":2,"Administrative_Duration":45.5,"Informational":0,"Informational_Duration":0,"ProductRelated":35,"ProductRelated_Duration":1250.8,"BounceRates":0.01,"ExitRates":0.03,"PageValues":18.5,"SpecialDay":0,"OperatingSystems":2,"Browser":2,"Region":1,"TrafficType":2,"Month":"Nov","VisitorType":"Returning_Visitor","Weekend":false}]'
```

### Fallback (Plan B — Local Tunnel for Demo)
If Render is unavailable or requires a card:
```powershell
cloudflared tunnel --url http://localhost:8000
```
Put the temporary `https://....trycloudflare.com` URL into `Ml:BaseUrl` for the demo session only.

---

## Part B — ASP.NET Core API + SQL Server on MonsterASP.NET (Free)

### 1. Publish Command
From `d:\AI-2\project\backend`:
```powershell
dotnet publish ShopIntent.Api/ShopIntent.Api.csproj -c Release -o ./publish
```
Verify `./publish/Data/` contains **all 9 files**:
`confusion.json`, `defaults.json`, `eda.json`, `feature_importance.json`, `model_meta.json`, `model_results.json`, `roc.json`, `sample_predictions.csv`, `template.csv`.

### 2. Production Configuration
Copy [backend/ShopIntent.Api/appsettings.Production.example.json](backend/ShopIntent.Api/appsettings.Production.example.json) to `./publish/appsettings.Production.json` (never commit `appsettings.Production.json` to Git) and fill in:
- `ConnectionStrings:Default` (from MonsterASP.NET SQL Server page)
- `Jwt:Key` (48 random chars; generate in PowerShell via `-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | % {[char]$_})`)
- `Auth:CodePepper` (32 random chars)
- `Auth:ExposeResetCode` = `false`
- `Ml:BaseUrl` = `https://<your-render-service>.onrender.com`
- `Ml:ApiKey` = `<same ML_API_KEY as Render>`
- `Email:Provider` = `"Smtp"` with Gmail `User`, 16-char App `Password` (no spaces), and `From`
- `Cors:Origins` = `[]` if frontend is hosted inside `wwwroot/` (same domain), or `["https://<your-frontend-domain>"]` if hosted separately (e.g. Cloudflare Pages / Netlify / GitHub Pages).

> **Runtime Note:** In the MonsterASP.NET control panel, choose **`.NET 9`** to match `<TargetFramework>net9.0</TargetFramework>`. If you prefer `.NET 10` hosting, update `TargetFramework` to `net10.0` and `Microsoft.*` package versions to `10.*` before publishing.
>
> **Frontend SPA Note:** If hosting a React/Vite SPA inside `wwwroot/` with client-side routes (e.g., `/results`), add `app.MapFallbackToFile("index.html");` after `app.MapControllers();` in `Program.cs`.
>
> **256 MB RAM Note:** If large CSV uploads hit memory limits on the 256 MB free tier, set `"Upload": { "MaxRows": 5000 }` and `"Ml": { "ChunkSize": 200 }` in `appsettings.Production.json`.

### 3. Frontend inside `wwwroot` (Same-Origin Setup)
The frontend lives in `frontend/` (static HTML/CSS/ES-module SPA with hash routing `#/...` and relative `/api/...` requests via `window.SHOPINTENT_API = ""`) and is served directly by ASP.NET Core from `backend/ShopIntent.Api/wwwroot/` (`UseDefaultFiles()` + `UseStaticFiles()`).
- Any time you edit frontend files, run the one-command sync script from the repo root before publishing:
  ```powershell
  .\scripts\build_frontend.ps1
  ```
- This cleans `backend/ShopIntent.Api/wwwroot/` and copies only production assets (`index.html`, `assets/`), excluding `node_modules`, `.map` files, `.env*` files, and `.gitignore`.
- Because both the frontend and API share the exact same origin (`https://<your-site>.runasp.net`), keep `"Cors": { "Origins": [] }` in `appsettings.Production.json`.

### 4. Exact Publish + Upload Order (MonsterASP.NET)
Run these commands in exact order before uploading:
1. **Sync frontend into `wwwroot/`** (from `D:\AI-2\project`):
   ```powershell
   .\scripts\build_frontend.ps1
   ```
2. **Publish `.NET 9` API + `wwwroot/` + `Data/`** (from `D:\AI-2\project\backend`):
   ```powershell
   dotnet publish ShopIntent.Api/ShopIntent.Api.csproj -c Release -o ./publish
   ```
3. **Verify `./publish/` contents:**
   - `./publish/wwwroot/index.html` and `./publish/wwwroot/assets/` exist (no `node_modules`, `.map`, or `.env*`).
   - `./publish/Data/` contains all 9 files (`confusion.json`, `defaults.json`, `eda.json`, `feature_importance.json`, `model_meta.json`, `model_results.json`, `roc.json`, `sample_predictions.csv`, `template.csv`).
4. **Create `./publish/appsettings.Production.json` locally** (copy from `ShopIntent.Api/appsettings.Production.example.json`, fill in MonsterASP.NET SQL Server connection string, generated `Jwt:Key` + `Auth:CodePepper`, Render `Ml:BaseUrl` + `Ml:ApiKey`, Gmail `Email` credentials, and `"Cors": { "Origins": [] }`). Never commit this file to Git.
5. **Upload the entire `./publish/` folder** to your MonsterASP.NET site root (via FTP, Visual Studio Publish Profile, or Control Panel) so `ShopIntent.Api.dll`, `wwwroot/`, `Data/`, and `appsettings.Production.json` sit together in the site root.

### 5. First-Run & Email Checks
1. Hit `GET https://<your-site>.runasp.net/api/health` — first request runs EF Core migrations + seeds `12,330` sample rows (~20–60s). Confirm `api: "up"`, `db: "up"`, `ml: "up"`, and `modelVersionMatches: true`.
2. Test `Forgot Password` to verify outbound SMTP port `587` works on MonsterASP.NET. If blocked, switch to `Email:Provider = "Console"` and `Auth:ExposeResetCode = true` for demo mode only (and revert before final handoff), or add an HTTPS email API `IMailer`.

---

## Part C — Steps Only You Can Do (Manual Actions)
1. **GitHub:** Create/push the repo (never commit `appsettings.Production.json`, `user-secrets`, `.venv/`, or `*.pfx`).
2. **Render Account & Service:** Sign up on Render, connect the GitHub repo (`ml-service` root), set `ML_API_KEY` and `PYTHON_VERSION=3.11.9`, and deploy.
3. **MonsterASP.NET Account & Resources:** Sign up, create the `.NET 9` Website (`*.runasp.net`) and `1 GB` SQL Server database, and copy the Connection String.
4. **Gmail App Password:** Enable 2-Step Verification on your Gmail account and create a 16-character App Password for `ShopIntent`.
5. **Secrets & Upload:** Generate `Jwt:Key`, `Auth:CodePepper`, and `ML_API_KEY`, create `appsettings.Production.json` locally in `./publish/`, and upload `./publish/` via Visual Studio Publish Profile, FTP, or GitHub Actions.
6. **Pre-Demo Warmup & Verification:** Run `reconcile.py` against a live upload and open `/api/health` ~5 minutes before the demo so Render wakes up.
