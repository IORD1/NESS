import json

from flask import Flask, request, jsonify, send_file
from pymongo.mongo_client import MongoClient
import hashlib
from flask_jwt_extended import create_access_token, JWTManager, jwt_required, get_jwt_identity
import datetime
import os
import re
from flask_cors import CORS
from google.auth import exceptions as google_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from utils import calculate_scores, returnTraffic, return_nearest_rate, retunAirQuality
from history import init_history, save_run
from lookups import lookups
import shutil

app = Flask(__name__)
# Enable CORS for all routes. max_age lets a browser remember for an hour that
# it may call an address, instead of asking again before every request.
CORS(app, max_age=3600)
uri = os.environ.get('DATABASE_URL')
# uri = "mongodb://localhost:27017"
# Create a new client and connect to the server
client = MongoClient(uri)
print("hello")
# Send a ping to confirm a successful connection
try:
    client.admin.command('ping')
    print("Pinged your deployment. You successfully connected to MongoDB!")
except Exception as e:
    print(e)

db = client['ness']
users = db["users"]
# past comparisons, one document per run (routes under /api/v1/runs)
init_history(app, db["runs"])
# TomTom, OpenCage and Gemini, asked from here so their keys stay on the server
app.register_blueprint(lookups)

global weights
weights = [0.061728395061728364, 0.030864197530864182, 0.049382716049382686, 0.04320987654320985, 0.030864197530864182, 0.049382716049382686, 0.018518518518518507, 0.05555555555555552, 0.037037037037037014, 0.024691358024691343, 0.024691358024691343, 0.012345679012345671, 0.037037037037037014, 0.018518518518518507, 0.037037037037037014, 0.030864197530864182, 0.04320987654320985, 0.04320987654320985, 0.037037037037037014, 0.030864197530864182, 0.030864197530864182, 0.012345679012345671, 0.04320987654320985, 0.024691358024691343, 0.018518518518518507, 0.030864197530864182, 0.006172839506172836, -0.024691358024691343, 0.049382716049382686, -0.04320987654320985]
global radiusGlobal
radiusGlobal = 1000
namesOfAmmenities = ["Hospital", "Café/Pub", "Health Care Service", "Market", "Public Amenity", "College/University", "Open Parking Area", "School", "Park & Recreation Area", "Movie Theater", "Place of Worship", "Car Wash", "Bank", "Parking Garage", "Police Station", "Library", "Shopping Center", "Pharmacy", "Swimming Pool", "Golf Course", "Fire Station", "Taxi Stand", "Grocery Store", "Fast Food", "Dry Cleaner", "Convenience Store", "Banquet Rooms","Air Quality","Real Estate Rates","Traffic Jam Factor"]
global amenity_weights
amenity_weights = {
    "Hospital": 0.1,
    "Café/Pub": 0.05,
    "Health Care Service": 0.08,
    "Market": 0.07,
    "Public Amenity": 0.05,
    "College/University": 0.08,
    "Open Parking Area": 0.03,
    "School": 0.09,
    "Park & Recreation Area": 0.06,
    "Movie Theater": 0.04,
    "Place of Worship": 0.04,
    "Car Wash": 0.02,
    "Bank": 0.06,
    "Parking Garage": 0.03,
    "Police Station": 0.06,
    "Library": 0.05,
    "Shopping Center": 0.07,
    "Pharmacy": 0.07,
    "Swimming Pool": 0.06,
    "Golf Course": 0.05,
    "Fire Station": 0.05,
    "Taxi Stand": 0.02,
    "Grocery Store": 0.07,
    "Fast Food": 0.04,
    "Dry Cleaner": 0.03,
    "Convenience Store": 0.05,
    "Banquet Rooms": 0.01,
    "Air Quality": -0.04,
    "Real Estate Rates" : 0.08,
    "Traffic Jam Factor" : -0.07
}

