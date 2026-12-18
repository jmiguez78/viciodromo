import { expect, openApp, openGame, test } from './helpers.mjs';

test('PDF local, reapertura y copia independiente', async ({ page, context }) => {
  const source = await context.newPage();
  await source.setContent('<p>El camino de la izquierda</p><p style="break-before:page">La puerta final</p>');
  const buffer = await source.pdf();
  await source.close();
  await openApp(page);
  await openGame(page, 'steam:900000');
  await page.locator('#game-page [role=tab]', { hasText: 'Guía' }).click();
  const card = page.locator('#game-page .guide-offline-card');
  const upload = () =>
    card.locator('input[type=file]').setInputFiles({ name: 'mapa.pdf', mimeType: 'application/pdf', buffer });
  await upload();
  await expect(card.locator('.guide-toc-item')).toHaveCount(2);
  await expect(card.locator('.guide-attribution')).toContainText('mapa.pdf');
  const before = await card.locator('select option').count();
  page.once('dialog', (d) => d.accept());
  await upload();
  await expect(card.locator('select option', { hasText: 'mapa (copia)' })).toHaveCount(1);
  expect(await card.locator('select option').count()).toBeGreaterThan(before);
});

test('StrategyWiki muestra lo que queda y permite continuar desde la ficha', async ({ page }) => {
  await openApp(page);
  let pending = 2;
  const pageTitle = 'Ámbar/Walkthrough';
  await page.route('**/api/guides/game/steam%3A900000', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.activeGuide = {
      id: 'sw-test',
      title: 'Ámbar',
      source: { type: 'strategywiki', pageTitle },
      sections: [{ id: 's01', title: 'Inicio', order: 1, solution: 'Prueba', questions: [] }]
    };
    data.activeGuide.download = { total: 22, pending, failed: pending ? 1 : 0 };
    await route.fulfill({ response, json: data });
  });
  await page.route('**/strategywiki/download', (route) => {
    expect(route.request().postDataJSON()).toEqual({ pageTitle });
    pending = 0;
    return route.fulfill({ json: {} });
  });
  await openGame(page, 'steam:900000');
  await page.locator('#game-page [role=tab]', { hasText: 'Guía' }).click();
  const card = page.locator('#game-page .guide-offline-card');
  await expect(card.locator('.guide-wiki-result[role=status]')).toContainText('20 de 22');
  await card.getByRole('button', { name: 'Continuar descarga' }).click();
  await expect(card.locator('.guide-wiki-result[role=status]')).toContainText('22 de 22');
  await expect(card.getByRole('button', { name: 'Continuar descarga' })).toHaveCount(0);
});

test('cambiar entre guías con los mismos IDs recupera el tramo, la búsqueda y la protección correctos', async ({
  page
}) => {
  await openApp(page);
  await openGame(page, 'steam:900006');
  await page.locator('#game-page [role=tab]', { hasText: 'Guía' }).click();
  const card = page.locator('#game-page .guide-offline-card');
  const upload = async (name) => {
    await card.locator('input[type=file]').setInputFiles({
      name: name + '.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from([1, 2, 3].map((i) => '## ' + name + i + '\n\nTexto de ' + name + i).join('\n\n'))
    });
    await expect(card.locator('.guide-attribution')).toContainText(name + '.md');
  };
  await upload('Norte');
  await card.locator('.guide-toc-item').nth(1).click();
  await card.getByRole('button', { name: 'Marcar «Acá estoy» aquí' }).click();
  await expect(card.locator('.guide-toc-item').last()).toContainText('Oculto');
  await upload('Sur');
  await expect(card.getByRole('heading', { name: 'Sur1' })).toBeVisible();
  const select = card.locator('.guide-select');
  const north = await select.locator('option', { hasText: 'Norte' }).getAttribute('value');
  await card.getByRole('searchbox').fill('Sur1');
  await select.selectOption(north);
  await expect(card.getByRole('heading', { name: 'Norte2' })).toBeVisible();
  await expect(card.getByRole('searchbox')).toHaveValue('');
  await expect(card.locator('.guide-toc-item').last()).toContainText('Oculto');
});

test('el lector distingue un borrador de un recorrido y ofrece enlaces de Steam', async ({ page }) => {
  await openApp(page);
  await page.route('**/strategywiki/search', (route) =>
    route.fulfill({ json: { found: true, quality: 'incomplete', pageTitle: 'Ámbar' } })
  );
  await page.route('**/guides/game/*/steam', (route) =>
    route.fulfill({
      json: {
        pages: [{ title: 'Guía completa de Ámbar', url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=123' }],
        url: 'https://steamcommunity.com/app/900003/guides/'
      }
    })
  );
  await openGame(page, 'steam:900000');
  await page.locator('#game-page [role=tab]', { hasText: 'Guía' }).click();
  const card = page.locator('#game-page .guide-offline-card');
  await card.getByRole('button', { name: 'Buscar recorridos en Steam' }).click();
  await expect(card.getByRole('link', { name: 'Guía completa de Ámbar' })).toHaveAttribute('href', /id=123/);
  await card.getByRole('button', { name: 'Buscar en StrategyWiki' }).click();
  await expect(card.getByText(/Artículo incompleto/)).toBeVisible();
  await expect(card.getByRole('button', { name: 'Guardar como referencia' })).toBeVisible();
});
