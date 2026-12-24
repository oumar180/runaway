# Décisions de la première tranche

## 1. Un contrat IA avant un fournisseur

`LLMClient.generate` renvoie du texte JSON. Le service valide la structure avec Pydantic, puis contrôle que les numéros de journée couvrent exactement la durée demandée. Une réponse invalide est rejetée avant toute insertion.

Le faux générateur ne propose aucun monument prétendument vérifié : il produit des espaces de programme à remplir. OpenRouter viendra avec un modèle fixé côté serveur, des limites de coût, un timeout et des tests de réponses simulées.

## 2. Les données absentes ne coûtent pas zéro

Le calculateur additionne seulement les postes connus, mais marque un scénario incomplet dès qu’une estimation manque. `within_budget` vaut alors `null`. Le frontend n’affiche pas le sous-total nul comme un voyage gratuit. Les valeurs de test ne sont pas utilisées comme tarifs touristiques.

## 3. Base migrée, pas créée implicitement au démarrage

L’application ne lance pas `create_all`. Alembic porte la création de table ; `/ready` vérifie sa présence. Les tests utilisent aussi cette migration. Le schéma JSON est un premier compromis : les versions et verrous seront introduits dans une tranche séparée.

## 4. Lecture protégée dès le début

Un UUID identifie le voyage, mais ne donne pas à lui seul accès aux préférences. La création renvoie un secret de lecture aléatoire ; seule son empreinte est conservée en base. Le fragment d’URL est lu par le frontend puis envoyé en en-tête Authorization. Aucun endpoint d’édition ni de liste publique n’existe encore.

Cette solution ne remplace pas un futur mécanisme de révocation. Le lien est une capacité de lecture, à traiter comme privé. Ne pas coller des secrets ou une conversation personnelle dans le nom de destination.

## 5. Vérifications locales et PostgreSQL

Le cloud de développement ne dispose pas initialement de Docker ni de serveur PostgreSQL. SQLite permet d’exécuter les tests et le parcours local. Le workflow CI ajoute PostgreSQL 17 ; il faut vérifier ce job après le push avant de déclarer l’intégration PostgreSQL validée.

## 6. Deuxième tranche : édition sans comptes

**Deux capacités distinctes.** La création renvoie une clé de lecture et une clé d’édition, générées indépendamment. Seules leurs empreintes SHA-256 sont en base. Le serveur détermine le rôle en comparant l’empreinte présentée à chacune, en temps constant. Une clé inconnue et un voyage inexistant donnent la même erreur 404. Un lien de lecture qui tente d’écrire reçoit 403.

**Pas d’écrasement silencieux.** Chaque voyage a un compteur `revision`. Une écriture envoie la révision qu’elle a lue. Le serveur fait `UPDATE … WHERE id = ? AND revision = ?` puis incrémente. Si aucune ligne ne correspond, un autre écrivain est passé avant : 409, et l’interface propose de recharger sans perdre la saisie en cours. Cette forme reste atomique en SQLite comme en PostgreSQL, sans verrou applicatif.

**Verrous contrôlés côté serveur.** « On garde » est un champ de l’activité stockée. Une modification de contenu sur une activité verrouillée est refusée par l’API, pas seulement masquée dans l’interface. Toute modification marque l’activité « à revoir » (coûts et trajets), jusqu’à ce que l’organisateur indique l’avoir revue.

**Un seul calcul de budget.** Les montants saisis sont stockés tels quels (`budget_inputs`), et `budget.py` recalcule à chaque lecture et à chaque sauvegarde. Les anciens voyages obtiennent ainsi le même format de réponse. Le total du groupe est arrondi depuis le sous-total non arrondi, pas multiplié depuis le total par personne déjà arrondi.

**Migration conservatrice.** `0002` n’ajoute que des colonnes. `edit_token_hash` vaut NULL pour les voyages existants : leur ancien lien reste un lien de lecture, jamais un droit d’édition. Un test part d’une base en 0001 avec un ancien voyage, migre, relit et vérifie le refus d’écriture.

**Exemple séparé.** `examples.py` contient le séjour fictif. `POST /trips/example` crée une nouvelle copie à chaque appel, avec ses propres clés : on peut tout modifier sans affecter ni un autre exemple ni un vrai voyage.

## 7. Portée de cette tranche