global ammneitiescopy
ammneitiescopy = {
    "Hospital": 0.1,
    "Café/Pub": 0.05,
    "Health Care Service": 0.08,
    "Market": 0.07,
    "Public Amenity": 0.05,
    "College/University": 0.08,
    "Open Parking Area": 0.03,
    "School": 0.09,
    "Park & Recreation Area": 0.06,
    "Movie Theater": 0.04,
    "Place of Worship": 0.04,
    "Car Wash": 0.02,
    "Bank": 0.06,
    "Parking Garage": 0.03,
    "Police Station": 0.06,
    "Library": 0.05,
    "Shopping Center": 0.07,
    "Pharmacy": 0.07,
    "Swimming Pool": 0.06,
    "Golf Course": 0.05,
    "Fire Station": 0.05,
    "Taxi Stand": 0.02,
    "Grocery Store": 0.07,
    "Fast Food": 0.04,
    "Dry Cleaner": 0.03,
    "Convenience Store": 0.05,
    "Banquet Rooms": 0.01,
    "Air Quality": -0.04,
    "Real Estate Rates" : 0.08,
    "Traffic Jam Factor" : -0.07
}




@app.route("/api/v1/register", methods=["POST"])
def register():
    try:
        new_user = request.get_json()
        # only a verified Google sign-in may link an account to a Google account
        # or give it that account's picture
        new_user.pop("googleId", None)
        new_user.pop("picture", None)
        new_user["password"] = hashlib.sha256(new_user["password"].encode("utf-8")).hexdigest()
        doc = users.find_one({"username": new_user["username"]})
        if not doc:
            users.insert_one(new_user)
            return jsonify({'msg': 'User created successfully', 'status': 201}), 201
        else:
            return jsonify({'msg': 'Username already exists', 'status': 409}), 409
    except Exception as e:
        return {
            "msg": "Something went wrong",
            "error": str(e),
            "data": None,
        }, 500


jwt = JWTManager(app)
app.config['JWT_SECRET_KEY'] =  os.environ.get('JWT_SECRET_KEY')
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = datetime.timedelta(days=1)


def access_token_for(user):
    """The login handed to the app. It carries the person's Google profile
    picture, when they have one, so the app can show it straight away."""
    extra = {'picture': user['picture']} if user.get('picture') else None
    return create_access_token(identity=user['username'], additional_claims=extra)


@app.route("/api/v1/login", methods=["POST"])
def login():
    try:
        login_details = request.get_json()
        print(login_details['username'])
        user_from_db = users.find_one({'username': login_details['username']})
        print(user_from_db)
        if user_from_db:
            encrypted_password = hashlib.sha256(login_details['password'].encode('utf-8')).hexdigest()
            print(encrypted_password)
            # an account made by Google sign-in has no password: it never matches
            if encrypted_password == user_from_db.get('password'):
                access_token = access_token_for(user_from_db)
                return jsonify(access_token=access_token), 200
        return jsonify({'msg': 'username or password is incorrect'}), 401
    except Exception as e:
        return {
            "msg": "Something went wrong",
            "error": str(e),
            "data": None
        }, 500


# This app's OAuth client id (Google Cloud Console > Clients). It is not a
# secret, the frontend ships the same value as VITE_GOOGLE_CLIENT_ID, but
# Google sign-in stays off until it is set.
GOOGLE_CLIENT_ID = os.environ.get('GOOGLE_CLIENT_ID')


def account_for_google(claims):
    """The NESS account a Google sign-in belongs to, made on the first visit.
    Returns None when the email is held by an account that is already linked
    to a different Google account."""
    google_id = claims['sub']
    email = claims['email']

    # What the account keeps from Google. The profile picture is refreshed at
    # every sign-in, because people change it.
    from_google = {'googleId': google_id}
    picture = claims.get('picture')
    if isinstance(picture, str) and picture.startswith('https://'):
        from_google['picture'] = picture

    # Google's id for an account never changes, even when its email does
    user = users.find_one({'googleId': google_id})
    if not user:
        # Registered here with the same email and a password: same person, same account
        user = users.find_one({'username': email}) or users.find_one(
            {'username': {'$regex': '^' + re.escape(email) + '$', '$options': 'i'}})
        if user and user.get('googleId'):
            return None

    if user:
        if any(user.get(key) != value for key, value in from_google.items()):
            users.update_one({'_id': user['_id']}, {'$set': from_google})
            user.update(from_google)
        return user

    user = {
        'username': email,
        'firstName': claims.get('given_name', ''),
        'lastName': claims.get('family_name', ''),
        **from_google,
    }
    users.insert_one(user)
    return user


