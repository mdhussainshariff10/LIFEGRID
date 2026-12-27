import csv
import re
from pathlib import Path

folder = Path(__file__).parent / "data"
source = folder / "hospital_directory.csv"
output = folder / "bengaluru_hospitals.csv"


def text(row, column):
    return (row.get(column) or "").strip()


def coordinates(value):
    parts = (value or "").split(",")
    if len(parts) < 2:
        return None

    try:
        latitude = float(parts[0].strip())
        longitude = float(parts[1].strip())
    except ValueError:
        return None

    if latitude == 0 or longitude == 0:
        return None

    return latitude, longitude


def is_bengaluru(row):
    if text(row, "State").casefold() != "karnataka":
        return False

    place = " ".join(
        text(row, column)
        for column in ("District", "Location", "Town", "Subtown", "Subdistrict")
    ).casefold()

    return (
        ("bengaluru" in place or "bangalore" in place)
        and "rural" not in place
    )


def is_st_john(name):
    normalized = re.sub(r"[^a-z]", "", name.casefold())
    return "stjohn" in normalized or "saintjohn" in normalized


if not source.exists():
    raise FileNotFoundError(f"Could not find {source}")

matches = []

with source.open("r", encoding="utf-8-sig", newline="") as file:
    for row in csv.DictReader(file):
        if not is_bengaluru(row):
            continue

        name = text(row, "Hospital_Name")
        point = coordinates(text(row, "Location_Coordinates"))

        if not name or point is None:
            continue

        latitude, longitude = point
        address_parts = [
            text(row, "Address_Original_First_Line"),
            text(row, "Location"),
            text(row, "Town"),
            text(row, "District"),
            text(row, "Pincode"),
        ]

        matches.append({
            "Hospital_Name": name,
            "Latitude": latitude,
            "Longitude": longitude,
            "Address": ", ".join(part for part in address_parts if part),
            "Specialties": text(row, "Specialties"),
            "Facilities": text(row, "Facilities"),
            "Total_Num_Beds": text(row, "Total_Num_Beds"),
            "Telephone": text(row, "Telephone"),
        })

st_johns = [item for item in matches if is_st_john(item["Hospital_Name"])]
others = [item for item in matches if not is_st_john(item["Hospital_Name"])]

if not st_johns:
    raise SystemExit("St. John's was not found among the Bengaluru records.")

selected = (st_johns[:1] + others[:19])

with output.open("w", encoding="utf-8-sig", newline="") as file:
    columns = [
        "Hospital_Name",
        "Latitude",
        "Longitude",
        "Address",
        "Specialties",
        "Facilities",
        "Total_Num_Beds",
        "Telephone",
    ]
    writer = csv.DictWriter(file, fieldnames=columns)
    writer.writeheader()
    writer.writerows(selected)

print(f"Saved {len(selected)} hospitals to {output}")
for item in selected:
    print(item["Hospital_Name"])