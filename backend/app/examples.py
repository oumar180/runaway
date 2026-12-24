"""Fictional demonstration trip, kept apart from the normal generation path.

Every activity and amount is illustrative: nothing was checked, booked or priced. The trip is
flagged is_example, and the interface, the export and the printed sheet all say so.
Each request creates an independent copy with fresh secrets.
"""

from datetime import date

# Real towns, so that the map has something true to show. The activities themselves are invented.
TOWNS = {"Biarritz": (43.4832, -1.5586), "Bayonne": (43.4929, -1.4748)}


def _town(name, state="located"):
    lat, lon = TOWNS[name]
    return {"state": state, "lat": lat, "lon": lon, "label": f"{name}, centre-ville (position approximative)",
            "source": "Exemple", "fetched_at": str(date(2026, 12, 24))}


PREFERENCES = {
    "departure": "paris", "destination": "Côte basque", "start_date": "2027-05-14",
    "end_date": "2027-05-16", "travelers": 4, "budget_cents": 38000, "style": "plage",
}


def _stop(moment, category, name, city, description, **flags):
    return {"moment": moment, "category": category, "name": name, "city": city,
            "description": description, "locked": False, "needs_review": False, **flags}


ITINERARY = {
    "title": "Exemple fictif, trois jours sur la côte basque",
    "days": [
        {"number": 1, "title": "Arrivée et premier bain de mer", "stops": [
            _stop("matin", "trajet", "Train depuis Paris", "Paris → Biarritz",
                  "Trajet illustratif : aucun horaire ni tarif n’a été consulté."),
            _stop("apres_midi", "activite", "Balade sur le front de mer", "Biarritz",
                  "Poser les sacs, marcher le long de l’océan, repérer un coin pour le soir.",
                  place=_town("Biarritz", "confirmed"), travel={"mode": "a_pied", "minutes": None, "confirmed": False}),
            _stop("soir", "repas", "Dîner partagé au logement", "Biarritz",
                  "Courses en commun, chacun prépare un plat.", locked=True),
        ]},
        {"number": 2, "title": "Le sentier du littoral", "stops": [
            _stop("matin", "activite", "Randonnée sur un sentier côtier", "Côte basque",
                  "Distance, difficulté et accès non vérifiés."),
            _stop("midi", "repas", "Pique-nique face à la mer", "Côte basque",
                  "Préparé la veille pour limiter les dépenses."),
            _stop("apres_midi", "temps_libre", "Baignade ou sieste, au choix", "Côte basque",
                  "Temps libre : chacun choisit son rythme."),
            _stop("soir", "visite", "Coucher de soleil depuis un point de vue", "Biarritz",
                  "Idée modifiée pendant la préparation : le trajet du retour reste à prévoir.",
                  needs_review=True),
        ]},
        {"number": 3, "title": "Marché et retour", "stops": [
            _stop("matin", "visite", "Marché du matin", "Bayonne",
                  "Jours et horaires d’ouverture non vérifiés.",
                  place=_town("Bayonne"), travel={"mode": "transports", "minutes": None, "confirmed": False}),
            _stop("midi", "repas", "Déjeuner sur le pouce", "Bayonne",
                  "Avant de rejoindre la gare."),
            _stop("apres_midi", "trajet", "Retour vers Paris", "Bayonne → Paris",
                  "Trajet illustratif : aucun billet n’est réservé.", locked=True),
        ]},
    ],
}

# Amounts in cents, for the stay unless a unit says otherwise. Illustrative values, never presented as checked prices.
BUDGET_LINES = [
    {"key": "transport", "low": 9000, "central": 12000, "high": 16000, "shared": False},
    {"key": "hebergement", "low": 18000, "central": 24000, "high": 31000, "shared": True, "unit": "night"},
    {"key": "repas", "low": 1500, "central": 2000, "high": 2700, "shared": False, "unit": "day"},
    {"key": "activites", "low": 0, "central": 1500, "high": 3000, "shared": False},
    {"key": "annexes", "low": 0, "central": 1500, "high": None, "shared": False},
]