@app.route("/api/v1/login/google", methods=["POST"])
def login_with_google():
    """Sign in with Google. The app sends the ID token that Google's button
    handed it; when the token checks out, the answer is the same access token
    a password login gets."""
    if not GOOGLE_CLIENT_ID:
        return jsonify({'msg': 'Google sign-in is not set up on this server'}), 503

    body = request.get_json(silent=True)
    credential = body.get('credential') if isinstance(body, dict) else None
    if not isinstance(credential, str) or not credential:
        return jsonify({'msg': 'A Google credential is required'}), 400

    try:
        # Checks Google's signature, the expiry, the issuer, and that the token
        # was made for this app rather than for some other site.
        claims = google_id_token.verify_oauth2_token(
            credential, google_requests.Request(), GOOGLE_CLIENT_ID, clock_skew_in_seconds=10)
    except google_exceptions.TransportError as e:
        # Google's signing keys could not be fetched
        return jsonify({'msg': 'Could not reach Google', 'error': str(e)}), 503
    except (ValueError, google_exceptions.GoogleAuthError):
        return jsonify({'msg': 'Google sign-in could not be verified'}), 401

    if not claims.get('email') or not claims.get('email_verified'):
        return jsonify({'msg': 'This Google account has no verified email address'}), 403

    try:
        user = account_for_google(claims)
    except Exception as e:
        return jsonify({'msg': 'Something went wrong', 'error': str(e)}), 500
    if user is None:
        return jsonify({'msg': 'This email belongs to an account linked to another Google account'}), 409

    return jsonify(access_token=access_token_for(user)), 200


@app.route("/api/v1/users", methods=['GET'])
@jwt_required()
def profile():
    current_user = get_jwt_identity()
    user_from_db = users.find_one({"username": current_user})
    if user_from_db:
        # MongoDB ids carry the moment they were made: the day the account was created
        joined = user_from_db['_id'].generation_time.isoformat()
        # never sent to the app: the database id, the password hash (an account
        # made by Google sign-in has none) and the Google link
        for private in ('_id', 'password', 'googleId'):
            user_from_db.pop(private, None)
        user_from_db['joined'] = joined
        return jsonify({'profile': user_from_db}), 200
    else:
        return jsonify({'msg': 'Profile not found'}), 404


# Define a sample endpoint
@app.route('/')
def hello():
    return 'try api/data'


# Define an endpoint that returns JSON data
@app.route('/api/v1/data')
@jwt_required()
def get_data():
    # current_user = get_jwt_identity()
    # if current_user:
    #     data = {'message': 'This is JSON data from your backend server!'}
    #     return jsonify(data)
    # else:
    #     return jsonify({"msg": "Auth error!!"})
    data = {'message': 'This is JSON data from your backend server!'}
    return jsonify(data)

@app.route('/get_data')
@jwt_required()
def downloaddata():
    return send_file("Databank/data.json", as_attachment=True)

@app.route('/wipe_data')
@jwt_required()
def wipeAllData():
    open("Databank/data.json", 'w').close()
    shutil.copyfile("Databank/copy.json", "Databank/data.json")
    return "ALL DATA WIPED <> from main data file <>"


@app.route('/refreshBackend')
# @jwt_required()
def refreshApp():
    global radiusGlobal
    radiusGlobal = 1000

    global amenity_weights
    global ammneitiescopy
    amenity_weights = ammneitiescopy

    return jsonify({'message': 'App backend refreshed'}), 200


