"""
Build LIFEGRID's Pune road graph from the downloaded BBBike OSM XML gzip.

Input : Backend/data/pune.osm.gz
Output: Backend/data/pune_road_graph.pkl

Run from the Backend folder:
    .\\.venv\\Scripts\\python.exe .\\road_graph_pune.py
"""

import gzip
import math
import os
import pickle
import xml.etree.ElementTree as ET

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
OSM_FILE = os.path.join(DATA_DIR, "pune.osm.gz")
OUTPUT_FILE = os.path.join(DATA_DIR, "pune_road_graph.pkl")

EXCLUDED_ROADS = {
    "footway", "path", "steps", "cycleway", "pedestrian",
    "bridleway", "corridor", "platform"
}


def calculate_distance(lat1, lon1, lat2, lon2):
    earth_radius = 6371000
    lat1, lon1 = math.radians(lat1), math.radians(lon1)
    lat2, lon2 = math.radians(lat2), math.radians(lon2)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    )
    return earth_radius * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def build_road_graph():
    if not os.path.isfile(OSM_FILE):
        raise FileNotFoundError(f"Input file not found: {OSM_FILE}")

    nodes = {}
    road_ways = []

    print("Reading Pune OSM XML gzip...", flush=True)
    with gzip.open(OSM_FILE, "rb") as source:
        for _event, element in ET.iterparse(source, events=("end",)):
            if element.tag == "node":
                node_id = element.get("id")
                nodes[node_id] = (
                    float(element.get("lat")),
                    float(element.get("lon")),
                )
                element.clear()

            elif element.tag == "way":
                tags = {
                    tag.get("k"): tag.get("v")
                    for tag in element.findall("tag")
                }
                highway = tags.get("highway")

                if highway and highway not in EXCLUDED_ROADS:
                    if (
                        tags.get("access") in {"private", "no"}
                        or tags.get("motor_vehicle") == "no"
                        or tags.get("motorcar") == "no"
                    ):
                        element.clear()
                        continue

                    refs = [nd.get("ref") for nd in element.findall("nd")]
                    if len(refs) >= 2:
                        road_ways.append({
                            "id": element.get("id"),
                            "nodes": refs,
                            "highway": highway,
                            "name": tags.get("name", "Unnamed road"),
                            "oneway": tags.get("oneway", "no"),
                            "junction": tags.get("junction"),
                        })
                element.clear()

    print(f"OSM nodes read: {len(nodes)}", flush=True)
    print(f"Road ways found: {len(road_ways)}", flush=True)

    graph = __import__("networkx").MultiDiGraph()

    print("Adding road nodes and connections...", flush=True)
    for way in road_ways:
        for node_id in way["nodes"]:
            if node_id in nodes and not graph.has_node(node_id):
                lat, lon = nodes[node_id]
                graph.add_node(node_id, latitude=lat, longitude=lon)

    edge_count = 0
    for way in road_ways:
        refs = way["nodes"]
        oneway = way["oneway"]

        if way["junction"] == "roundabout" and oneway == "no":
            oneway = "yes"
        if oneway == "-1":
            refs = list(reversed(refs))
            oneway = "yes"

        for start, end in zip(refs, refs[1:]):
            if start not in nodes or end not in nodes:
                continue

            lat1, lon1 = nodes[start]
            lat2, lon2 = nodes[end]
            distance = calculate_distance(lat1, lon1, lat2, lon2)

            edge_data = {
                "weight": distance,
                "length_m": distance,
                "highway": way["highway"],
                "name": way["name"],
                "way_id": way["id"],
            }
            graph.add_edge(start, end, **edge_data)
            edge_count += 1

            if oneway not in {"yes", "1", "true"}:
                graph.add_edge(end, start, **edge_data)
                edge_count += 1

    if graph.number_of_nodes() == 0 or graph.number_of_edges() == 0:
        raise RuntimeError("No usable road graph was created from pune.osm.gz")

    os.makedirs(DATA_DIR, exist_ok=True)
    temp_file = OUTPUT_FILE + ".tmp"
    print("Saving Pune road graph...", flush=True)
    with open(temp_file, "wb") as target:
        pickle.dump(graph, target, protocol=pickle.HIGHEST_PROTOCOL)
    os.replace(temp_file, OUTPUT_FILE)

    print("\nPUNE ROAD GRAPH CREATED SUCCESSFULLY", flush=True)
    print("Graph nodes:", graph.number_of_nodes(), flush=True)
    print("Graph edges:", graph.number_of_edges(), flush=True)
    print("Edges added:", edge_count, flush=True)
    print("Saved at:", OUTPUT_FILE, flush=True)


if __name__ == "__main__":
    build_road_graph()
