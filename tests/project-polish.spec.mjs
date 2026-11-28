import { test, expect, gotoReady } from './fixtures.mjs';
import AxeBuilder from '@axe-core/playwright';

test('journey dates and hackathon location match owner corrections', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoReady(page);
  const entries = await page.locator('[data-journey-entry]').allTextContents();
  const years = entries.map(t => (t.trim().match(/^(\d{4}\.|Now\.|Next\.)/) || [])[0]);
  expect(years).toEqual(['2022.', '2024.', '2026.', '2026.', '2026.', 'Now.', 'Next.']);
  const dti = page.locator('[data-journey-entry]').filter({ hasText: 'Pitch Perfect.' });
  await expect(dti).toContainText(/^\s*2026\./);
  const sites = page.locator('[data-journey-entry]').filter({ hasText: 'First sites shipped.' });
  await expect(sites).toContainText(/^\s*2026\./);
  await expect(page.locator('[data-journey-entry]').filter({ hasText: 'Cagayan Innovation Hack 2026' })).toContainText('Tuguegarao City, Cagayan.');
});

test('inactive journey entries keep full opacity and distinct color contrast', async ({ page }) => {
  await gotoReady(page);
  const inactive = page.locator('[data-journey-entry]:not(.is-active)').first();
  await inactive.scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);

  const styles = await page.evaluate(() => {
    const active = document.querySelector('[data-journey-entry].is-active');
    const inact = document.querySelector('[data-journey-entry]:not(.is-active)');
    const cs = (el, sel) => {
      const node = el.querySelector(sel);
      const s = getComputedStyle(node);
      return { opacity: s.opacity, color: s.color };
    };
    return {
      activeLabel: cs(active, '.journey__label'),
      inactiveLabel: cs(inact, '.journey__label'),
      activeCopy: cs(active, '.journey__copy'),
      inactiveCopy: cs(inact, '.journey__copy'),
      inactiveWhenOpacity: getComputedStyle(inact.querySelector('.journey__when')).opacity,
      inactiveBodyOpacity: getComputedStyle(inact.querySelector('.journey__body')).opacity,
    };
  });

  expect(styles.inactiveWhenOpacity).toBe('1');
  expect(styles.inactiveBodyOpacity).toBe('1');
  expect(styles.inactiveLabel.color).not.toBe(styles.activeLabel.color);
  expect(styles.inactiveCopy.color).not.toBe(styles.activeCopy.color);

  const axe = await new AxeBuilder({ page }).include('#journey').withRules(['color-contrast']).analyze();
  expect(axe.violations).toEqual([]);
});

test('gallery tracks and slides have clean ARIA roles', async ({ page }) => {
  await gotoReady(page);
  const tracks = page.locator('[data-gallery-track]');
  const count = await tracks.count();
  expect(count).toBe(5);
  for (let i = 0; i < count; i++) {
    const track = tracks.nth(i);
    await expect(track).not.toHaveAttribute('role', 'none');
    await expect(track).toHaveAttribute('tabindex', '0');
  }
  const axe = await new AxeBuilder({ page })
    .include('#work')
    .withRules(['presentation-role-conflict', 'aria-allowed-role'])
    .analyze();
  expect(axe.violations).toEqual([]);
});

test('apple-touch-icon is linked on index and 404 and serves 180x180 PNG', async ({ page, request }) => {
  for (const path of ['/', '/404.html']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const icon = page.locator('link[rel="apple-touch-icon"]');
    await expect(icon).toHaveAttribute('sizes', '180x180');
    const href = await icon.getAttribute('href');
    expect(href).toBe('/assets/Logo/apple-touch-icon.png');
    const res = await request.get(href);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
    // PNG IHDR: width and height at bytes 16-23, colour type at byte 25 (2 = RGB, no alpha channel).
    const png = await res.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]]).toEqual([180, 180, 2]);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  }
});

test('medrec and dti-yep-certificates have responsive srcset variants', async ({ page, request }) => {
  await gotoReady(page);
  for (const n of [1, 2, 3]) {
    const img = page.locator(`#medrec img[src*="/assets/images/projects/medrec-${n}"]`);
    const srcset = await img.getAttribute('srcset');
    expect(srcset).toContain(`medrec-${n}-800.webp 800w`);
    expect(srcset).toContain(`medrec-${n}-1600.webp 1600w`);
    expect(srcset).toContain(`medrec-${n}.webp 2000w`);
    expect(await img.getAttribute('sizes')).toBeTruthy();
  }
  const cert = page.locator('#training img[src*="dti-yep-certificates"]');
  const certSrcset = await cert.getAttribute('srcset');
  expect(certSrcset).toContain('dti-yep-certificates-800.webp 800w');
  expect(certSrcset).toContain('dti-yep-certificates-1200.webp 1200w');
  expect(certSrcset).toContain('dti-yep-certificates.webp 1800w');
  expect(await cert.getAttribute('sizes')).toBeTruthy();

  for (const url of [
    '/assets/images/projects/medrec-1-800.webp',
    '/assets/images/projects/medrec-1-1600.webp',
    '/assets/images/trainings/dti-yep-certificates-800.webp',
    '/assets/images/trainings/dti-yep-certificates-1200.webp',
  ]) {
    const res = await request.get(url);
    expect(res.status(), url).toBe(200);
  }
});
