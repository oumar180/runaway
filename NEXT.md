# Reprise de Runaway

## Où en est ce fork (24 décembre 2026)

Le dépôt d’origine a fusionné ses tranches 1 à 5. La branche `refonte` de ce fork part de là et termine l’application, jusqu’à l’étape avant la mise en ligne. Rien n’est déployé, rien n’a été envoyé au dépôt d’origine.

| Étape                                                 | État      |
| ----------------------------------------------------- | --------- |
| Modifier tout le voyage, « Ça implique »              | Fait      |
| Historique et retour en arrière                       | Fait      |
| Carte et recherche de lieux                           | Fait      |
| Générateur OpenRouter, avec contrôle et budget        | Fait      |
| Changement du lien et de la clé                       | Fait      |
| Nouveau design, polices servies par le projet         | Fait      |
| Tests dans un vrai navigateur et accessibilité, en CI | Fait      |
| Purge quotidienne, politique de contenu               | Fait      |
| Mise en ligne                                         | À décider |

## Avant la mise en ligne : les décisions

1. **Un domaine et un serveur.** Un petit VPS suffit (1 Go de mémoire, 2 Go pour construire les images).
2. **Le responsable des données et son contact**, à écrire dans `frontend/src/components/Privacy.jsx`, avec le nom de l’hébergeur.
3. **Où copier les sauvegardes** en dehors du serveur.
4. **L’IA ou pas.** Si oui : une clé OpenRouter avec un plafond de dépense posé aussi chez eux, et le choix du modèle.
5. **Le contact donné à OpenStreetMap** (`GEOCODER_USER_AGENT`), ou `GEOCODER=off`.

La marche à suivre est dans `docs/DEPLOIEMENT.md`.

## Avant la mise en ligne : les essais que personne n’a encore faits

- Un vrai appel à OpenRouter, avec son coût (`python -m app.spending`).
- Une vraie recherche OpenStreetMap.
- Cinq personnes qui préparent un voyage sans aide. Noter où elles hésitent.
- Un lecteur d’écran (NVDA ou VoiceOver), un iPhone, un Android, Safari et Firefox.

## Plus tard, si le besoin se confirme

- Partager une dépense entre une partie du groupe seulement.
- Des estimations sourcées et datées, poste par poste.
- Un quota partagé, si l’API tourne en plusieurs instances.
- Des comptes, seulement si la clé d’organisateur se perd trop souvent.

## Refusé pour l’instant

Agrégateur, vols, réservation, paiement, connexion bancaire, votes, application mobile.
