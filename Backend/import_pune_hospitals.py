"""
Import Pune government and private healthcare facilities into LIFEGRID PostgreSQL.

Put these files in Backend/data/:
  pune govt hospitals dataset.csv
  pune pvt hospitals dataset.csv

Run from Backend:
  .\.venv\Scripts\python.exe .\import_pune_hospitals.py
"""
from pathlib import Path
import pandas as pd

from app.database import SessionLocal
from app.models import Hospital

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

CSV_FILES = [
    (DATA_DIR / "pune govt hospitals dataset.csv", "Government"),
    (DATA_DIR / "pune pvt hospitals dataset.csv", "Private"),
]

def clean_text(value):
    if pd.isna(value):
        return ""
    return str(value).strip()

def main():
    db = SessionLocal()
    inserted = 0
    skipped = 0
    errors = []

    try:
        # Use name + coordinates as the identity because the two source files
        # have independent _id sequences and may contain repeated names.
        existing = db.query(Hospital).all()
        existing_keys = {
            (h.name.strip().casefold(), round(float(h.latitude), 6), round(float(h.longitude), 6))
            for h in existing
        }

        for csv_path, category in CSV_FILES:
            if not csv_path.exists():
                raise FileNotFoundError(
                    f"Missing {csv_path.name}. Copy both CSV files into {DATA_DIR}"
                )

            df = pd.read_csv(csv_path)
            required = {
                "Name of healthcare facility",
                "Type of facility",
                "Ward Name",
                "Latitude",
                "Longitude",
            }
            missing = required - set(df.columns)
            if missing:
                raise ValueError(f"{csv_path.name} is missing columns: {sorted(missing)}")

            for row_number, row in df.iterrows():
                try:
                    name = clean_text(row["Name of healthcare facility"])
                    facility_type = clean_text(row["Type of facility"])
                    ward = clean_text(row["Ward Name"])
                    lat = float(row["Latitude"])
                    lon = float(row["Longitude"])

                    if not name or not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
                        raise ValueError("Missing facility name or invalid coordinates")

                    key = (name.casefold(), round(lat, 6), round(lon, 6))
                    if key in existing_keys:
                        skipped += 1
                        continue

                    address_parts = [part for part in [ward, "Pune", "Maharashtra", "India"] if part]
                    hospital = Hospital(
                        name=name[:120],
                        address=", ".join(address_parts)[:255],
                        latitude=lat,
                        longitude=lon,
                        facilities=[category, facility_type] if facility_type else [category],
                        available_beds=0,  # dataset does not provide live bed availability
                        phone=None,        # dataset does not provide phone numbers
                        is_active=True,
                    )
                    db.add(hospital)
                    existing_keys.add(key)
                    inserted += 1

                except Exception as exc:
                    errors.append(f"{csv_path.name}, row {row_number + 2}: {exc}")

        db.commit()
        print("\\nPUNE HOSPITAL IMPORT COMPLETE")
        print(f"Inserted: {inserted}")
        print(f"Skipped existing/duplicate: {skipped}")
        print(f"Row errors: {len(errors)}")
        for error in errors[:20]:
            print(" -", error)
        if len(errors) > 20:
            print(f" ... and {len(errors) - 20} more")

    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

if __name__ == "__main__":
    main()
