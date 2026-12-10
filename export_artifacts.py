import hashlib
import json
import os
import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix, roc_auc_score, roc_curve
from sklearn.model_selection import train_test_split

MONTH_ORDER = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'Jul', 'Aug',
               'Sep', 'Oct', 'Nov', 'Dec']
NUMERIC_RANGE_COLS = ['Administrative', 'Administrative_Duration',
                      'Informational', 'Informational_Duration',
                      'ProductRelated', 'ProductRelated_Duration',
                      'BounceRates', 'ExitRates', 'PageValues']
ID_COLS = ['OperatingSystems', 'Browser', 'Region', 'TrafficType']
SPECIAL_DAY_BINS = [-0.001, 0, 0.2, 0.4, 0.6, 0.8, 1.0]
SPECIAL_DAY_LABELS = ['0.0', '0.0-0.2', '0.2-0.4', '0.4-0.6', '0.6-0.8', '0.8-1.0']
SAMPLE_SIZE = 12330


def _dump(obj, path):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


def _rate_table(df, by):
    return df.groupby(by, observed=False)['Revenue'].agg(['count', 'mean'])


def export_all(out_dir, trained_pipelines, thresholds, results, best_model_name,
               X, y, X_train, X_val, X_test, y_test, cat_cols,
               pkl_path='pipe.pkl'):
    os.makedirs(out_dir, exist_ok=True)
    with open(pkl_path, 'rb') as f:
        version = hashlib.sha256(f.read()).hexdigest()[:10]
    best_pipe = trained_pipelines[best_model_name]
    best_thr = float(thresholds[best_model_name])

    # 1) model_meta.json
    _dump(
        {'modelName': best_model_name, 'modelVersion': version, 'threshold': best_thr},
        f'{out_dir}/model_meta.json',
    )

    # 2) model_results.json
    models = []
    for name, row in results.iterrows():
        models.append({
            'name': name,
            'isBest': name == best_model_name,
            'threshold': float(row['threshold']),
            'valF1': float(row['val_f1']),
            'test': {
                'accuracy': float(row['test_accuracy']),
                'precision': float(row['test_precision']),
                'recall': float(row['test_recall']),
                'f1': float(row['test_f1']),
                'rocAuc': float(row['test_roc_auc']),
                'prAuc': float(row['test_pr_auc']),
            },
        })
    _dump(
        {
            'best': best_model_name,
            'baselineAccuracy': float(1 - y_test.mean()),
            'split': {
                'train': int(len(X_train)),
                'val': int(len(X_val)),
                'test': int(len(X_test)),
                'testBuyers': int(y_test.sum()),
            },
            'models': models,
        },
        f'{out_dir}/model_results.json',
    )

    # 3) roc.json + 4) confusion.json (Test split, per model)
    roc_models, cm_models = [], []
    for name, pipe in trained_pipelines.items():
        probs = pipe.predict_proba(X_test)[:, 1]
        fpr, tpr, _ = roc_curve(y_test, probs)
        idx = np.unique(np.linspace(0, len(fpr) - 1, min(120, len(fpr))).astype(int))
        roc_models.append({
            'name': name,
            'auc': float(roc_auc_score(y_test, probs)),
            'fpr': fpr[idx].round(4).tolist(),
            'tpr': tpr[idx].round(4).tolist(),
        })
        pred = (probs >= thresholds[name]).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_test, pred, labels=[0, 1]).ravel()
        cm_models.append({
            'name': name,
            'threshold': float(thresholds[name]),
            'tn': int(tn),
            'fp': int(fp),
            'fn': int(fn),
            'tp': int(tp),
        })
    _dump({'models': roc_models}, f'{out_dir}/roc.json')
    _dump({'models': cm_models}, f'{out_dir}/confusion.json')

    # 5) feature_importance.json (best model, aggregated to raw/engineered feature)
    prep = best_pipe.named_steps['prep'].named_steps['encode']
    names = list(prep.get_feature_names_out())
    model = best_pipe.named_steps['model']
    if hasattr(model, 'feature_importances_'):
        imp, method = np.asarray(model.feature_importances_, dtype=float), 'tree feature_importances_'
    elif hasattr(model, 'coef_'):
        imp, method = np.abs(model.coef_).ravel(), 'abs(coefficients) on scaled data'
    else:
        imp, method = np.zeros(len(names)), 'unavailable'
    agg = {}
    for n, v in zip(names, imp):
        raw = n.split('__', 1)[1]
        for c in cat_cols:
            if raw.startswith(c + '_'):
                raw = c
                break
        agg[raw] = agg.get(raw, 0.0) + float(v)
    total = sum(agg.values()) or 1.0
    items = sorted(
        ({'feature': k, 'importance': v / total} for k, v in agg.items()),
        key=lambda d: -d['importance'],
    )
    _dump({'model': best_model_name, 'method': method, 'items': items[:15]},
          f'{out_dir}/feature_importance.json')

    # 6) eda.json (full cleaned dataset, SpecialDay binned per EDA_fixed.ipynb)
    df = X.copy()
    df['Revenue'] = y.values
    df['Weekend'] = df['Weekend'].astype(int)
    m = _rate_table(df, 'Month')
    m = m.reindex([x for x in MONTH_ORDER if x in m.index])
    v = _rate_table(df, 'VisitorType')
    mv = df.groupby(['Month', 'VisitorType'])['Revenue'].mean().unstack()
    mv = mv.reindex([x for x in MONTH_ORDER if x in mv.index])
    sd_bins = pd.cut(df['SpecialDay'], bins=SPECIAL_DAY_BINS, labels=SPECIAL_DAY_LABELS)
    sd = df.groupby(sd_bins, observed=False)['Revenue'].agg(['count', 'mean']).reindex(SPECIAL_DAY_LABELS)
    wk = _rate_table(df, 'Weekend')
    eda = {
        'totals': {
            'sessions': int(len(df)),
            'buyers': int(df.Revenue.sum()),
            'purchaseRate': float(df.Revenue.mean()),
        },
        'byMonth': {
            'labels': m.index.tolist(),
            'sessions': m['count'].astype(int).tolist(),
            'rate': m['mean'].round(4).tolist(),
        },
        'byVisitorType': {
            'labels': v.index.tolist(),
            'sessions': v['count'].astype(int).tolist(),
            'rate': v['mean'].round(4).tolist(),
        },
        'byMonthVisitor': {
            'labels': mv.index.tolist(),
            'series': {
                c: [None if pd.isna(x) else round(float(x), 4) for x in mv[c]]
                for c in mv.columns
            },
        },
        'bySpecialDay': {
            'labels': [str(x) for x in sd.index],
            'sessions': sd['count'].fillna(0).astype(int).tolist(),
            'rate': sd['mean'].fillna(0).round(4).tolist(),
        },
        'byWeekend': {
            'labels': ['Weekday' if k == 0 else 'Weekend' for k in wk.index],
            'sessions': wk['count'].astype(int).tolist(),
            'rate': wk['mean'].round(4).tolist(),
        },
    }
    _dump(eda, f'{out_dir}/eda.json')

    # 7) defaults.json (full X_train stats + known categories)
    cat = best_pipe.named_steps['prep'].named_steps['encode'].named_transformers_['cat']
    defaults = {c: float(X_train[c].median()) for c in NUMERIC_RANGE_COLS}
    defaults['SpecialDay'] = 0.0
    defaults.update({c: int(X_train[c].mode()[0]) for c in ID_COLS})
    ranges = {
        c: {
            'min': float(X_train[c].min()),
            'p50': float(X_train[c].median()),
            'p99': float(X_train[c].quantile(0.99)),
            'max': float(X_train[c].max()),
        }
        for c in NUMERIC_RANGE_COLS
    }
    _dump(
        {
            'defaults': defaults,
            'ranges': ranges,
            'known': {c: [str(x) for x in cats] for c, cats in zip(cat_cols, cat.categories_)},
        },
        f'{out_dir}/defaults.json',
    )

    # 8) sample_predictions.csv (stratified 12,330-row sample from held-out TEST split)
    if len(X_test) >= SAMPLE_SIZE:
        X_sample, _, y_sample, _ = train_test_split(
            X_test, y_test, train_size=SAMPLE_SIZE, stratify=y_test, random_state=42
        )
        sample_source = 'test_split'
    else:
        print(f'WARNING: test split has {len(X_test)} < {SAMPLE_SIZE} rows; falling back to full cleaned dataset.')
        X_sample, _, y_sample, _ = train_test_split(
            X, y, train_size=min(SAMPLE_SIZE, len(X)), stratify=y, random_state=42
        )
        sample_source = 'full_dataset'

    probs_sample = best_pipe.predict_proba(X_sample)[:, 1]
    s = X_sample.copy()
    s.insert(0, 'SessionId', [f'S-{i + 1:05d}' for i in range(len(s))])
    s['Weekend'] = s['Weekend'].astype(int)
    s['Revenue'] = y_sample.values.astype(int)
    s['Probability'] = np.round(probs_sample, 6)
    s.to_csv(f'{out_dir}/sample_predictions.csv', index=False)

    # 9) parity_input.json & parity_expected.json
    chk = X_test.head(50)
    chk.assign(Weekend=chk['Weekend'].astype(bool)).to_json(
        f'{out_dir}/parity_input.json', orient='records'
    )
    _dump(best_pipe.predict_proba(chk)[:, 1].tolist(), f'{out_dir}/parity_expected.json')

    print('exported to', out_dir, '| model:', best_model_name, '| thr:',
          round(best_thr, 4), '| version:', version, '| sample:', len(s), f'({sample_source})')
