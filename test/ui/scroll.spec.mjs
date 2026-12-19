import { expect, openApp, test } from './helpers.mjs';

test('Inicio arranca arriba al recargar y conserva el desplazamiento al hacer clic en el fondo', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.scrollTo(0, 1400));
  await page.waitForFunction(() => scrollY > 900);
  // Demoramos el evento load para que Chromium encuentre las filas al restaurar el scroll.
  await page.route('**/brand/mark.svg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.reload();
  await page.waitForFunction(() => window.GML && GML.state.games.length > 40);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForFunction(() => scrollY === 600);
  await page.evaluate(() => {
    window.positions = [];
    addEventListener('scroll', () => window.positions.push(scrollY));
  });
  await page.mouse.click(1430, 500);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.positions.filter((y) => y !== 600))).toEqual([]);
  expect(await page.evaluate(() => scrollY)).toBe(600);
});