@app.route('/api/v1/receive_data', methods=['POST'])
@jwt_required()
def receive_data():
    data = request.get_json()
    global radiusGlobal

    # Access the 'locations' key
    locations = data.get('locations', [])
    if len(locations) == 0:
        return jsonify({
            'message': 'No locations chosen!'
        }), 400

    index = []
    matrix = []
    air_quality = []
    real_estate_rate = []
    real_estate_name_area = []
    avg_jame_factor = []
    area_number_roads = []
    locationImageUrl = []
    locationClass = []
    locationseeMoreUrl = []
    locationAreaInPune = []
    # creating dataframes
    for location in locations:
        temp = []
        location_name = location.get('name')
        # print(location.get("lat"))
        # print(location.get("lng"))
        location_air_quality = retunAirQuality(location.get("lat"), location.get("lng"))
        # location_air_quality =  30

        air_quality.append(location_air_quality)

        nearest_place_name, lcoaltion_estate_rates, imageUrl, areaClass, seeMoreUrl, locationArea = return_nearest_rate(location.get("lat"), location.get("lng"))
        real_estate_rate.append(lcoaltion_estate_rates)
        real_estate_name_area.append(nearest_place_name)
        locationImageUrl.append(imageUrl)
        locationClass.append(areaClass)
        print(areaClass)
        locationseeMoreUrl.append(seeMoreUrl)
        locationAreaInPune.append(locationArea)

        location_jam_factor, total_number_roads = returnTraffic(location.get("lat"), location.get("lng"), radiusGlobal)
        # print(location_jam_factor)
        avg_jame_factor.append(location_jam_factor)
        area_number_roads.append(total_number_roads)

        amenity_counts = [location.get(key, 0) for key in
                          ['7321', '9376', '9663', '7332', '9932', '7377', '7369', '7372', '9362', '7342', '7339',
                           '9155', '7328', '7313', '7322', '9913', '7373', '7326', '7338', '9911', '7392', '9942003',
                           '9361023', '7315015', '9361010', '9361009', '7315146']]
        amenity_counts.append(location_air_quality)
        amenity_counts.append(lcoaltion_estate_rates / radiusGlobal)
        amenity_counts.append(location_jam_factor)

        print(f"Location: {location_name}, Amenities: {amenity_counts}")
        index.append(location_name)
        matrix.append(amenity_counts)

    print("Index:", index)
    print("Matrix:", matrix)
    print("----------------------")
    # passing dataframes to score function
    # each user is scored with their own saved preferences
    user_weights = weights_of_user(get_jwt_identity())
    result = calculate_scores(index, matrix, user_weights)
    print(result)
    # Convert DataFrame to list of dictionaries
    result_dict_list = result.reset_index().to_dict(orient='records')
    print(result_dict_list)
    # print(result)
    response = {
        'message': 'Data received successfully!',
        "results": result_dict_list,
        "ammenitiesList": matrix,
        "givenOrder": index,
        "namesOfAmmenites": namesOfAmmenities,
        "weights": user_weights,
        "airQuality": air_quality,
        "realEstateRates": real_estate_rate,
        "realEstateNames": real_estate_name_area,
        "avgJamFactor": avg_jame_factor,
        "totalAreaRoads": area_number_roads,
        "locationImageUrl": locationImageUrl,
        "locationClass": locationClass,
        "locationSeeMoreUrl": locationseeMoreUrl,
        "locationAreaInPune": locationAreaInPune
    }
    # Keep the run in this user's history (shown on the profile page). The id
    # is None if it could not be saved; the comparison is answered either way.
    response["runId"] = save_run(get_jwt_identity(), response, locations, radiusGlobal)
    return jsonify(response)

def clean_preferences(listWeight):
    """Preference ids as the app sends them: whole numbers 1 to 7, most
    important first, each at most once. Anything else is dropped."""
    cleaned = []
    for preference in listWeight if isinstance(listWeight, list) else []:
        if type(preference) is int and 1 <= preference <= 7 and preference not in cleaned:
            cleaned.append(preference)
    return cleaned


