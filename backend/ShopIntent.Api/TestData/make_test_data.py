# Run inside TestData/: python make_test_data.py
import os
import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
N = 600
KNOWN_MONTHS = [2, 3, 5, 6, 7, 8, 9, 10, 11, 12]
month = rng.choice(KNOWN_MONTHS, N)
day = rng.integers(1, 28, N)
dates = pd.to_datetime({'year': np.full(N, 2026), 'month': month, 'day': day})

hot = rng.random(N) < 0.22
adm = rng.poisson(1.0, N)
inf = rng.poisson(0.4, N)
prod = np.where(hot, rng.poisson(35, N), rng.poisson(8, N)) + 1
bounce = np.where(hot, rng.uniform(0, 0.02, N), rng.beta(1, 15, N))

df = pd.DataFrame({
    'SessionId': [f'T-{i:04d}' for i in range(N)],
    'Date': dates.dt.strftime('%Y-%m-%d'),
    'Administrative': adm,
    'Administrative_Duration': (adm * rng.gamma(2, 30, N)).round(1),
    'Informational': inf,
    'Informational_Duration': (inf * rng.gamma(2, 25, N)).round(1),
    'ProductRelated': prod,
    'ProductRelated_Duration': (prod * rng.gamma(2, 25, N)).round(1),
    'BounceRates': bounce.round(4),
    'ExitRates': (bounce + rng.uniform(0, 0.05, N)).round(4),
    'PageValues': np.where(hot, rng.exponential(25, N), 0).round(2),
    'VisitorType': rng.choice(['Returning_Visitor', 'New_Visitor', 'Other'], N, p=[0.8, 0.18, 0.02]),
})

for c in ['OperatingSystems', 'Browser', 'Region', 'TrafficType']:
    df[c] = pd.Series(rng.integers(1, 5, N)).mask(rng.random(N) < 0.5).astype('Int64')

df.to_csv('test_sessions.csv', index=False)

os.makedirs('bad', exist_ok=True)
base = df.head(5).astype(object)


def save(name, frame, **kw):
    frame.to_csv(f'bad/{name}.csv', index=False, **kw)


x = base.copy(); x.loc[1, 'VisitorType'] = 'Guest'; save('bad_visitor_type', x)
x = base.copy(); x.loc[2, 'BounceRates'] = 1.5; save('bad_rate_range', x)
x = base.copy(); x.loc[3, 'ProductRelated'] = -4; save('negative_count', x)
x = base.copy(); x.loc[0, 'Date'] = '27/11/2026'; save('bad_date_format', x)
x = base.copy(); x.loc[1, 'PageValues'] = 'abc'; save('not_a_number', x)
save('missing_column', base.drop(columns=['PageValues']))
save('only_header', base.head(0))
save('semicolon_delimiter', base, sep=';')
x = base.copy(); x['BounceRates'] = x['BounceRates'].astype(str).str.replace('.', ',', regex=False); save('decimal_comma', x, sep=';')
x = base.copy(); x.loc[0, 'Date'] = '2026-01-15'; x.loc[1, 'Date'] = '2026-04-10'; save('unseen_months', x)
x = pd.concat([base, base.head(1)]); save('duplicate_session_id', x)
x = base.copy(); x['Revenue'] = 0; save('extra_unknown_column', x)
big = pd.concat([df] * 20, ignore_index=True).head(10001)
big.to_csv('bad/too_many_rows.csv', index=False)

print('Generated test_sessions.csv and 13 files in bad/')
