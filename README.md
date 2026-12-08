# 🚑 LIFEGRID
### Intelligent Ambulance Routing and Hospital Selection Using Machine Learning and Geospatial Analytics

LIFEGRID is a smart emergency response management system designed to improve ambulance transportation by identifying suitable hospitals based on emergency requirements, optimizing ambulance routes, and estimating hospital arrival times.

The system integrates Machine Learning, geospatial technologies, shortest-path algorithms, and hospital information management to support faster and more efficient emergency transportation.

## 🎯 Project Objectives

- Reduce delays in ambulance transportation.
- Identify suitable hospitals based on emergency type and available medical facilities.
- Optimize ambulance routes using shortest-path algorithms.
- Estimate ambulance arrival time (ETA).
- Provide real-time ambulance location tracking.
- Improve communication between ambulance services and hospitals.
- Explore emergency traffic signal prioritization through simulation.

## ✨ Key Features

- **Smart Hospital Selection:** Identifies hospitals based on emergency requirements and listed medical facilities.
- **Ambulance Tracking:** Displays ambulance location using GPS.
- **Route Optimization:** Uses Dijkstra's algorithm and OSRM for route calculation.
- **ETA Prediction:** Estimates ambulance arrival time using route information and explores Random Forest Regression.
- **Interactive Maps:** Uses OpenStreetMap and Leaflet for geographical visualization.
- **Hospital Notifications:** Provides emergency and ambulance arrival information to hospitals.
- **Traffic Simulation:** Uses SUMO to simulate traffic conditions and explore emergency vehicle signal prioritization.

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Programming Language | Python |
| Frontend | HTML, CSS, JavaScript |
| Backend | FastAPI |
| Database | PostgreSQL |
| Maps | OpenStreetMap |
| Map Visualization | Leaflet |
| Routing | OSRM |
| Algorithm | Dijkstra's Algorithm |
| Machine Learning | Scikit-learn |
| Traffic Simulation | SUMO |
| Development Environment | Visual Studio Code |

## 🏗️ Project Modules

1. **Frontend Development:** Ambulance dashboard, emergency registration, interactive maps, tracking and hospital dashboard.
2. **Backend Development:** API development, request processing, communication and module integration.
3. **Database and Hospital Management:** Hospital records, medical facilities, emergency records and hospital matching.
4. **Machine Learning and Route Optimization:** Dijkstra's algorithm, OSRM integration, ETA prediction and SUMO traffic simulation.

## ⚙️ Proposed Working

1. The ambulance driver enters the emergency type and current location.
2. The system identifies hospitals with the required medical facilities.
3. Suitable hospitals are compared based on route information.
4. The routing module calculates an efficient route and estimated arrival time.
5. The ambulance location and route are displayed on an interactive map.
6. The selected hospital receives an emergency notification.

## 🎓 Project Information

- **Project Name:** LIFEGRID
- **Project Type:** Phase I Mini Project Synopsis
- **Academic Year:** 2026–2027
- **Department:** Computer Science and Engineering (Artificial Intelligence and Machine Learning)
- **College:** ATME College of Engineering, Mysore
- **University:** Visvesvaraya Technological University (VTU)

## 👥 Team Members

- Mohammed Hussain Shariff
- Mohammed Ismail
- Noorain Sadiq Wahab
- Umme Hani

## 🚀 Project Vision

Our vision is to develop an intelligent emergency transportation support system that helps ambulance teams identify suitable hospitals, navigate efficient routes, and improve coordination between ambulance services and hospitals.

**Note:** LIFEGRID is a student prototype intended to support emergency transportation decisions. It does not replace professional medical judgment or official emergency dispatch systems. Some data and traffic features may be simulated during development and testing.
