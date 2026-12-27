import csv
import json
import math
import random
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "data" / "ambulance_trip_data.csv"
MODEL_FILE = BASE_DIR / "data" / "random_forest_eta.json"

FEATURES = [
    "distance_km",
    "traffic_level",
    "time_of_day",
    "weather",
    "average_speed_kmh",
]
TARGET = "actual_travel_time_min"
random.seed(42)


class DecisionTree:
    def __init__(self, max_depth=8, min_samples=5, max_features=3):
        self.max_depth = max_depth
        self.min_samples = min_samples
        self.max_features = max_features
        self.tree = None

    @staticmethod
    def variance(values):
        if not values:
            return 0.0
        mean = sum(values) / len(values)
        return sum((v - mean) ** 2 for v in values) / len(values)

    def best_split(self, X, y):
        best_gain = 0.0
        best_split = None
        parent_variance = self.variance(y)
        feature_count = len(X[0])
        selected = random.sample(
            range(feature_count), min(self.max_features, feature_count)
        )

        for feature in selected:
            values = sorted(set(row[feature] for row in X))
            for i in range(len(values) - 1):
                threshold = (values[i] + values[i + 1]) / 2
                left = [j for j, row in enumerate(X) if row[feature] <= threshold]
                right = [j for j, row in enumerate(X) if row[feature] > threshold]
                if not left or not right:
                    continue

                left_y = [y[j] for j in left]
                right_y = [y[j] for j in right]
                weighted = (
                    len(left_y) / len(y) * self.variance(left_y)
                    + len(right_y) / len(y) * self.variance(right_y)
                )
                gain = parent_variance - weighted
                if gain > best_gain:
                    best_gain = gain
                    best_split = (feature, threshold, left, right)
        return best_split

    def build(self, X, y, depth=0):
        if depth >= self.max_depth or len(y) < self.min_samples * 2 or self.variance(y) == 0:
            return {"value": sum(y) / len(y)}

        split = self.best_split(X, y)
        if split is None:
            return {"value": sum(y) / len(y)}

        feature, threshold, left, right = split
        return {
            "feature": feature,
            "threshold": threshold,
            "left": self.build([X[i] for i in left], [y[i] for i in left], depth + 1),
            "right": self.build([X[i] for i in right], [y[i] for i in right], depth + 1),
        }

    def fit(self, X, y):
        self.tree = self.build(X, y)

    @staticmethod
    def predict_from_tree(tree, row):
        node = tree
        while "value" not in node:
            if row[node["feature"]] <= node["threshold"]:
                node = node["left"]
            else:
                node = node["right"]
        return float(node["value"])


class RandomForest:
    def __init__(self, n_trees=30):
        self.n_trees = n_trees
        self.trees = []

    def fit(self, X, y):
        if not X or len(X) != len(y):
            raise ValueError("Training features and targets are empty or mismatched.")
        self.trees = []
        for _ in range(self.n_trees):
            indices = [random.randrange(len(X)) for _ in range(len(X))]
            sample_X = [X[i] for i in indices]
            sample_y = [y[i] for i in indices]
            tree = DecisionTree()
            tree.fit(sample_X, sample_y)
            self.trees.append(tree.tree)

    def predict_one(self, row):
        if not self.trees:
            raise RuntimeError("Random Forest has not been trained.")
        values = [DecisionTree.predict_from_tree(tree, row) for tree in self.trees]
        return sum(values) / len(values)

    def save(self, path):
        payload = {
            "model_type": "LIFEGRID_PurePython_RandomForest",
            "version": 1,
            "feature_names": FEATURES,
            "target_name": TARGET,
            "n_trees": len(self.trees),
            "trees": self.trees,
            "data_note": "Training records are labelled simulated.",
        }
        with open(path, "w", encoding="utf-8") as file:
            json.dump(payload, file)

    @classmethod
    def load(cls, path):
        with open(path, "r", encoding="utf-8") as file:
            payload = json.load(file)
        if payload.get("model_type") != "LIFEGRID_PurePython_RandomForest":
            raise ValueError("Incompatible LIFEGRID Random Forest model file.")
        model = cls(n_trees=payload["n_trees"])
        model.trees = payload["trees"]
        return model


