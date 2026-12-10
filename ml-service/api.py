# Local run:  uvicorn api:app --host 127.0.0.1 --port 8000
# Render run: uvicorn api:app --host 0.0.0.0 --port $PORT
import hashlib
import hmac
import os
import pickle
from typing import List, Literal

import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from features import add_features  # noqa: F401 (must be imported before pickle.loads)

MODEL_PATH = os.getenv('MODEL_PATH', 'pipe.pkl')
API_KEY = os.getenv('ML_API_KEY', '')  # empty = no auth (local dev only)
MAX_ROWS = int(os.getenv('MAX_ROWS', '2000'))

with open(MODEL_PATH, 'rb') as f:
    _raw = f.read()
bundle = pickle.loads(_raw)
PIPE, THR, COLS = bundle['pipeline'], float(bundle['threshold']), list(bundle['raw_columns'])
MODEL_NAME = bundle['model_name']
VERSION = hashlib.sha256(_raw).hexdigest()[:10]

_cat = PIPE.named_steps['prep'].named_steps['encode'].named_transformers_['cat']
KNOWN = {
    'Month': [str(x) for x in _cat.categories_[0]],
    'VisitorType': [str(x) for x in _cat.categories_[1]],
}

MonthName = Literal['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'Jul', 'Aug',
                    'Sep', 'Oct', 'Nov', 'Dec']
VisitorName = Literal['New_Visitor', 'Returning_Visitor', 'Other']


class Visit(BaseModel):
    Administrative: int = Field(ge=0)
    Administrative_Duration: float = Field(ge=0)
    Informational: int = Field(ge=0)
    Informational_Duration: float = Field(ge=0)
    ProductRelated: int = Field(ge=0)
    ProductRelated_Duration: float = Field(ge=0)
    BounceRates: float = Field(ge=0, le=1)
    ExitRates: float = Field(ge=0, le=1)
    PageValues: float = Field(ge=0)
    SpecialDay: float = Field(ge=0, le=1)
    OperatingSystems: int
    Browser: int
    Region: int
    TrafficType: int
    Month: MonthName
    VisitorType: VisitorName
    Weekend: bool


def check_key(x_api_key: str = Header(default='')):
    if API_KEY and not hmac.compare_digest(x_api_key, API_KEY):
        raise HTTPException(status_code=401, detail='invalid api key')


app = FastAPI(title='ShopIntent ML Service', version=VERSION)


@app.get('/health')
def health():
    return {'status': 'ok', 'modelName': MODEL_NAME, 'modelVersion': VERSION}


@app.get('/meta', dependencies=[Depends(check_key)])
def meta():
    return {
        'modelName': MODEL_NAME,
        'modelVersion': VERSION,
        'threshold': THR,
        'known': KNOWN,
        'maxRows': MAX_ROWS,
    }


@app.post('/predict', dependencies=[Depends(check_key)])
def predict(visits: List[Visit]):
    if not visits:
        raise HTTPException(status_code=400, detail='empty list')
    if len(visits) > MAX_ROWS:
        raise HTTPException(status_code=413, detail=f'max {MAX_ROWS} rows per request')
    df = pd.DataFrame([v.model_dump() for v in visits])[COLS]
    probs = PIPE.predict_proba(df)[:, 1]
    return {
        'modelName': MODEL_NAME,
        'modelVersion': VERSION,
        'threshold': THR,
        'results': [{'probability': float(p), 'willBuy': bool(p >= THR)} for p in probs],
    }
