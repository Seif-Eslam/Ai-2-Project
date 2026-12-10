# ShopIntent API — Frontend Developer Guide

## 1. Base URLs & Interactive Docs

| Environment | Base URL |
|---|---|
| **Production (Hosted)** | `https://shopintent-api.runasp.net` *(or `http://shopintent-api.runasp.net` if SSL is not enabled yet)* |
| **Swagger UI** | `https://shopintent-api.runasp.net/swagger` |
| **OpenAPI JSON** | `https://shopintent-api.runasp.net/openapi/v1.json` |

- **CORS:** Open for all origins, headers, and HTTP methods (`Access-Control-Allow-Origin: *`), with `Content-Disposition` exposed for CSV file downloads.
- **JSON Naming:** ASP.NET Core default **camelCase** for all C# DTOs/objects (e.g., `accessToken`, `willBuy`, `sessionId`), except raw JSON artifacts where documented below.

---

## 2. Authentication & Error Format

### Bearer Token Header
All protected endpoints require:
```http
Authorization: Bearer <accessToken>
```
- Access token lifetime: **30 minutes**
- Refresh token lifetime: **30 days** (`rememberMe: true`) or **24 hours** (`rememberMe: false`)
- **Refresh token rotation:** Calling `POST /api/auth/refresh` revokes the old refresh token and returns a **new** `accessToken` + **new** `refreshToken`. Always store both new tokens!

### Standard Error Format (`application/problem+json`)
Business/validation errors return RFC 7807 `ProblemDetails` with a machine-readable `code` and optional `data`:
```json
{
  "title": "One or more fields are invalid.",
  "status": 400,
  "code": "validation_failed",
  "data": {
    "errors": {
      "Email": ["The Email field is required."]
    }
  }
}
```
Common global status codes:
- `401 Unauthorized` — missing/expired/invalid JWT (`accessToken`). Refresh via `POST /api/auth/refresh`.
- `429 Too Many Requests` — rate limit hit on `/api/auth/*` (**10 requests / minute** per IP).
- `503 Service Unavailable` (`code: "ml_unavailable"`) — Python ML service on Render is waking up or unreachable; retry after ~30–60 seconds.

---

## 3. Endpoints Summary

| Group | Method & Path | Auth | Purpose |
|---|---|---|---|
| **Health** | `GET /api/health` | Public | API, SQL DB, and ML service status |
| **Auth** | `POST /api/auth/register` | Public | Create account + get tokens |
| | `POST /api/auth/login` | Public | Sign in + get tokens |
| | `POST /api/auth/refresh` | Public | Rotate refresh token & get new access token |
| | `POST /api/auth/logout` | Public | Revoke refresh token |
| | `GET /api/auth/me` | Bearer | Current signed-in user profile |
| | `POST /api/auth/forgot-password` | Public | Send 6-digit email reset code |
| | `POST /api/auth/verify-reset-code` | Public | Verify 6-digit code -> get `resetToken` |
| | `POST /api/auth/reset-password` | Public | Set new password using `resetToken` |
| **Batches** | `POST /api/batches/validate` | Bearer | Dry-run CSV validation (no ML/DB save) |
| | `POST /api/batches` | Bearer | Upload CSV, score via ML, save batch |
| | `GET /api/batches/latest` | Bearer | User's latest batch (or seeded Sample batch) |
| | `GET /api/batches/{id}/summary` | Bearer | Dashboard KPIs & chart aggregations |
| | `GET /api/batches/{id}/sessions` | Bearer | Paginated/filtered session predictions table |
| | `GET /api/batches/{id}/export` | Bearer | Download scored CSV file |
| | `DELETE /api/batches/{id}` | Bearer | Delete user-uploaded batch |
| **Predict** | `POST /api/predict/single` | Bearer | Score one visitor session |
| | `POST /api/predict/whatif` | Bearer | Compare baseline vs simulated session |
| **Models** | `GET /api/models/performance` | Bearer | Model metrics, ROC curve, confusion matrix |
| | `GET /api/models/feature-importance` | Bearer | Top 15 model features & importances |
| **Insights** | `GET /api/insights/behavior` | Bearer | Historical EDA chart datasets |
| **Reference** | `GET /api/meta` | Bearer | Active model, threshold, limits, known enums |
| | `GET /api/columns` | Bearer | CSV column specifications |
| | `GET /api/reference/defaults` | Bearer | Default values, percentiles, known categories |
| | `GET /api/sample?take=5` | Bearer | Preview rows from seeded sample batch |
| | `GET /api/template.csv` | Public | Download blank CSV template |

