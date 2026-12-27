"""
Build the LIFEGRID Pune road graph from OpenStreetMap.

Run from the Backend folder:
    .\.venv\Scripts\python.exe road_graph_pune.py

The script downloads the drivable road network for Pune using OSMnx and
saves a NetworkX MultiDiGraph compatible with app/dijkstra.py.
"""

import os
import pickle
from pathlib import Path

import networkx as nx
import osmnx as ox

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_FILE = DATA_DIR / "pune_road_graph.pkl"
PLACE = "Pune, Maharashtra, India"


def build_road_graph():
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    print(f"Downloading drivable road network for {PLACE}...")
    print("This may take a few minutes depending on your connection.")

    # OSMnx returns a directed MultiDiGraph and preserves one-way streets.
    graph = ox.graph_from_place(
        PLACE,
        network_type="drive",
        simplify=True,
        retain_all=True,
    )

    if graph.number_of_nodes() == 0 or graph.number_of_edges() == 0:
        raise RuntimeError("OpenStreetMap returned an empty Pune road network.")

    # Match the node and edge attributes expected by LIFEGRID's Dijkstra code.
    for node_id, attributes in graph.nodes(data=True):
        attributes["latitude"] = float(attributes["y"])
        attributes["longitude"] = float(attributes["x"])

    for _u, _v, _key, attributes in graph.edges(keys=True, data=True):
        length = attributes.get("length")
        if length is None:
            raise RuntimeError("A road edge is missing its OSM length.")
        attributes["length_m"] = float(length)
        attributes["weight"] = float(length)

    # Keep the graph as a directed MultiDiGraph (one-way roads matter).
    with OUTPUT_FILE.open("wb") as file:
        pickle.dump(graph, file, protocol=pickle.HIGHEST_PROTOCOL)

    print("\nPUNE ROAD GRAPH CREATED SUCCESSFULLY")
    print("-----------------------------------")
    print("Graph type:", type(graph).__name__)
    print("Graph nodes:", graph.number_of_nodes())
    print("Graph edges:", graph.number_of_edges())
    print("Saved at:", OUTPUT_FILE)


if __name__ == "__main__":
    build_road_graph()
