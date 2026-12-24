import { test as base, expect } from '@playwright/test';

// Every test also checks that the page stays silent and never talks to another site.
export const test = base.extend({
  page: async ({ page, baseURL }, run) => {
    const problems = [];
    page.on('pageerror', error => problems.push(`erreur : ${error.message}`));
    page.on('console', message => {
      // A refused request is part of some tests; a script error or a blocked resource never is.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource'))
        problems.push(message.text());
    });
    page.on('request', request => {
      if (!request.url().startsWith(baseURL) && !/^(data|blob):/.test(request.url()))
        problems.push(`site extérieur : ${request.url()}`);
    });
    await run(page);
    expect(problems).toEqual([]);
  },
});

export { expect };

export async function newTrip(page, { days = 3, destination = 'Normandie' } = {}) {
  await page.goto('/#nouveau');
  await page.getByLabel(/Destination/).fill(destination);
  await page.locator('[name=start_date]').fill('2027-06-12');
  await page.locator('[name=end_date]').fill(`2027-06-${11 + days}`);
  await page.getByRole('button', { name: /Créer notre carnet/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: destination })).toBeVisible();
}

export async function openExample(page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explorer un exemple' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Côte basque' })).toBeVisible();
}

export const tab = (page, name) => page.getByRole('tab', { name }).click();

export async function fits(page) {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(content, 'débordement horizontal').toBeLessThanOrEqual(screen);
}