---

## 4. Health

### `GET /api/health`
Auth: **Public**  
Use on app startup to check API, DB, and ML cold-start status (probes ML for up to 6 seconds).

**Response `200 OK`:**
```json
{
  "api": "up",
  "db": "up",
  "ml": "up",
  "modelVersion": "af60922da4",
  "modelVersionMatches": true
}
```
> `ml` is `"up"` or `"down_or_waking"`. When `"down_or_waking"`, `modelVersionMatches` is `null` (the Render free-tier ML service may take ~30–60s to wake up).

---

## 5. Authentication (`/api/auth/*`)

> All `/api/auth/*` endpoints share a rate limit of **10 requests per minute per IP** (`429` on excess).

### Password Rules
- Minimum **8** characters (max 128)
- At least **1 uppercase** letter (`A–Z`)
- At least **1 digit or symbol**

### `POST /api/auth/register`
Auth: **Public**

**Request Body:**
```json
{
  "fullName": "Zakarya Keshta",
  "storeName": "TechZone Store",
  "email": "z@techzone.co",
  "password": "Test@1234",
  "acceptTerms": true
}
```
- `fullName`: required, 2–100 chars
- `storeName`: required, 2–100 chars
- `email`: required, valid email, max 254 chars
- `password`: required, 8–128 chars, meets password rules
- `acceptTerms`: must be `true`

