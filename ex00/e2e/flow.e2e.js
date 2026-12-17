// e2e/flow.e2e.js — flujo real en Chromium contra el servidor local: buscar → plan → mapa
const { test, expect } = require('@playwright/test');

test.describe('TripRecommendator — flujo real', () => {
  test('portada: catálogo, accesos rápidos y autocompletado', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero-note')).toContainText('51 ciudades');
    await expect(page.locator('#quick-cities .quick-chip')).toHaveCount(12);
    await expect(page.locator('#city-options option')).toHaveCount(51);
    await expect(page.locator('#recommendations .card')).toHaveCount(3);
    await expect(page.locator('#day-plan')).toBeHidden();
  });

  test('buscar Oporto: tarjetas, plan de día, srcset y copiar enlace', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await page.locator('#search-input').fill('Oporto');
    await page.locator('#search-form button[type=submit]').click();

    await expect(page.locator('#recommendations .card')).toHaveCount(5);
    await expect(page.locator('.section-title')).toContainText('Lugares en Oporto');
    await expect(page.locator('#day-plan')).toBeVisible();
    await expect(page.locator('#plan-result .plan-stop').first()).toBeVisible();
    await expect(page.locator('.plan-summary')).toContainText('paradas');
    await expect(page.locator('.card-image').first()).toHaveAttribute('srcset', /330w/);
    await expect(page).toHaveURL(/city=Oporto/);

    await page.locator('#plan-share').click();
    await expect(page.locator('#plan-share-status')).toContainText('Enlace copiado');
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain('city=Oporto');
  });

  test('plan interactivo: deep link, chips, ruta en el mapa y Escape', async ({ page }) => {
    await page.goto('/?city=Oporto');
    await expect(page.locator('#plan-result .plan-stop').first()).toBeVisible();
    const firstSummary = await page.locator('.plan-summary').textContent();

    await page.locator('.plan-chip[data-plan="minutes"][data-value="480"]').click();
    await expect(page.locator('.plan-chip[data-plan="minutes"][data-value="480"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.plan-summary')).not.toHaveText(firstSummary || '');
    await expect(page).toHaveURL(/minutes=480/);

    await page.locator('.plan-chip[data-plan="mode"][data-value="public"]').click();
    await expect(page).toHaveURL(/mode=public/);

    const routeBtn = page.locator('#plan-route-btn');
    await expect(routeBtn).toBeVisible();
    await routeBtn.click();
    const modal = page.locator('#map-modal');
    await expect(modal).toHaveClass(/open/);
    await expect(page.locator('#modal-title')).toContainText('Ruta del plan');
    await expect(page.locator('#map .plan-map-marker')).not.toHaveCount(0);
    await expect(page.locator('#map .leaflet-overlay-pane path')).not.toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/open/);
  });

  test('chip de categoría filtra tarjetas y orienta el plan', async ({ page }) => {
    await page.goto('/?city=Madrid');
    await expect(page.locator('#recommendations .card')).toHaveCount(5);
    await page.locator('.filter-chip[data-category="historia"]').click();
    await expect(page.locator('#recommendations .card')).toHaveCount(1);
    await expect(page.locator('.results-count')).toContainText('1 resultado');
    await expect(page.locator('#plan-result .plan-stop').first()).toBeVisible();
  });

  test('búsqueda sin datos verificados: 422 honesto y plan oculto', async ({ page }) => {
    await page.goto('/');
    await page.locator('#search-input').fill('atlantis');
    await page.locator('#search-form button[type=submit]').click();
    await expect(page.locator('.no-results')).toBeVisible();
    await expect(page.locator('.no-results')).toContainText('Todavía no tenemos datos verificados');
    await expect(page.locator('#day-plan')).toBeHidden();
  });

  test('mapa de un lugar desde la tarjeta y cierre con Escape', async ({ page }) => {
    await page.goto('/?city=Florencia');
    const firstCard = page.locator('#recommendations .card').first();
    await expect(firstCard).toBeVisible();
    await firstCard.locator('.show-map').click();
    await expect(page.locator('#map-modal')).toHaveClass(/open/);
    await expect(page.locator('#modal-title')).not.toHaveText('');
    await page.keyboard.press('Escape');
    await expect(page.locator('#map-modal')).not.toHaveClass(/open/);
  });
});
