"""Finds the city and state of an Indian PIN code with two free services."""

import logging

import requests
from django.core.cache import cache

logger = logging.getLogger(__name__)
DAYS_30 = 30 * 24 * 60 * 60

# Some services use older spellings. These are the names in our own list of states.
STATES = {
    "Andaman and Nicobar": "Andaman and Nicobar Islands",
    "Chattisgarh": "Chhattisgarh",
    "Dadra and Nagar Haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "Daman and Diu": "Dadra and Nagar Haveli and Daman and Diu",
    "Orissa": "Odisha",
    "Pondicherry": "Puducherry",
    "Uttaranchal": "Uttarakhand",
}


def ask(url, **params):
    # Both services want to know which program is asking.
    headers = {"User-Agent": "cartwell-shop/1.0"}
    answer = requests.get(url, params=params, headers=headers, timeout=5)
    answer.raise_for_status()
    return answer.json()


def from_india_post(pincode):
    offices = ask(f"https://api.postalpincode.in/pincode/{pincode}")[0].get("PostOffice")
    return (offices[0]["District"], offices[0]["State"]) if offices else None


def from_openstreetmap(pincode):
    places = ask(
        "https://nominatim.openstreetmap.org/search",
        postalcode=pincode,
        countrycodes="in",
        format="jsonv2",
        addressdetails=1,
        limit=1,
        **{"accept-language": "en"},
    )
    address = places[0]["address"]  # no place is an error: the map may simply not have it
    city = address.get("city") or address.get("town") or address["state_district"]
    return city.removesuffix(" Municipal Corporation"), address["state"]


def find_place(pincode):
    """{"city", "state"}, or None when there is no such PIN code. LookupError when nobody can say.

    The server asks, not the browser: the answer is cached for everyone, and the customer's
    browser never talks to another company. Only the six digits are sent.
    """
    key = f"pincode:{pincode}"
    place = cache.get(key)
    if place is None:
        for source in (from_india_post, from_openstreetmap):
            try:
                found = source(pincode)
                break
            except (requests.RequestException, ValueError, LookupError, TypeError) as error:
                logger.warning("PIN code %s: %s gave no answer (%s)", pincode, source.__name__, error)
        else:
            raise LookupError(pincode)
        place = {}
        if found:
            city, state = (text.replace("&", "and").strip() for text in found)
            place = {"city": city, "state": STATES.get(state, state)}
        cache.set(key, place, DAYS_30)
    return place or None
