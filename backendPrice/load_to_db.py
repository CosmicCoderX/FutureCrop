"""Import observed market quotes from the supplied source CSV."""
import argparse
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import numpy as np
import pandas as pd

BASE = Path(__file__).resolve().parent
CSV_PATH = BASE / "models" / "Price_Agriculture_commodities_Week.csv"
DB_PATH = BASE / "data" / "prices_verified.db"
CONTEXT = ["commodity", "state", "district", "market", "variety", "grade"]
KEY = [*CONTEXT, "date"]
PRICES = ["min_price", "max_price", "modal_price"]
SCHEMA = """
CREATE TABLE IF NOT EXISTS observed_prices (
    commodity TEXT COLLATE NOCASE NOT NULL,
    state TEXT COLLATE NOCASE NOT NULL,
    district TEXT COLLATE NOCASE NOT NULL,
    market TEXT COLLATE NOCASE NOT NULL,
    variety TEXT COLLATE NOCASE NOT NULL,
    grade TEXT COLLATE NOCASE NOT NULL,
    date TEXT NOT NULL,
    min_price REAL NOT NULL,
    max_price REAL NOT NULL,
    modal_price REAL NOT NULL CHECK(modal_price > 0),
    PRIMARY KEY(commodity, state, district, market, variety, grade, date)
)
"""


def load_and_clean(path=CSV_PATH):
    frame = pd.read_csv(path, encoding="utf-8-sig", low_memory=False)
    frame.columns = frame.columns.str.strip().str.lower().str.replace(r"[^\w]+", "_", regex=True)
    frame = frame.rename(columns={"arrival_date": "date"})
    missing = set(KEY + PRICES) - set(frame.columns)
    if missing:
        raise ValueError(f"Missing required price columns: {', '.join(sorted(missing))}")
    if "is_synth" in frame:
        frame = frame.loc[pd.to_numeric(frame["is_synth"], errors="coerce").eq(0)]
    frame = frame[KEY + PRICES].copy()
    for col in CONTEXT:
        frame[col] = frame[col].astype("string").str.strip().replace("", pd.NA)
    date_text = frame["date"].astype("string").str.strip()
    iso = pd.to_datetime(date_text, format="%Y-%m-%d", errors="coerce")
    day_first = pd.to_datetime(date_text, format="%d-%m-%Y", errors="coerce")
    frame["date"] = iso.fillna(day_first).dt.strftime("%Y-%m-%d")
    for col in PRICES:
        frame[col] = pd.to_numeric(frame[col], errors="coerce")
    frame = frame.dropna()
    frame = frame.loc[np.isfinite(frame[PRICES]).all(axis=1)
                      & frame["modal_price"].gt(0)
                      & frame["min_price"].ge(0)
                      & frame["min_price"].le(frame["modal_price"])
                      & frame["modal_price"].le(frame["max_price"])]
    for col in CONTEXT:
        labels = frame[col].groupby(frame[col].str.casefold()).transform("min")
        frame = frame.assign(**{col: labels})
    frame = frame.drop_duplicates()
    return frame.groupby(KEY, as_index=False)[PRICES].median()


def import_prices(source, database):
    rows = load_and_clean(source)
    if rows.empty:
        raise ValueError("No usable observed prices found in the supplied CSV.")
    database = Path(database)
    database.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database)) as con, con:
        con.execute(SCHEMA)
        con.executemany(
            """
            INSERT INTO observed_prices VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT DO UPDATE SET min_price=excluded.min_price,
                max_price=excluded.max_price, modal_price=excluded.modal_price
            """,
            rows[KEY + PRICES].itertuples(index=False, name=None),
        )
    return len(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=os.environ.get("CROP_CSV", str(CSV_PATH)))
    parser.add_argument("--db", type=Path, default=os.environ.get("PRICE_DB_PATH", str(DB_PATH)))
    args = parser.parse_args()
    count = import_prices(args.csv, args.db)
    print(f"Imported {count:,} observed market quotes into {args.db}.")


if __name__ == "__main__":
    main()
