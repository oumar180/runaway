// Plain-language privacy page. Every sentence must stay true to what the code does.
export function Privacy() {
  return (
    <article className="prose-page" aria-labelledby="privacy-title">
      <h1 id="privacy-title" className="title-big">
        Ce que Runaway garde, et comment l’effacer.
      </h1>
      <p className="lead">
        Runaway est un projet étudiant. Il n’a ni compte, ni mot de passe, ni publicité, ni mesure d’audience.
      </p>

      <h2>Sur le serveur, pour chaque voyage</h2>
      <ul>
        <li>
          Ce que vous saisissez : ville de départ, destination, dates, nombre de voyageurs, plafond par personne,
          ambiance.
        </li>
        <li>Le programme et vos modifications, les montants du budget, les décisions «&nbsp;On garde&nbsp;».</li>
        <li>Les 60 dernières versions du voyage, pour pouvoir revenir en arrière.</li>
        <li>La position des activités que vous situez sur la carte.</li>
        <li>Les dates de création, de dernière modification et de dernière ouverture, et le numéro de révision.</li>
        <li>
          Une empreinte de la clé de lecture et de la clé d’organisateur, jamais les clés elles-mêmes : le serveur peut
          vérifier une clé, pas la retrouver.
        </li>
      </ul>
      <p>
        Aucun nom, aucune adresse e-mail. Les champs libres (nom d’une activité, notes) gardent ce que vous y écrivez :
        évitez d’y mettre des informations personnelles.
      </p>

      <h2>Dans votre navigateur</h2>
      <ul>
        <li>La liste des voyages ouverts sur cet appareil, avec leur clé de lecture.</li>
        <li>
          La clé d’organisateur des voyages que vous avez créés. Elle n’est envoyée qu’au serveur de Runaway, pour
          prouver vos droits.
        </li>
        <li>Votre choix de mettre l’ambiance animée en pause.</li>
      </ul>

      <h2>Votre adresse IP</h2>
      <p>
        Le serveur s’en sert, en mémoire, pour limiter le nombre de voyages créés par heure depuis une même connexion.
        Elle est gardée une heure après votre dernière création, puis effacée dès la création suivante (de n’importe
        qui) ou au redémarrage du serveur. Elle n’est écrite ni dans la base, ni dans les journaux de Runaway. Ces
        journaux techniques contiennent seulement la méthode, l’adresse de la page appelée (avec l’identifiant du
        voyage), le code de réponse, la durée et un identifiant de requête.
      </p>

      <h2>Ce qui sort de Runaway</h2>
      <ul>
        <li>
          <strong>Quand vous cherchez un lieu :</strong> le texte de votre recherche est envoyé à OpenStreetMap par le
          serveur, sans votre adresse IP ni le nom du voyage. La réponse est gardée pour ne pas le demander deux fois.
        </li>
        <li>
          <strong>Quand une IA écrit le premier programme :</strong> la destination, la ville de départ, le mois, le
          nombre de jours, la taille du groupe et l’ambiance sont envoyés à OpenRouter, qui les transmet à un
          fournisseur de modèle. Le plafond, le budget et vos notes ne sont jamais envoyés. Le formulaire vous dit si
          une IA est utilisée. Le serveur garde le coût de chaque demande, sans lien avec votre voyage.
        </li>
        <li>
          <strong>Quand vous ouvrez un lien OpenStreetMap ou Google Maps :</strong> vous quittez Runaway, et ce site
          reçoit votre adresse IP et le lieu demandé.
        </li>
      </ul>
      <p>Rien d’autre : les polices de caractères et les illustrations viennent du même serveur que la page.</p>

      <h2>Pourquoi</h2>
      <p>
        Uniquement pour faire fonctionner le carnet partagé (afficher, modifier, partager en lecture) et pour éviter
        qu’un script remplisse la base. Les données ne sont ni vendues, ni utilisées pour autre chose.
      </p>

      <h2>Combien de temps</h2>
      <p>
        Un voyage que personne n’a ouvert depuis 12 mois (durée réglable sur le serveur) est supprimé, avec son
        historique, par un nettoyage prévu chaque jour sur le serveur en ligne. Chaque ouverture repousse ce délai.
      </p>

      <h2>Comment effacer</h2>
      <ul>
        <li>
          <strong>Vous organisez le voyage :</strong> onglet Carnet, «&nbsp;Supprimer ce voyage&nbsp;». La suppression
          est définitive, historique compris, et vaut pour tout le monde.
        </li>
        <li>
          <strong>Vous avez reçu un lien de lecture :</strong> seul l’organisateur peut supprimer le voyage. Vous pouvez
          le retirer de votre liste sur la page d’accueil, ce qui ne l’efface que de votre navigateur.
        </li>
        <li>
          <strong>Tout ce que garde votre navigateur :</strong> effacez les données du site dans ses réglages. Les clés
          d’organisateur disparaissent alors aussi : pensez à les sauvegarder avant.
        </li>
      </ul>

      <p className="fine">Dernière mise à jour : 24 décembre 2026.</p>
      <p>
        <a className="btn btn-ghost" href="#">
          Retour à l’accueil
        </a>
      </p>
    </article>
  );
}
