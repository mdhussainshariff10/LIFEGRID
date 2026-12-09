# LIFEGRID Frontend

LIFEGRID is a mini-project prototype for ambulance routing and hospital coordination. This folder contains the React frontend.

## Features

- Role selection for Ambulance and Hospital
- Emergency registration form
- Hospital facility registration and matching
- Browser GPS location capture
- Incoming hospital notifications
- Interactive map, route line and ETA: in progress

## Technology

- React
- Vite
- JavaScript and CSS
- Leaflet and React Leaflet
- OpenStreetMap map tiles
- OSRM routing service

## Run locally

From the repository root, open a terminal and run:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed in the terminal.

## Project structure

```text
frontend/
├── public/
├── src/
│   ├── components/
│   │   └── MapView.jsx
│   ├── pages/
│   │   ├── RoleSelection.jsx
│   │   ├── AmbulanceDashboard.jsx
│   │   └── HospitalDashboard.jsx
│   ├── App.jsx
│   ├── main.jsx
│   └── style.css
├── index.html
├── package.json
└── vite.config.js
```

## Prototype limitations

- The frontend is not connected to the group backend.
- Hospital records and notifications are stored in the current browser.
- Role selection is an interface flow; account authentication is not connected.
- Browser GPS requires the user's permission.
- Route duration is an estimate and does not include live traffic.
- Do not enter real patient information.