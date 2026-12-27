
# LIFEGRID - Basic ETA Calculator

DEFAULT_AMBULANCE_SPEED = 50  # km per hour


def calculate_eta(distance_km, speed_kmh=DEFAULT_AMBULANCE_SPEED):
    """
    Calculate estimated travel time.

    distance_km: Route distance in kilometres
    speed_kmh: Average speed in kilometres per hour
    """

    if distance_km < 0:
        raise ValueError("Distance cannot be negative.")

    if speed_kmh <= 0:
        raise ValueError("Speed must be greater than zero.")

    time_hours = distance_km / speed_kmh
    time_minutes = time_hours * 60

    total_seconds = round(time_minutes * 60)

    minutes = total_seconds // 60
    seconds = total_seconds % 60

    return {
        "distance_km": round(distance_km, 2),
        "average_speed_kmh": speed_kmh,
        "eta_minutes": round(time_minutes, 2),
        "eta_display": f"{minutes} minutes {seconds} seconds"
    }


if __name__ == "__main__":

    print("LIFEGRID - BASIC ETA CALCULATOR")
    print("--------------------------------")

    distance = float(input("Enter route distance (km): "))

    result = calculate_eta(distance)

    print("\nETA RESULT")
    print("----------")
    print("Distance:", result["distance_km"], "km")
    print("Average speed:", result["average_speed_kmh"], "km/h")
    print("Estimated time:", result["eta_minutes"], "minutes")
    print("ETA:", result["eta_display"])
