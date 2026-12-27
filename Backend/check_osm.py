
import xml.etree.ElementTree as ET

file_path = "data/mysuru.osm"

nodes = 0
ways = 0
road_ways = 0

print("Reading Mysuru road network...")

for event, element in ET.iterparse(file_path, events=("end",)):

    if element.tag == "node":
        nodes += 1
        element.clear()

    elif element.tag == "way":
        ways += 1

        for tag in element.findall("tag"):
            if tag.get("k") == "highway":
                road_ways += 1
                break

        element.clear()

print("\nOSM DATA SUMMARY")
print("----------------")
print("Total nodes:", nodes)
print("Total ways:", ways)
print("Road ways:", road_ways)
