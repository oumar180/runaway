# Direction artistique de Runaway

**L’idée : le bord de la route des vacances.** Un paysage qui s’ouvre, des bornes kilométriques qui rythment les journées, et du blanc partout où l’on décide.

La première version imitait un carnet : papier crème, écriture manuscrite, cartes inclinées, tampons. Le charme prenait le pas sur la lecture. Celle-ci garde les paysages, les couleurs et l’oiseau, et retire le décor qui ne disait rien.

## Trois principes

1. **La couleur vient du voyage.** Les paysages et les bornes sont colorés. Les écrans de travail sont blancs.
2. **Un seul repère mémorable : la borne.** Une par jour, avec son chapeau de couleur, reprise sur la carte. Rien d’autre ne cherche à se faire remarquer.
3. **Le doute se voit.** Un trait plein pour ce qui est sûr, un pointillé pour ce qui ne l’est pas : sur la carte, dans la jauge, dans les trajets.

## Couleurs

Toutes dans `frontend/src/styles/tokens.css`. Aucune autre feuille de style n’écrit une couleur.

| Rôle     | Jetons                                               | Usage                                              |
| -------- | ---------------------------------------------------- | -------------------------------------------------- |
| Surface  | `--white`, `--fog`                                   | Écrans, encarts discrets                           |
| Encre    | `--ink` `#18392F`                                    | Texte, pied de page, décision gardée               |
| Action   | `--cobalt` `#3155E7`                                 | Le bouton principal, le focus, l’onglet ouvert     |
| Paysages | `--rose`, `--sky`, `--sage`, `--sun-soft`, `--coral` | Ciels, collines, soleils. Jamais du texte          |
| Chapeaux | `--tone-1` à `--tone-5`                              | Une couleur par jour, sur la borne et sur la carte |

Le corail n’est plus jamais une couleur de texte : la question laissée ouverte en novembre est tranchée.

### Statuts

Toujours une icône **et** des mots. Leurs couleurs n’existent pas dans le décor.

| Statut                            | Texte / fond          | Contraste |
| --------------------------------- | --------------------- | --------- |
| Dans le plafond                   | `#17543A` / `#E1F0E5` | 7,5:1     |
| Au-dessus du plafond, erreur      | `#9A1B12` / `#FDEAE7` | 7,1:1     |
| Impossible de conclure : inconnu  | `#4A3F8F` / `#ECE9FB` | 7,3:1     |
| Impossible de conclure : à revoir | `#6B4500` / `#FFF3D1` | 7,7:1     |

## Lettres

| Rôle              | Police                | Pourquoi                                                               |
| ----------------- | --------------------- | ---------------------------------------------------------------------- |
| Titres, montants  | Barlow Semi Condensed | Dessinée d’après les panneaux et les plaques d’autoroute de Californie |
| Interface, textes | Instrument Sans       | Déjà là, très lisible en petit                                         |

Les deux sont servies par le projet. Pas de petites capitales au-dessus des titres, pas d’écriture manuscrite, pas de mot en couleur dans une phrase.

## Écrans

- **Accueil** : la demande est une phrase à compléter, posée devant le paysage. Les trois gestes sont montrés avec les vrais éléments de l’application.
- **Couverture d’un voyage** : la destination en grand, sur le paysage de l’ambiance choisie. La barre d’onglets reste visible, avec le budget en permanence.
- **Programme** : une colonne à lire, la carte à côté. Les actions secondaires sont dans un menu.
- **Budget** : une jauge pour comprendre, un tableau pour saisir. Vert jusqu’au plafond, corail au-delà, hachures pour l’inconnu.
- **Conséquences** : toujours la même forme, avant et après, que l’on change les dates ou que l’on revienne à une ancienne version.

## Illustrations et mouvement

Quatre paysages SVG originaux, un par ambiance (`Landscape.jsx`), masqués aux technologies d’assistance. Aucune photo : une image ne doit pas laisser croire qu’un lieu a été vérifié.

Le mouvement reste **dans la couverture** : vagues, neige, feuilles ou étincelles selon l’ambiance et la saison. Un bouton l’arrête et ce choix est mémorisé. Si le système demande moins de mouvement, rien ne bouge. Ailleurs, seul ce qui répond à un geste s’anime.

## Règles

1. Texte courant à 4,5:1 au moins. `--muted` seulement sur blanc et gris pâle.
2. La couleur ne porte jamais seule une information.
3. Focus visible partout : anneau cobalt, jaune sur fond sombre.
4. Cibles de 44 pixels au moins.
5. Un bouton occupé garde le focus (`aria-disabled`, pas `disabled`).
6. Un bouton dit ce qu’il fait, et le message qui suit reprend ses mots.

## Accessibilité

Vérifiée à chaque envoi par `frontend/e2e/accessibilite.spec.js`, sur le site construit : axe sur 13 états de l’interface, à 360, 768 et 1440 pixels, sans défaut ni débordement horizontal. Un parcours complet se fait au clavier : onglets aux flèches, menus et dialogues à Échap, focus rendu à l’endroit d’où l’on vient.

Contrastes de l’encre : 12,6 sur blanc, 9,9 sur ciel et jaune doux, 8,6 sur rose, 8,3 sur sauge. Cobalt sur blanc et blanc sur cobalt : 5,9.

**Pas encore vérifié** : un vrai lecteur d’écran (NVDA, VoiceOver), Safari, Firefox, un vrai téléphone.
