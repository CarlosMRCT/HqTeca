import { expect, test } from '@playwright/test';

test('TC-SHELL-01: shows the empty library', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Gibiteca');
  await expect(page.getByRole('heading', { level: 1, name: 'Gibiteca' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sua biblioteca está vazia' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir arquivo' })).toBeVisible();
});

test('TC-SHELL-02: Chromium reports no installability errors', async ({ page }) => {
  await page.goto('/');

  const cdp = await page.context().newCDPSession(page);
  const { url, errors } = await cdp.send('Page.getAppManifest');
  expect(url).toContain('/manifest.webmanifest');
  expect(errors).toEqual([]);

  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Playwright contexts are incognito, where Chromium never allows installing.
  expect(installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);
});

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  test('TC-SHELL-03: opens offline after the first visit', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);

    await context.setOffline(true);
    await page.reload();

    await expect(page.getByRole('heading', { name: 'Sua biblioteca está vazia' })).toBeVisible();
  });

  test('TC-SHELL-04: the service worker caches only app files', async ({ page, baseURL }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);

    const cachedUrls = await page.evaluate(async () => {
      const names = await caches.keys();
      const requests = await Promise.all(
        names.map(async (name) => (await caches.open(name)).keys()),
      );
      return requests.flat().map(({ url }) => url);
    });

    expect(cachedUrls.length).toBeGreaterThan(0);
    expect(cachedUrls.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
  });
});
