import { city, expect, test } from './support';

test.use({ serviceWorkers: 'allow' });

test('opens with no signal after one visit, at any address', async ({ app }) => {
  await app.open('/', { diaries: [city()] });
  await app.page.waitForFunction(
    async () =>
      Boolean(navigator.serviceWorker?.controller) &&
      Boolean(await (await caches.open('sartha-page-v1')).match('/__sartha_page')),
    null,
    { timeout: 20_000 }
  );
  await app.page.context().setOffline(true);
  await app.at('/lines');
  await expect(app.phone).toContainText('Words you hear and say will gather here');
  await app.at('/');
  await expect(app.button('Talk')).toBeVisible();
  await app.page.context().setOffline(false);
});

test('has what a phone needs to install it, and a link preview @smoke', async ({ app, request }) => {
  await app.open('/');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Sartha', start_url: '/', display: 'standalone' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  const read = (selector: string, attribute: string) => app.page.locator(selector).first().getAttribute(attribute);
  expect(await app.page.title()).toBe('Sartha');
  expect(await read('meta[property="og:image"]', 'content')).toContain('/og.png');
  expect(await read('link[rel="apple-touch-icon"]', 'href')).toContain('/icons/');
});
