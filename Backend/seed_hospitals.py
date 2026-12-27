import csv
import re
from pathlib import Path

from app import models
from app.database import Base, SessionLocal, engine


CSV_FILE = Path(__file__).parent / "data" / "bengaluru_hospitals.csv"


def split_facilities(specialties, facilities):
    combined = f"{specialties or ''};{facilities or ''}"
    return [
        item.strip()
        for item in re.split(r"[;,|]", combined)
        if item.strip()
    ]


def main():
    if not CSV_FILE.exists():
        raise FileNotFoundError(f"CSV file not found: {CSV_FILE}")

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    added = 0

    try:
        with CSV_FILE.open("r", encoding="utf-8-sig", newline="") as file:
            rows = csv.DictReader(file)

            for row in rows:
                name = (row.get("Hospital_Name") or "").strip()
                if not name:
                    continue

                try:
                    latitude = float(row["Latitude"])
                    longitude = float(row["Longitude"])
                except (KeyError, TypeError, ValueError):
                    continue

                duplicate = (
                    db.query(models.Hospital.id)
                    .filter(
                        models.Hospital.name == name,
                        models.Hospital.latitude == latitude,
                        models.Hospital.longitude == longitude,
                    )
                    .first()
                )
                if duplicate:
                    continue

                try:
                    beds = int(float(row.get("Total_Num_Beds") or 0))
                except (TypeError, ValueError):
                    beds = 0

                hospital = models.Hospital(
                    name=name,
                    address=(row.get("Address") or "Bengaluru").strip(),
                    latitude=latitude,
                    longitude=longitude,
                    facilities=split_facilities(
                        row.get("Specialties"),
                        row.get("Facilities"),
                    ),
                    available_beds=max(beds, 0),
                    phone=(row.get("Telephone") or "").strip() or None,
                )
                db.add(hospital)
                added += 1

        db.commit()
        print(f"Imported {added} Bengaluru hospitals.")

    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()