def weights_for(listWeight):
    """The 30 weights a comparison is scored with, for a list of preference
    ids (most important first). No preferences gives the default weights."""
    # Start from the untouched base weights every time, so a new choice
    # replaces the previous one instead of adding to it.
    amenity_weights = dict(ammneitiescopy)
    dynamicWeights = [0.4,0.3,0.2,0.05,0.025,0.015,0.01]
    indexOfWeight = 0

    for preference in listWeight:
        if(preference == 1):
            amenity_weights["Hospital"] += dynamicWeights[indexOfWeight]
            amenity_weights["Health Care Service"] += dynamicWeights[indexOfWeight]
            amenity_weights["Police Station"] += dynamicWeights[indexOfWeight]
            amenity_weights["Fire Station"] += dynamicWeights[indexOfWeight]
            amenity_weights["Pharmacy"] += dynamicWeights[indexOfWeight]
        elif(preference == 2):
            amenity_weights["College/University"] += dynamicWeights[indexOfWeight]
            amenity_weights["School"] += dynamicWeights[indexOfWeight]
            amenity_weights["Library"] += dynamicWeights[indexOfWeight]
        elif(preference == 3):
            amenity_weights["Open Parking Area"] += dynamicWeights[indexOfWeight]
            amenity_weights["Car Wash"] += dynamicWeights[indexOfWeight]
            amenity_weights["Parking Garage"] += dynamicWeights[indexOfWeight]
            amenity_weights["Taxi Stand"] += dynamicWeights[indexOfWeight]
            amenity_weights["Traffic Jam Factor"] -= dynamicWeights[indexOfWeight]
        elif(preference == 4):
            amenity_weights["Movie Theater"] += dynamicWeights[indexOfWeight]
            amenity_weights["Park & Recreation Area"] += dynamicWeights[indexOfWeight]
            amenity_weights["Banquet Rooms"] += dynamicWeights[indexOfWeight]
            amenity_weights["Café/Pub"] += dynamicWeights[indexOfWeight]
            amenity_weights["Golf Course"] -= 0.2
            amenity_weights["Swimming Pool"] -= 0.2
        elif(preference == 5):
            amenity_weights["Air Quality"] -= dynamicWeights[indexOfWeight]
        elif(preference == 6):
            amenity_weights["Shopping Center"] += dynamicWeights[indexOfWeight]
            amenity_weights["Market"] += dynamicWeights[indexOfWeight]
            amenity_weights["Public Amenity"] += dynamicWeights[indexOfWeight]
            amenity_weights["Grocery Store"] += dynamicWeights[indexOfWeight]
            amenity_weights["Fast Food"] += dynamicWeights[indexOfWeight]
            amenity_weights["Dry Cleaner"] += dynamicWeights[indexOfWeight]
            amenity_weights["Convenience Store"] += dynamicWeights[indexOfWeight]
            amenity_weights["Bank"] += dynamicWeights[indexOfWeight]
            amenity_weights["Place of Worship"] += dynamicWeights[indexOfWeight]
        elif(preference == 7):
            amenity_weights["Real Estate Rates"] += dynamicWeights[indexOfWeight]
        indexOfWeight += 1


    # Normalize weights so that their sum equals 1
    # total_weight = sum(amenity_weights.values())
    total_weight = sum(abs(weight) for weight in amenity_weights.values())

    normalized_weights = {amenity: weight / total_weight for amenity, weight in amenity_weights.items()}
    weight_array = list(normalized_weights.values())
    return weight_array


# the weights last worked out for each user, in case the database cannot be read
last_weights = {}


def weights_of_user(username):
    """The weights for one user's comparisons: from the preferences saved on
    their account, or the default weights if they have not chosen any."""
    try:
        user = users.find_one({"username": username}, {"preferences": 1}) or {}
        last_weights[username] = weights_for(clean_preferences(user.get("preferences")))
    except Exception as e:
        print("Could not read the saved preferences:", e)
    return last_weights.get(username) or weights_for([])


@app.route('/receive_preferences', methods=['POST'])
@jwt_required()
def computePreferences():
    data = request.get_json(silent=True) or {}
    listWeight = clean_preferences(data.get('list', []))
    username = get_jwt_identity()

    # The choice is kept on the account: each comparison is scored with the
    # preferences of whoever runs it, and the profile page shows them.
    try:
        users.update_one({"username": username}, {"$set": {"preferences": listWeight}})
    except Exception as e:
        return jsonify({'msg': 'Could not save the preferences', 'error': str(e)}), 500

    last_weights[username] = weights_for(listWeight)
    print("-"*30)
    print("Preferences saved for", username, ":", listWeight)
    print(last_weights[username])
    print("-"*30)

    return jsonify({'message': 'Weights received successfully!', 'preferences': listWeight}) , 200


@app.route('/get_json_data_dummy', methods=['POST'])
def get_json_data():
    try:
        # Read the JSON data from the file
        # with open('responses/defaultresponse.json', 'r') as file:
        #     json_data = file.read()
        # return jsonify(json_data), 200
        f = open('responses/defaultresponse.json')
        data = json.load(f)
        return data,200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/append_data', methods=['POST'])
@jwt_required()
def append_data():
    try:
        data = request.get_json()
        listAmmenities = data.get('results', [])
        with open('Databank/data.json', 'r') as file:
            existing_data = json.load(file)

        for items in listAmmenities:
            existing_data["data"].append(items)



        with open('Databank/data.json', 'w') as file:
            json.dump(existing_data, file)
        print("saved data")
        return jsonify({'message': 'Data appended successfully'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/receive_radius', methods=['POST'])
@jwt_required()
def computeWeights():
    global radiusGlobal
    data = request.get_json()
    radius = data.get('radius')
    radiusGlobal = radius
    print("-"*30)
    print("Radius saved as (in meters): ")
    print(radiusGlobal)
    print("-"*30)


    return jsonify({'message': "Saved Radius" , "newRadius" : radiusGlobal}), 200

if __name__ == '__main__':
    app.run(debug=True)