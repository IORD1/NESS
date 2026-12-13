import os
import numpy as np
import pandas as pd
import plotly.express as px
from sklearn.preprocessing import normalize
from dotenv import load_dotenv
import requests
import json
from datetime import datetime, timedelta
from math import radians, sin, cos, sqrt, atan2
load_dotenv()


def calculate_scores(index, matrix, weights):
    # Create a pandas DataFrame
    print(matrix)
    decision_matrix = pd.DataFrame(data=matrix, index=index,
                                   columns=["Hospital", "Café/Pub", "Health Care Service", "Market", "Public Amenity",
                                            "College/University", "Open Parking Area", "School",
                                            "Park & Recreation Area", "Movie Theater", "Place of Worship", "Car Wash",
                                            "Bank", "Parking Garage", "Police Station", "Library", "Shopping Center",
                                            "Pharmacy", "Swimming Pool", "Golf Course", "Fire Station", "Taxi Stand",
                                            "Grocery Store", "Fast Food", "Dry Cleaner", "Convenience Store",
                                            "Banquet Rooms", "Air Quality", "Real Estate Rates", "Traffic Jam Factor"]
                                   )
    df = pd.DataFrame(dict(
        w_vector=weights,
        criteria=["Hospital", "Café/Pub", "Health Care Service", "Market", "Public Amenity", "College/University",
                  "Open Parking Area", "School", "Park & Recreation Area", "Movie Theater", "Place of Worship",
                  "Car Wash", "Bank", "Parking Garage", "Police Station", "Library", "Shopping Center", "Pharmacy",
                  "Swimming Pool", "Golf Course", "Fire Station", "Taxi Stand", "Grocery Store", "Fast Food",
                  "Dry Cleaner", "Convenience Store", "Banquet Rooms", "Air Quality", "Real Estate Rates",
                  "Traffic Jam Factor"]))
    print("df : ")
    print(df)
    # for weight figure
    fig = px.line_polar(df, r='w_vector', theta='criteria', line_close=True,
                        title="Importance of Each Criterion")
    fig.update_traces(fill='toself')
    # fig.show()

    # Normalization
    decision_matrix_norm = decision_matrix
    # decision_matrix_norm = normalize(decision_matrix, axis=0)
    print("dm : ")
    print(decision_matrix)
    print("--------------")
    print(decision_matrix_norm)
    print("-------------------")
    print(decision_matrix_norm.transpose())
    # Calculate the result using dot product
    result = np.dot(weights, decision_matrix_norm.transpose())
    result_index = pd.DataFrame(data=result, index=index, columns=["value"])

    print("resulted index")
    print(result_index)
    # Sort the result
    result_sorted = result_index.sort_values(by=['value'], ascending=False)

    # Plot the result using a bar chart
    fig = px.bar(result_sorted, x=result_sorted.index, y='value',
                 labels={'value': 'Value', 'index': 'Location'},
                 title="Neighbourhood Evaluation",
                 color=result_sorted['value'])
    # fig.show()

    return result_sorted


def retunAirQuality(lat,long):
    payload = {
            "location": {
                "latitude": lat,
                "longitude": long
            }
        }
    googleMapsApiKey = os.environ.get("GOOGLE_MAP_KEY")
    url = f'https://airquality.googleapis.com/v1/currentConditions:lookup?key={googleMapsApiKey}'
    headers = {'Content-Type': 'application/json'}
    response = requests.post(url, json=payload, headers=headers)
    # print(response.json()['indexes'][0]['aqi'])
    with open('Databank/aqi.json', 'r') as file:
        existing_data = json.load(file)

    airQualityData = response.json()
    airQualityData["lat"] = lat
    airQualityData["lng"] = long
    existing_data["data"].append(airQualityData)



    with open('Databank/aqi.json', 'w') as file:
        json.dump(existing_data, file)
    print("saved AIr Quality data")
    # return (response.json()['indexes'][0]['aqi'])
    return 33


# Typical weekday peak departures, in the local time of the place being scored.
TRAFFIC_PEAK_TIMES = ("09:30:00", "18:30:00")


def _next_midweek_day():
    """Date of the coming Wednesday: an ordinary working day for typical traffic."""
    today = datetime.now().date()
    return today + timedelta(days=(2 - today.weekday()) % 7 or 7)


