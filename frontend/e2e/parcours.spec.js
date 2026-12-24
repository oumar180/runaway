import { expect, newTrip, openExample, tab, test } from './helpers.js';

test('de la phrase d’accueil au premier carnet', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Ville de départ').selectOption('Toulouse');
  await page.getByLabel('Destination').fill('Cévennes');
  await page.getByLabel('Plafond par personne').fill('250');
  await page.getByRole('button', { name: /Choisir les dates/ }).click();

  await expect(page.getByLabel(/Destination/)).toHaveValue('Cévennes');
  await page.getByRole('button', { name: /Créer notre carnet/ }).click();
  await expect(page.locator('[name=start_date]')).toBeFocused();
  await page.locator('[name=start_date]').fill('2027-06-12');
  await page.locator('[name=end_date]').fill('2027-07-12');
  await page.getByRole('button', { name: /Créer notre carnet/ }).click();
  await expect(page.getByText('14 jours, dates incluses')).toBeVisible();
  await page.locator('[name=end_date]').fill('2027-06-14');
  // A double click creates one trip.
  await page.getByRole('button', { name: /Créer notre carnet/ }).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: 'Cévennes' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Rien de chiffré.*sur 250/ })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.trip-row')).toHaveCount(1);
});

test('on garde, on change, ça implique, puis on revient en arrière', async ({ page }) => {
  await newTrip(page);
  const day = page.getByRole('article', { name: /Jour 1/ });

  await day.getByRole('button', { name: /Ajouter une activité/ }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Vieux bassin');
  await page.getByLabel('Ville ou lieu').fill('Honfleur');
  await page.getByLabel('Moment').selectOption('Après-midi');
  await page.getByRole('button', { name: 'Ajouter au programme' }).click();
  await expect(day.getByRole('heading', { name: 'Vieux bassin' })).toBeVisible();

  await day.getByRole('button', { name: 'On garde « Vieux bassin »' }).click();
  await expect(day.getByRole('button', { name: 'Modifier « Vieux bassin »' })).toHaveCount(0);

  await tab(page, 'Budget');
  const amounts = { Transport: '40', Hébergement: '0', Repas: '15', Activités: '10', 'Frais annexes': '5' };
  for (const [post, value] of Object.entries(amounts))
    for (const scenario of ['bas', 'central', 'haut'])
      await page.getByLabel(`${post}, scénario ${scenario}, en euros`).fill(value);
  await page.getByLabel('Repas : montant pour le séjour').selectOption('par jour');
  await page.getByRole('button', { name: 'Enregistrer le budget' }).click();
  const central = page.getByRole('region', { name: 'Scénario central' });
  // (40 + 0 + 15 × 3 + 10 + 5) × 1.08
  await expect(central).toContainText('108 €');
  await expect(central).toContainText('Dans le plafond');

  // One more night: the test case of the product file.
  await page.getByRole('button', { name: 'Modifier le voyage' }).click();
  await page.locator('#edit-end_date').fill('2027-06-15');
  await page.getByRole('button', { name: 'Voir ce que ça implique' }).click();
  const preview = page.getByRole('dialog', { name: 'Ce que ça implique' });
  await expect(preview).toContainText('À revoir dans le budget : Hébergement, Activités, Frais annexes');
  await expect(preview).toContainText('124,20 €');
  await preview.getByRole('button', { name: 'Appliquer au voyage' }).click();
  await expect(page.getByText('12 au 15 juin 2027')).toBeVisible();
  await expect(central).toContainText('3 montants à revoir');
  for (let left = 3; left > 0; left -= 1)
    await page.getByRole('button', { name: 'Il est toujours bon' }).first().click();
  await page.getByRole('button', { name: 'Enregistrer le budget' }).click();
  await expect(central).toContainText('Dans le plafond');

  // A shorter trip never takes a kept decision away.
  await page.getByRole('button', { name: 'Modifier le voyage' }).click();
  await page.locator('#edit-start_date').fill('2027-06-15');
  await page.getByRole('button', { name: 'Voir ce que ça implique' }).click();
  await expect(page.getByRole('dialog')).toContainText('3 journées en moins');
  await expect(page.getByRole('dialog')).not.toContainText('Vieux bassin');
  await page.keyboard.press('Escape');

  await tab(page, 'Historique');
  await page.getByRole('button', { name: 'Comparer avec la version 1', exact: true }).click();
  const comparison = page.getByRole('dialog', { name: 'Revenir à cette version' });
  await expect(comparison).toContainText('1 activité disparaît : « Vieux bassin »');
  await comparison.getByRole('button', { name: 'Revenir à cette version' }).click();
  await expect(page.getByText('12 au 14 juin 2027')).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByText('12 au 15 juin 2027')).toBeVisible();

  // Everything is on the server.
  await page.reload();
  await expect(page.getByText('12 au 15 juin 2027')).toBeVisible();
  await expect(page.getByRole('button', { name: 'On garde « Vieux bassin »' })).toHaveAttribute('aria-pressed', 'true');
});

