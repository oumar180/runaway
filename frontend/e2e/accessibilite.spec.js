import AxeBuilder from '@axe-core/playwright';
import { expect, fits, openExample, tab, test } from './helpers.js';

async function clean(page, where) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations.map(
    ({ id, nodes }) => `${where} : ${id} : ${nodes.map(n => n.target.join(' ')).slice(0, 4)}`,
  );
  expect(found).toEqual([]);
}

for (const width of [360, 768, 1440]) {
  test(`chaque écran est lisible et tient dans ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const check = async where => {
      await fits(page);
      await clean(page, where);
    };
    await page.goto('/');
    await check('accueil');
    await page.goto('/#nouveau');
    await page.getByRole('button', { name: /Créer notre carnet/ }).click();
    await check('formulaire et ses erreurs');
    await page.goto('/#confidentialite');
    await check('confidentialité');

    await openExample(page);
    await check('programme');
    await page.getByRole('button', { name: /^Étape 1/ }).click();
    await page.getByRole('button', { name: 'Autres actions pour « Marché du matin »' }).click();
    await check('menu et étape choisie');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Modifier « Marché du matin »' }).click();
    await check('modifier une activité');
    await page.getByLabel('Nom', { exact: true }).fill('Halles');
    await page.getByRole('button', { name: 'Comparer les changements' }).click();
    await check('avant et après');
    await page.getByRole('button', { name: 'Appliquer' }).click();
    await expect(page.getByRole('heading', { name: 'Halles' })).toBeVisible();

    await page.getByRole('button', { name: 'Modifier le voyage' }).click();
    await check('modifier le voyage');
    await page.locator('#edit-end_date').fill('2027-05-17');
    await page.getByRole('button', { name: 'Voir ce que ça implique' }).click();
    await expect(page.getByRole('dialog', { name: 'Ce que ça implique' })).toBeVisible();
    await check('ce que ça implique');
    await page.getByRole('button', { name: 'Appliquer au voyage' }).click();
    await tab(page, 'Budget');
    await check('budget à revoir');
    await tab(page, 'Historique');
    await page.getByRole('button', { name: 'Comparer avec la version 1', exact: true }).click();
    await check('comparer une version');
    await page.keyboard.press('Escape');
    await tab(page, 'Carnet');
    await page.getByRole('button', { name: 'Changer le lien' }).click();
    await page.getByRole('button', { name: /Afficher la clé/ }).click();
    await check('carnet');
    const link = await page.getByLabel('Lien de lecture seule').inputValue();
    await page.goto('about:blank');
    await page.goto(link);
    await expect(page.getByText('Lecture seule').first()).toBeVisible();
    await check('vue d’un ami');
  });
}

test('tout se fait au clavier, et le focus ne se perd pas', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Aller au contenu' })).toBeFocused();
  await openExample(page);
  await page.getByRole('tab', { name: 'Programme' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Budget' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');

  const keep = page.getByRole('button', { name: 'On garde « Marché du matin »' });
  await keep.focus();
  await page.keyboard.press('Enter');
  await expect(keep).toHaveAttribute('aria-pressed', 'true');
  await expect(keep).toBeFocused();

  const menu = page.getByRole('button', { name: 'Autres actions pour « Marché du matin »' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Situer sur la carte' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();

  await page.getByRole('button', { name: 'Modifier le voyage' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  // Tab stays inside the dialog.
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press('Tab');
    const outside = await page.evaluate(
      () => document.activeElement !== document.body && !document.activeElement.closest('dialog'),
    );
    expect(outside).toBe(false);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Modifier le voyage' })).toBeFocused();
});