def _tomtom_route_times(start, end, depart_at, key):
    """One TomTom route: (length in metres, empty-road seconds, typical seconds)."""
    url = f'https://api.tomtom.com/routing/1/calculateRoute/{start[0]},{start[1]}:{end[0]},{end[1]}/json'
    # A departure time without an offset is read as local time at the start point.
    params = {'key': key, 'computeTravelTimeFor': 'all', 'traffic': 'true',
              'departAt': depart_at, 'travelMode': 'car'}
    response = requests.get(url, params=params, timeout=20)
    if response.status_code != 200:
        # Not raise_for_status(): its message carries the URL, and the URL carries the key.
        raise RuntimeError(f'TomTom routing returned HTTP {response.status_code}: {response.text[:200]}')
    summary = response.json()['routes'][0]['summary']
    return (summary['lengthInMeters'], summary['noTrafficTravelTimeInSeconds'],
            summary['historicTrafficTravelTimeInSeconds'])


def returnTraffic(lat, long, radius):
    """Typical peak-hour traffic for an area, as minutes lost per km of driving.

    Drives two straight lines across the circle (west to east and south to north)
    in the morning peak and back again in the evening peak, using TomTom's historic
    traffic for the coming Wednesday. The delay is the typical travel time minus the
    empty-road time, so two areas compare on an absolute number instead of each
    against its own baseline. Every area is measured with the same four routes.

    Returns (minutes lost per km, number of routes measured).
    """
    tom_tom_key = os.environ.get('TOM_TOM_KEY')
    d_lat = radius / 111320
    d_lng = radius / (111320 * cos(radians(lat)))
    west, east = (lat, long - d_lng), (lat, long + d_lng)
    south, north = (lat - d_lat, long), (lat + d_lat, long)
    day = _next_midweek_day().isoformat()
    morning, evening = (f'{day}T{peak}' for peak in TRAFFIC_PEAK_TIMES)

    routes = []
    for start, end, depart_at in ((west, east, morning), (south, north, morning),
                                  (east, west, evening), (north, south, evening)):
        length, empty_road, typical = _tomtom_route_times(start, end, depart_at, tom_tom_key)
        routes.append({'from': start, 'to': end, 'departAt': depart_at, 'lengthInMeters': length,
                       'emptyRoadSeconds': empty_road, 'typicalSeconds': typical})

    total_km = sum(route['lengthInMeters'] for route in routes) / 1000
    if total_km == 0:
        raise RuntimeError(f'TomTom found no drivable distance around {lat},{long} within {radius} m')
    lost_seconds = sum(max(0, route['typicalSeconds'] - route['emptyRoadSeconds']) for route in routes)
    minutes_lost_per_km = round(lost_seconds / 60 / total_km, 4)
    print("traffic, minutes lost per km: ", minutes_lost_per_km)

    with open('Databank/traffic.json', 'r') as file:
        existing_data = json.load(file)
    existing_data["data"].append({
        'source': 'tomtom', 'lat': lat, 'lng': long, 'radius': radius,
        'minutesLostPerKm': minutes_lost_per_km, 'routes': routes,
        'datetime': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
    })
    with open('Databank/traffic.json', 'w') as file:
        json.dump(existing_data, file)
    print("saved Traffic data")

    return minutes_lost_per_km, len(routes)


def haversine(lat1, lon1, lat2, lon2):
    # Convert decimal degrees to radians
    lat1, lon1, lat2, lon2 = map(radians, [lat1, lon1, lat2, lon2])

    # Haversine formula
    dlon = lon2 - lon1
    dlat = lat2 - lat1
    a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
    c = 2 * atan2(sqrt(a), sqrt(1 - a))
    distance = 6371 * c
    return distance


def return_nearest_rate(lat, lon):
    df = pd.read_csv("../Datasets/updated_file.csv")
    min_distance = float('inf')
    nearest_place = None
    rate = None
    imageUrl =None
    areaClass = None
    seeMoreUrl = None
    locationArea = None
    for index, row in df.iterrows():
        place_lat = row['Latitude']
        place_lon = row['Longitude']
        distance = haversine(lat, lon, place_lat, place_lon)
        if distance < min_distance:
            min_distance = distance
            nearest_place = row['name']
            rate = row['rates']
            imageUrl = row['imageurl']
            # areaClass = row['class']
            if pd.isna(row['class']) :
                areaClass = "NotAvbl"
            else:
                areaClass = row["class"]
            seeMoreUrl = row['redirect']
            locationArea = row['area']
    rateinnum = int(''.join(filter(lambda i: i.isdigit(), rate)))
    print(areaClass)
    return nearest_place, rateinnum, imageUrl, areaClass, seeMoreUrl, locationArea