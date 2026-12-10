import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, 'ml-service'))
os.environ['MODEL_PATH'] = os.path.join(ROOT, 'ml-service', 'pipe.pkl')
os.environ['ML_API_KEY'] = 'secret123'

from fastapi.testclient import TestClient  # noqa: E402
import api  # noqa: E402

c = TestClient(api.app)
H = {'X-Api-Key': 'secret123'}

assert c.get('/health').status_code == 200
assert c.get('/meta').status_code == 401
m = c.get('/meta', headers=H).json()
print('meta:', m['modelName'], m['modelVersion'], m['threshold'], m['known'])

rows = json.load(open(os.path.join(ROOT, 'artifacts', 'parity_input.json'), encoding='utf-8'))
exp = json.load(open(os.path.join(ROOT, 'artifacts', 'parity_expected.json'), encoding='utf-8'))
r = c.post('/predict', json=rows, headers=H)
assert r.status_code == 200, r.text
got = [x['probability'] for x in r.json()['results']]
assert np.allclose(got, exp, atol=1e-9), 'PARITY FAIL'
print('parity OK on', len(got), 'rows')

bad = dict(rows[0])
bad['VisitorType'] = 'Guest'
assert c.post('/predict', json=[bad], headers=H).status_code == 422

bad = dict(rows[0])
bad['BounceRates'] = 1.5
assert c.post('/predict', json=[bad], headers=H).status_code == 422

assert c.post('/predict', json=[], headers=H).status_code == 400

one = dict(rows[0])
one['Month'] = 'Jan'
assert c.post('/predict', json=[one], headers=H).status_code == 200
print('validation OK')