def load_dataset():
    if not DATA_FILE.exists():
        raise FileNotFoundError(f"Dataset not found: {DATA_FILE}")

    X, y = [], []
    with open(DATA_FILE, newline="", encoding="utf-8-sig") as file:
        reader = csv.DictReader(file)
        required = set(FEATURES + [TARGET, "data_type"])
        missing = required - set(reader.fieldnames or [])
        if missing:
            raise ValueError("CSV is missing columns: " + ", ".join(sorted(missing)))

        for row_number, row in enumerate(reader, start=2):
            if row.get("data_type", "").strip().lower() != "simulated":
                raise ValueError(f"Row {row_number} is not labelled simulated.")
            try:
                features = [float(row[name]) for name in FEATURES]
                target = float(row[TARGET])
            except (TypeError, ValueError):
                raise ValueError(f"Invalid numeric value in CSV row {row_number}.")
            if features[0] <= 0 or features[4] <= 0 or target <= 0:
                raise ValueError(f"Invalid non-positive value in CSV row {row_number}.")
            X.append(features)
            y.append(target)

    if len(X) < 20:
        raise ValueError(f"Only {len(X)} records found; at least 20 are required.")
    return X, y


def train_model():
    X, y = load_dataset()
    indices = list(range(len(X)))
    random.shuffle(indices)
    split = int(len(indices) * 0.8)
    train_indices, test_indices = indices[:split], indices[split:]

    train_X = [X[i] for i in train_indices]
    train_y = [y[i] for i in train_indices]
    test_X = [X[i] for i in test_indices]
    test_y = [y[i] for i in test_indices]

    model = RandomForest(n_trees=30)
    model.fit(train_X, train_y)
    predictions = [model.predict_one(row) for row in test_X]

    mae = sum(abs(a - p) for a, p in zip(test_y, predictions)) / len(test_y)
    rmse = math.sqrt(
        sum((a - p) ** 2 for a, p in zip(test_y, predictions)) / len(test_y)
    )

    model.save(MODEL_FILE)
    print("\n========== TRAINING RESULTS ==========")
    print("Random Forest training completed!")
    print(f"Total records: {len(X)}")
    print(f"Training records: {len(train_X)}")
    print(f"Testing records: {len(test_X)}")
    print(f"Number of trees: {model.n_trees}")
    print(f"MAE: {mae:.2f} minutes")
    print(f"RMSE: {rmse:.2f} minutes")
    print(f"Model saved: {MODEL_FILE}")
    print("Note: Evaluation uses simulated data only.")
    return model


def predict_eta(distance_km, traffic_level, time_of_day, weather, average_speed_kmh):
    if not MODEL_FILE.exists():
        raise FileNotFoundError(f"Trained model not found: {MODEL_FILE}")
    if distance_km <= 0 or average_speed_kmh <= 0:
        raise ValueError("Distance and average speed must be positive.")
    if traffic_level not in (1, 2, 3):
        raise ValueError("Traffic level must be 1, 2 or 3.")
    if not 0 <= time_of_day <= 23:
        raise ValueError("Time of day must be between 0 and 23.")
    if weather not in (0, 1):
        raise ValueError("Weather must be 0 (clear) or 1 (rain).")

    model = RandomForest.load(MODEL_FILE)
    features = [
        float(distance_km), float(traffic_level), float(time_of_day),
        float(weather), float(average_speed_kmh),
    ]
    return model.predict_one(features)


def test_prediction():
    result = predict_eta(
        distance_km=5.0,
        traffic_level=2,
        time_of_day=18,
        weather=0,
        average_speed_kmh=30.0,
    )
    print("\n========== ETA PREDICTION TEST ==========")
    print("Distance: 5.0 km")
    print("Traffic: Medium")
    print("Time: 18:00")
    print("Weather: Clear")
    print(f"Predicted travel time: {result:.2f} minutes")
    print("Note: Simulated-data demonstration, not a real ambulance ETA.")


if __name__ == "__main__":
    train_model()
    test_prediction()