Pas de carte, de génération réelle, de cache, d’extraction de texte, de votes, de réservation ni de collaboration en temps réel. Les modifications sont réservées à l’organisateur. Aucun fichier de conversation privé n’est inclus dans le dépôt.

## 8. Un seul domaine en production

Caddy sert le site et l’API derrière la même adresse. Pas de CORS à régler, un seul certificat, et l’adresse réelle du visiteur arrive à l’API par une seule porte. `CORS_ORIGINS` reste disponible, vide par défaut, et `*` est refusé au démarrage.

## 9. Des versions entières plutôt que des différences

Chaque écriture enregistre l’état complet du voyage (`trip_versions`) dans la même transaction que la modification. Un voyage pèse quelques kilo-octets : les différences auraient coûté plus de code que d’octets. Revenir en arrière écrit une **nouvelle** version, donc ce retour s’annule aussi. Les 60 dernières sont gardées. Un voyage d’avant la migration `0004` reçoit une version de départ à sa première modification.

## 10. « Ça implique » est calculé, pas écrit

`POST /preview` applique le changement en mémoire et renvoie les conséquences. `PUT /preferences` refait le même calcul avant d’écrire : l’aperçu et le résultat ne peuvent pas diverger. Les règles sont dans `changes.py`, sans base ni réseau.

- Raccourcir retire les dernières journées. Si l’une contient une activité gardée, le changement est refusé et l’interface dit laquelle.
- Un montant « par nuit » ou « par jour » suit la durée. Un montant « pour le séjour » est marqué à revoir quand la durée change, sauf le transport. Décaler les dates met en doute le transport et le logement, changer le groupe met en doute ce qui est partagé, changer de ville met tout en doute.
- Tant qu’un montant est à revoir, le verdict reste « impossible de conclure ».

## 11. L’IA propose, le serveur contrôle

Le modèle reçoit la destination, la ville de départ, le nombre de journées, le mois, le nombre de voyageurs et l’ambiance. Jamais le plafond, le budget ni les notes : il ne pourrait qu’inventer des prix. La réponse suit un schéma imposé, puis `check_programme` refuse tout prix et tout horaire. Une seule correction est demandée, ensuite c’est un échec annoncé.

Le coût est **réservé avant l’appel** dans la base, puis ajusté : deux demandes simultanées ne peuvent pas dépasser le budget du jour. Après un échec, l’interface propose la trame simple. Elle ne la substitue jamais en silence.

## 12. Trois états pour un lieu

**Supposé** : personne n’a rien vérifié. **Localisé** : OpenStreetMap a répondu. **Confirmé** : quelqu’un du groupe a regardé. L’interface envoie le numéro du résultat choisi, pas des coordonnées : on ne peut pas faire passer un point quelconque pour un résultat de recherche. Renommer une activité lui retire sa position.

Les [règles d’usage de Nominatim](https://operations.osmfoundation.org/policies/nominatim/) limitent à une requête par seconde, demandent un nom d’application, l’attribution, et interdisent la recherche pendant la frappe. D’où un bouton « Chercher », une file commune à tout le site, et des réponses gardées en base. `GEOCODER=off` coupe tout.

## 13. Une carte sans fond de carte

Leaflet et des tuiles auraient envoyé l’adresse IP de chaque visiteur à un tiers et donné un air de certitude à des positions supposées. Le plan est un SVG calculé dans le navigateur : les lieux situés sont à l’échelle, avec le nord en haut et une barre de distance. Les lieux supposés sont placés entre eux, en pointillé. Chaque lieu situé garde un lien vers OpenStreetMap et Google Maps, ouvert seulement si l’on clique.

## 14. Rien ne part vers un autre site

Polices, illustrations et icônes sont servies par le projet. La politique de contenu bloque tout domaine extérieur. Les tests du navigateur tournent sous cette même politique, lue dans `deploy/Caddyfile`, et échouent si une page contacte quelqu’un d’autre.

## 15. Ce qui n’a pas été fait, volontairement

- **Une dépense partagée par une partie du groupe.** Le modèle à cinq postes reste lisible. Un tel partage demanderait des noms de voyageurs, donc des données personnelles.
- **Des comptes.** Deux clés suffisent à un groupe d’amis. Elles se renouvellent depuis cette version.
- **Le temps réel.** Une écriture en retard est refusée et la saisie est conservée. C’est assez pour une personne qui organise.