test('situer un lieu, puis le confirmer', async ({ page }) => {
  await newTrip(page, { destination: 'Honfleur' });
  const stop = '« S’installer et repérer les alentours »';
  await page.getByRole('button', { name: `Autres actions pour ${stop}` }).click();
  await page.getByRole('button', { name: 'Situer sur la carte' }).click();
  await page.getByLabel('Nom du lieu et ville').fill('Un endroit inventé');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await expect(page.getByText('Aucun résultat')).toBeVisible();
  await page.getByLabel('Nom du lieu et ville').fill('Honfleur');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await expect(page.getByLabel('Honfleur, Calvados, Normandie, France')).toBeChecked();
  await page.getByRole('button', { name: 'Placer sur la carte' }).click();

  const map = page.getByRole('region', { name: 'Carte du voyage' });
  await expect(map).toContainText('Localisé');
  await expect(map).toContainText('Source : OpenStreetMap');
  await map.getByRole('button', { name: 'Vérifier la position' }).click();
  await page.getByRole('button', { name: 'C’est bien là' }).click();
  await expect(map).toContainText('Confirmé');
  await expect(map.getByRole('link', { name: /contributeurs d’OpenStreetMap/ })).toBeVisible();
});

test('un ami lit sans pouvoir écrire, et un lien changé ne marche plus', async ({ page, browser, baseURL }) => {
  await openExample(page);
  await tab(page, 'Carnet');
  const link = await page.getByLabel('Lien de lecture seule').inputValue();
  expect(link).toContain('vue=lecture');

  const friend = await (await browser.newContext({ baseURL, locale: 'fr-FR' })).newPage();
  await friend.goto(link);
  await expect(friend.getByRole('heading', { level: 1, name: 'Côte basque' })).toBeVisible();
  await expect(friend.getByText('Lecture seule').first()).toBeVisible();
  for (const name of [/On garde/, /^Modifier/, /Ajouter/, /Autres actions/])
    await expect(friend.getByRole('button', { name })).toHaveCount(0);
  const [, id, key] = /trip=([^&]+)&key=([^&]+)/.exec(link);
  const refused = await friend.request.put(`/api/trips/${id}/days/1/stops/0/lock`, {
    headers: { Authorization: `Bearer ${key}` },
    data: { expected_revision: 1, locked: true },
  });
  expect(refused.status()).toBe(403);

  await page.getByRole('button', { name: 'Changer le lien' }).click();
  await page.getByRole('button', { name: 'Changer maintenant' }).click();
  await expect(page.getByText(/Nouveau lien prêt/)).toBeVisible();
  await friend.reload();
  await expect(friend.getByRole('heading', { name: /Voyage introuvable/ })).toBeVisible();

  await tab(page, 'Carnet');
  const fresh = await page.getByLabel('Lien de lecture seule').inputValue();
  expect(fresh).not.toBe(link);
  await friend.goto(fresh);
  await expect(friend.getByRole('heading', { level: 1, name: 'Côte basque' })).toBeVisible();
  // The organizer still works after a reload, with the new address.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Modifier le voyage' })).toBeVisible();
});

test('deux onglets ne s’écrasent pas', async ({ page, context }) => {
  await openExample(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: /On garde « Balade/ }).click();
  await expect(other.getByRole('button', { name: /On garde « Balade/ })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Modifier « Marché du matin »' }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Halles');
  await page.getByRole('button', { name: 'Comparer les changements' }).click();
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await expect(page.getByText('Votre saisie est conservée ici')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Recharger la dernière version' }).click();
  await expect(page.getByRole('button', { name: /On garde « Balade/ })).toHaveAttribute('aria-pressed', 'true');
});

test('supprimer pour de bon', async ({ page }) => {
  await openExample(page);
  const address = page.url();
  await tab(page, 'Carnet');
  await page.getByRole('button', { name: 'Supprimer ce voyage' }).click();
  await expect(page.getByRole('button', { name: 'Supprimer définitivement' })).toBeDisabled();
  await page.getByLabel('Je comprends que la suppression est définitive.').check();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page.getByText(/a été supprimé du serveur/)).toBeVisible();
  await expect(page.locator('.trip-row')).toHaveCount(0);
  await page.goto(address);
  await expect(page.getByRole('heading', { name: /Voyage introuvable/ })).toBeVisible();
});
