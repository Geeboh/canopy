import { test, expect } from '@playwright/test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OwnerAuth } from '../dist/starter/src/auth.js';
import { EventJournal } from '../dist/starter/src/journal.js';
import { startServer } from '../dist/starter/src/server.js';

test('live owner approves a host folder, imports a project and retains it across reload', async ({ page }, testInfo) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'canopy-browser-'));
  const projects = path.join(directory, 'projects');
  await mkdir(path.join(projects, 'Example project'), { recursive: true });
  const journal = new EventJournal(path.join(directory, 'canopy.sqlite'));
  const service = await startServer({ journal, auth: await OwnerAuth.open(directory), mode: 'live', version: '0.2.0-phase.1' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(await service.ownerLink());
    await expect(page.getByRole('heading', { name: 'Set up once. Use every project.' })).toBeVisible();
    await expect(page.locator('#mode-label')).toHaveText('GLOBAL INSTALLATION');
    await page.getByLabel('Absolute local folder').fill(projects);
    await page.getByRole('button', { name: 'Approve folder', exact: true }).click();
    await page.getByRole('button', { name: 'Example project →', exact: true }).click();
    await page.getByRole('button', { name: 'Preview import of selected folder' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Register project', exact: true }).click();
    await page.getByRole('button', { name: 'Finish setup after import' }).click();
    await expect(page.getByRole('heading', { name: 'Example project', exact: true })).toBeVisible();
    await expect(page.getByText('Work observation unknown', { exact: true })).toBeVisible();
    await expect(page.getByText('SAMPLE PROJECT', { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Example project', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Open project →', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: 'WBS', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Work breakdown', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Readiness', exact: true }).click();
    await page.getByRole('button', { name: 'Explain readiness', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('No current authoritative source progress is available.');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await page.getByRole('button', { name: 'Command palette', exact: true }).click();
    await page.getByRole('button', { name: '/wbs tree', exact: true }).click();
    await expect(page.locator('#notice')).toHaveText('Select a work item before using tree or why.');
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Edit project identity', exact: true })).toBeVisible();
    await page.getByLabel('Project owner').fill('Browser owner');
    await page.getByRole('button', { name: 'Save project details', exact: true }).click();
    await expect(page.getByText('Browser owner', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Updates & uninstall', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'One global installation', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Activation status', exact: true })).toBeVisible();
    await expect(page.getByText('No lifecycle activation is pending or recorded.', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
    await expect(page.getByRole('navigation', { name: 'Dashboard' })).toMatchAriaSnapshot(`
      - navigation "Dashboard":
        - button "Projects"
        - button "Setup & folders"
        - button "Settings"
        - button "Changes"
        - button "Doctor"
        - button "Updates & uninstall"
        - link "Full design reference · simulated data"
    `);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.reload();
    await page.getByRole('button', { name: 'Updates & uninstall', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Activation status', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const lifecycleButton = page.getByRole('button', { name: 'Updates & uninstall', exact: true });
    await lifecycleButton.focus();
    await expect(lifecycleButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Activation status', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('appearance.theme').selectOption('light');
    await page.getByRole('button', { name: 'Save override', exact: true }).first().click();
    await page.getByRole('button', { name: 'Updates & uninstall', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('heading', { name: 'Activation status', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath('live-project.png'), fullPage: true });
  } finally {
    await page.close();
    await service.close();
    journal.close();
    await rm(directory, { recursive: true, force: true });
  }
});