**Response `201 Created`:**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "accessExpiresAt": "2026-12-10T01:26:36Z",
  "refreshToken": "base64url-token...",
  "refreshExpiresAt": "2026-12-11T00:56:36Z",
  "user": {
    "id": "guid-string",
    "fullName": "Zakarya Keshta",
    "storeName": "TechZone Store",
    "email": "z@techzone.co"
  }
}
```
**Errors:**
- `400` `terms_not_accepted`
- `400` `weak_password` (`data`: `[{ code, description }]`)
- `409` `email_taken`

---

### `POST /api/auth/login`
Auth: **Public**

**Request Body:**
```json
{
  "email": "z@techzone.co",
  "password": "Test@1234",
  "rememberMe": true
}
```
**Response `200 OK`:** Same `AuthResponse` shape as `/register`.

**Errors:**
- `401` `invalid_credentials`
- `423` `account_locked` (after 5 failed attempts; locked for 5 minutes)

---

### `POST /api/auth/refresh`
Auth: **Public**

**Request Body:**
```json
{
  "refreshToken": "<current-refresh-token>"
}
```
**Response `200 OK`:** Same `AuthResponse` shape with **new** `accessToken` and **new** `refreshToken`.  
**Errors:** `401` `invalid_refresh_token`

---

### `POST /api/auth/logout`
Auth: **Public**

**Request Body:**
```json
{
  "refreshToken": "<current-refresh-token>"
}
```
**Response:** `204 No Content` (always succeeds even if token was already expired/revoked; clear local tokens on client).

---

### `GET /api/auth/me`
Auth: **Bearer JWT**

**Response `200 OK`:**
```json
{
  "id": "guid-string",
  "fullName": "Zakarya Keshta",
  "storeName": "TechZone Store",
  "email": "z@techzone.co"
}
```
**Errors:** `401` `unauthorized`

---

### Password Reset Flow (3 Steps)

#### Step 1 — `POST /api/auth/forgot-password`
Auth: **Public**

**Request Body:**
```json
{ "email": "z@techzone.co" }
```
**Response `200 OK`:**
```json
{
  "message": "If an account exists for this email, a 6-digit code was sent.",
  "resendAfterSeconds": 60,
  "expiresInSeconds": 600,
  "devCode": null
}
```
> Uses a 60-second cooldown per email; `devCode` is `null` in Production (code is emailed via SMTP).

#### Step 2 — `POST /api/auth/verify-reset-code`
Auth: **Public**

**Request Body:**
```json
{
  "email": "z@techzone.co",
  "code": "123456"
}
```
- `code`: required, exactly 6 digits (`^\d{6}$`)

**Response `200 OK`:**
```json
{
  "resetToken": "CfDJ8..."
}
```
**Errors:**
- `400` `reset_code_invalid` (`data`: `{ "attemptsLeft": 4 }`, max 5 attempts)
- `400` `reset_code_expired`
- `429` `reset_too_many_attempts`

#### Step 3 — `POST /api/auth/reset-password`
Auth: **Public**

**Request Body:**
```json
{
  "email": "z@techzone.co",
  "resetToken": "CfDJ8...",
  "newPassword": "NewPass#2026",
  "confirmPassword": "NewPass#2026"
}
```
**Response `200 OK`:**
```json
{
  "message": "Password updated. Sign in with your new password."
}
```
**Errors:** `400` `password_mismatch`, `400` `reset_token_invalid`, `400` `weak_password`

---

## 6. CSV Batches & Dashboard (`/api/batches/*`)

All `/api/batches/*` endpoints require **Bearer JWT**.  
Upload limits: `.csv` only, max **10 MB** file size (12 MB HTTP limit), max **10,000** rows. The backend automatically keeps only the **5 most recent** batches per user (plus the shared Sample batch).

### `POST /api/batches/validate`
Auth: **Bearer JWT**  
Content-Type: `multipart/form-data` (form field name: **`file`**)

Dry-runs CSV parsing and validation without calling ML or saving to the database.

**Response `200 OK`:**
```json
{
  "valid": false,
  "report": {
    "totalRows": 100,
    "errorRows": 2,
    "truncated": false,
    "tooManyRows": false,
    "missingColumns": [],
    "unknownColumns": [],
    "errors": [
      { "row": 3, "column": "VisitorType", "message": "...", "value": "Guest" }
    ],
    "warnings": [
      "3 rows had empty optional values; training defaults were used."
    ]
  }
}
```
**Errors (file-level):** `400` `csv_missing_file`, `400` `csv_wrong_type`, `413` `csv_too_large`

---

### `POST /api/batches`
Auth: **Bearer JWT**  
Content-Type: `multipart/form-data` (form field name: **`file`**)

Validates the CSV, scores all sessions via the ML service, saves the batch & predictions to SQL Server, and returns batch metadata.

**Response `201 Created`:**
```json
{
  "batchId": 2,
  "rowCount": 250,
  "warnings": [],
  "modelName": "XGBoost",
  "modelVersion": "af60922da4",
  "threshold": 0.3708265423774719
}
```
**Errors:**
- `400` `csv_missing_file` / `csv_wrong_type`
- `413` `csv_too_large` / `csv_too_many_rows` (`data`: `CsvReport`)
- `422` `csv_missing_columns` / `csv_empty` / `csv_validation_failed` (`data`: `CsvReport`)
- `503` `ml_unavailable`

---

### `GET /api/batches/latest`
Auth: **Bearer JWT**  
Returns the current user's most recent uploaded batch, or falls back to the seeded Sample batch (`isSample: true`, 12,330 rows) if the user hasn't uploaded anything yet.

**Response `200 OK`:**
```json
{
  "id": 1,
  "fileName": "online_shoppers.csv (sample)",
  "uploadedAt": "2026-12-07T18:53:03.4438115Z",
  "isSample": true,
  "modelName": "XGBoost",
  "modelVersion": "af60922da4",
  "threshold": 0.3708265423774719,
  "rowCount": 12330
}
```
**Errors:** `404` `batch_not_found`

---

### `GET /api/batches/{id}/summary`
Auth: **Bearer JWT**  
Returns full KPI totals and chart series for the dashboard.

**Response `200 OK`:**
```json
{
  "batch": {
    "id": 1,
    "fileName": "online_shoppers.csv (sample)",
    "uploadedAt": "2026-12-07T18:53:03.4438115Z",
    "isSample": true,
    "modelName": "XGBoost",
    "modelVersion": "af60922da4",
    "threshold": 0.3708265423774719,
    "rowCount": 12330
  },
  "totals": {
    "sessions": 12330,
    "predictedBuyers": 2410,
    "predictedBuyerRate": 0.195458,
    "actualBuyers": 1908,
    "actualPurchaseRate": 0.154745,
    "monthsCount": 10
  },
  "classBalance": {
    "basis": "actual",
    "purchase": 1908,
    "noPurchase": 10422
  },
  "segments": {
    "high": 2410,
    "medium": 1105,
    "low": 8815
  },
  "sessionsPerMonth": {
    "labels": ["Feb", "Mar", "May", "June", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "sessions": [184, 1907, 3364, 288, 432, 433, 449, 549, 2998, 1726],
    "buyers": [10, 210, 420, 45, 70, 82, 95, 130, 990, 358],
    "buyerRate": [0.0543, 0.1101, 0.1248, 0.1562, 0.162, 0.1893, 0.2115, 0.2367, 0.3302, 0.2074],
    "peak": "May"
  },
  "byVisitorType": {
    "labels": ["New_Visitor", "Other", "Returning_Visitor"],
    "sessions": [1694, 85, 10551],
    "buyerRate": [0.29, 0.21, 0.18]
  },
  "warnings": []
}
```
> Note: For user-uploaded batches (`isSample: false`), `totals.actualBuyers` and `totals.actualPurchaseRate` are `null`, and `classBalance.basis` is `"predicted"`.

**Errors:** `404` `batch_not_found`

---

### `GET /api/batches/{id}/sessions`
Auth: **Bearer JWT**  
Paginated, filterable, sortable table of scored sessions.

**Query Parameters:**
| Param | Default | Allowed Values |
|---|---|---|
| `page` | `1` | `>= 1` |
| `pageSize` | `25` | Clamped to `10..100` |
| `prediction` | `all` | `all`, `buy`, `nobuy` |
| `segment` | `all` | `all`, `high`, `medium`, `low` |
| `q` | `null` | Substring search on `sessionId` |
| `sort` | `probability_desc` | `probability_desc`, `probability_asc`, `session` |

**Response `200 OK`:**
```json
{
  "page": 1,
  "pageSize": 25,
  "total": 2410,
  "totalPages": 97,
  "threshold": 0.3708265423774719,
  "items": [
    {
      "id": 12288,
      "sessionId": "S-12288",
      "probability": 0.99993,
      "willBuy": true,
      "segment": "High",
      "month": "Nov",
      "visitorType": "Returning_Visitor",
      "date": null
    }
  ]
}
```
> `date` is `null` in the Sample batch and ISO datetime string in uploaded batches.

**Errors:** `404` `batch_not_found`

---

### `GET /api/batches/{id}/export`
Auth: **Bearer JWT**  
Downloads the batch's original CSV columns plus `Probability`, `Prediction` (`"Will Buy"` / `"Won't Buy"`), and `Segment` (`"High"` / `"Medium"` / `"Low"`).

**Response `200 OK`:**  
- `Content-Type: text/csv; charset=utf-8`  
- `Content-Disposition: attachment; filename=shopintent_results_{id}.csv`

**Errors:** `404` `batch_not_found`

---

### `DELETE /api/batches/{id}`
Auth: **Bearer JWT**  
Deletes a user-uploaded batch (cannot delete the shared Sample batch).

**Response:** `204 No Content`  
**Errors:** `404` `batch_not_found`

---

## 7. Single & What-If Predictions (`/api/predict/*`)

All `/api/predict/*` endpoints require **Bearer JWT**.

### `SingleVisitRequest` Schema
**Required fields:**
- `date` (`string`, ISO date e.g. `"2026-11-27"`) — `month`, `weekend`, and default `specialDay` are automatically derived from `date`.
- `visitorType` (`"New_Visitor"` | `"Returning_Visitor"` | `"Other"`)
- `productRelated` (`int`, `0..1,000,000`)
- `productRelated_Duration` (`number`, `0..100,000,000`)
- `bounceRates` (`number`, `0..1`)
- `exitRates` (`number`, `0..1`)
- `pageValues` (`number`, `0..1,000,000`)

**Optional fields** *(filled from `defaults.json` or `date` if omitted/null)*:
- `administrative` (`int`, `0..1,000,000`)
- `administrative_Duration` (`number`, `0..100,000,000`)
- `informational` (`int`, `0..1,000,000`)
- `informational_Duration` (`number`, `0..100,000,000`)
- `specialDay` (`number`, `0..1`)
- `operatingSystems` (`int`, `1..10,000`)
- `browser` (`int`, `1..10,000`)
- `region` (`int`, `1..10,000`)
- `trafficType` (`int`, `1..10,000`)

### `POST /api/predict/single`
Auth: **Bearer JWT**

**Request Body:**
```json
{
  "date": "2026-11-27",
  "visitorType": "Returning_Visitor",
  "productRelated": 35,
  "productRelated_Duration": 1250.8,
  "bounceRates": 0.01,
  "exitRates": 0.03,
  "pageValues": 18.5
}
```
**Response `200 OK` (`PredictionDto`):**
```json
{
  "probability": 0.7842,
  "willBuy": true,
  "segment": "High",
  "threshold": 0.3708265423774719,
  "modelName": "XGBoost",
  "modelVersion": "af60922da4",
  "month": "Nov",
  "specialDay": 0.0,
  "warnings": []
}
```
> If `date` falls in `"Jan"` or `"Apr"` (months absent from training data), `warnings` includes a reliability warning.

**Errors:** `400` `validation_failed`, `503` `ml_unavailable`

---

### `POST /api/predict/whatif`
Auth: **Bearer JWT**

**Request Body:**
```json
{
  "baseline": {
    "date": "2026-11-27",
    "visitorType": "Returning_Visitor",
    "productRelated": 35,
    "productRelated_Duration": 1250.8,
    "bounceRates": 0.01,
    "exitRates": 0.03,
    "pageValues": 18.5
  },
  "simulated": {
    "date": "2026-11-27",
    "visitorType": "Returning_Visitor",
    "productRelated": 50,
    "productRelated_Duration": 2100.0,
    "bounceRates": 0.005,
    "exitRates": 0.015,
    "pageValues": 35.0
  }
}
```
**Response `200 OK`:**
```json
{
  "baseline": { "...PredictionDto..." },
  "simulated": { "...PredictionDto..." },
  "delta": 0.1425,
  "decisionChanged": false
}
```
- `delta` = `simulated.probability - baseline.probability`
- `decisionChanged` = `baseline.willBuy !== simulated.willBuy`

**Errors:** `400` `validation_failed`, `503` `ml_unavailable`

---

## 8. Models & Historical Insights

### `GET /api/models/performance`
Auth: **Bearer JWT**

**Response `200 OK`:**
```json
{
  "results": {
    "best": "XGBoost",
    "baselineAccuracy": 0.8452584525845258,
    "split": { "train": 799992, "val": 99999, "test": 99999, "testBuyers": 15474 },
    "models": [
      {
        "name": "Logistic Regression",
        "isBest": false,
        "threshold": 0.4067,
        "valF1": 0.7041,
        "test": { "accuracy": 0.9181, "precision": 0.8001, "recall": 0.6274, "f1": 0.7033, "rocAuc": 0.9176, "prAuc": 0.7929 }
      },
      {
        "name": "Random Forest",
        "isBest": false,
        "threshold": 0.3197,
        "valF1": 0.7921,
        "test": { "accuracy": 0.9388, "precision": 0.8307, "recall": 0.7591, "f1": 0.7933, "rocAuc": 0.9639, "prAuc": 0.8877 }
      },
      {
        "name": "XGBoost",
        "isBest": true,
        "threshold": 0.3708,
        "valF1": 0.8083,
        "test": { "accuracy": 0.9425, "precision": 0.8332, "recall": 0.7855, "f1": 0.8086, "rocAuc": 0.9701, "prAuc": 0.9024 }
      }
    ]
  },
  "roc": {
    "models": [
      { "name": "Logistic Regression", "auc": 0.9175549731893251, "fpr": [0.0, "..."], "tpr": [0.0, "..."] },
      { "name": "Random Forest", "auc": 0.9639, "fpr": ["..."], "tpr": ["..."] },
      { "name": "XGBoost", "auc": 0.9701, "fpr": ["..."], "tpr": ["..."] }
    ]
  },
  "confusion": {
    "models": [
      { "name": "Logistic Regression", "threshold": 0.40671390422766024, "tn": 82100, "fp": 2425, "fn": 5766, "tp": 9708 },
      { "name": "Random Forest", "threshold": 0.3197466957386114, "tn": 82131, "fp": 2394, "fn": 3728, "tp": 11746 },
      { "name": "XGBoost", "threshold": 0.3708265423774719, "tn": 82091, "fp": 2434, "fn": 3319, "tp": 12155 }
    ]
  }
}
```

---

### `GET /api/models/feature-importance`
Auth: **Bearer JWT**

**Response `200 OK`:**
```json
{
  "model": "XGBoost",
  "method": "tree feature_importances_",
  "items": [
    { "feature": "PageValues", "importance": 0.3677652615180129 },
    { "feature": "Month", "importance": 0.19803464752659222 }
  ]
}
```

---

### `GET /api/insights/behavior`
Auth: **Bearer JWT**

**Response `200 OK`:**
```json
{
  "totals": { "sessions": 999990, "buyers": 154744, "purchaseRate": 0.15474554745547456 },
  "byMonth": { "labels": ["Feb", "..."], "sessions": [14776, "..."], "rate": [0.0165, "..."] },
  "byVisitorType": { "labels": ["New_Visitor", "Other", "Returning_Visitor"], "sessions": [137351, 6982, 855657], "rate": [0.2501, 0.1962, 0.1391] },
  "byMonthVisitor": {
    "labels": ["Feb", "..."],
    "series": {
      "New_Visitor": [0.0309, "..."],
      "Other": [0.0097, "..."],
      "Returning_Visitor": [0.0145, "..."]
    }
  },
  "bySpecialDay": { "labels": ["0.0", "0.0-0.2", "0.2-0.4", "0.4-0.6", "0.6-0.8", "0.8-1.0"], "sessions": [380326, "..."], "rate": [0.1738, "..."] },
  "byWeekend": { "labels": ["Weekday", "Weekend"], "sessions": [768048, 231942], "rate": [0.1485, 0.1755] }
}
```

---

## 9. Reference, Defaults, Sample & CSV Template

### `GET /api/meta`
Auth: **Bearer JWT**

**Response `200 OK`:**
```json
{
  "modelName": "XGBoost",
  "modelVersion": "af60922da4",
  "threshold": 0.3708265423774719,
  "segmentRule": {
    "highFrom": 0.3708265423774719,
    "mediumFrom": 0.18541327118873596
  },
  "limits": { "maxRows": 10000, "maxFileMb": 10 },
  "known": {
    "months": ["Aug", "Dec", "Feb", "Jul", "June", "Mar", "May", "Nov", "Oct", "Sep"],
    "visitorTypes": ["New_Visitor", "Other", "Returning_Visitor"]
  }
}
```

---

### `GET /api/columns`
Auth: **Bearer JWT**  
Returns the array of 16 `ColumnSpec` objects (`name`, `required`, `type`, `description`, `allowed`, `example`) for rendering CSV upload instructions/schema tables.

---

### `GET /api/reference/defaults`
Auth: **Bearer JWT**  
Returns training medians/modes (`defaults`), slider bounds (`ranges` with `min`, `p50`, `p99`, `max`), and `known` categories (`Month`, `VisitorType`) for pre-filling the Single Prediction and What-If Simulator forms.

---

### `GET /api/sample?take=5`
Auth: **Bearer JWT** (`take` is clamped to `1..20`)

**Response `200 OK`:**
```json
{
  "batchId": 1,
  "rowCount": 12330,
  "columns": ["SessionId", "Administrative", "..."],
  "rows": [
    ["S-00001", "4", "115.47...", "..."]
  ]
}
```

---

### `GET /api/template.csv`
Auth: **Public**  
Downloads a blank CSV template (`shopintent_template.csv`, `text/csv; charset=utf-8`).
