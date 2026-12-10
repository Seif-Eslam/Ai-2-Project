# Usage: python reconcile.py results.csv summary.json
import json
import sys
import pandas as pd

MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export = pd.read_csv(sys.argv[1])
summary = json.load(open(sys.argv[2], encoding='utf-8'))

if 'Month' not in export.columns:
    export['Month'] = pd.to_datetime(export['Date']).dt.month.map(lambda m: MONTHS[m - 1])
buy = export['Prediction'] == 'Will Buy'

assert len(export) == summary['totals']['sessions'], 'sessions'
assert int(buy.sum()) == summary['totals']['predictedBuyers'], 'predictedBuyers'

g = export.groupby('Month').agg(
    sessions=('Month', 'size'),
    buyers=('Prediction', lambda s: int((s == 'Will Buy').sum())),
)
spm = summary['sessionsPerMonth']
assert list(spm['labels']) == [m for m in MONTHS if m in g.index], 'month order/labels'
for label, n, b in zip(spm['labels'], spm['sessions'], spm['buyers']):
    assert g.loc[label, 'sessions'] == n and g.loc[label, 'buyers'] == b, f'month {label}'

seg = export['Segment'].value_counts()
for k in ['High', 'Medium', 'Low']:
    assert int(seg.get(k, 0)) == summary['segments'][k.lower()], f'segment {k}'

assert summary['sessionsPerMonth']['peak'] == g['sessions'].idxmax(), 'peak'
print('OK: all Summary numbers match Export')
