import pandas as pd


def add_features(df):
    df = df.copy()
    df['Weekend'] = df['Weekend'].astype(int)

    df['TotalPages'] = df['Administrative'] + df['Informational'] + df['ProductRelated']
    df['TotalTime'] = (
        df['Administrative_Duration']
        + df['Informational_Duration']
        + df['ProductRelated_Duration']
    )

    for new_col, dur, cnt in [
        ('Adm_time_per_page', 'Administrative_Duration', 'Administrative'),
        ('Info_time_per_page', 'Informational_Duration', 'Informational'),
        ('Pr_time_per_page', 'ProductRelated_Duration', 'ProductRelated'),
    ]:
        df[new_col] = (df[dur] / df[cnt].where(df[cnt] > 0)).fillna(0)
    return df
