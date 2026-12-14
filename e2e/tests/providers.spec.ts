import { expect, test } from '@playwright/test';
import { register, submitJob, VECTOR_ADD } from './helpers.ts';

// In the CI an agent in simulation mode is connected (see ci.yml)
test.describe('Providers', () => {
  test('a provider sees the connected machines and their GPUs @simulated', async ({ page }) => {
    await register(page, 'Provider');

    await expect(page).toHaveURL(/\/providers$/);
    const machines = page.getByRole('list', { name: 'Connected machines' });
    await expect(machines.getByText('Simulated GPU (no hardware)').first()).toBeVisible();
  });

  test('a provider sees which machine ran each job @simulated', async ({ page, browser }) => {
    // A client runs a job...
    const clientContext = await browser.newContext();
    const client = await clientContext.newPage();
    await register(client, 'Client');
    const name = await submitJob(client, VECTOR_ADD, 'Run on a machine');
    await expect(client.getByText('Completed', { exact: true })).toBeVisible({ timeout: 90_000 });
    await clientContext.close();

    // ...and the provider sees it with the machine and the GPU that ran it
    await register(page, 'Provider');
    const row = page.getByRole('row', { name: new RegExp(name) });
    await expect(row).toContainText('Simulated GPU (no hardware)');
    await expect(row).toContainText('Completed');

    // ...and the GPU time that the machines have given, added up
    await expect(page.getByText('Accumulated use of each GPU')).toBeVisible();
    await expect(page.getByText('GPU time given', { exact: true })).toBeVisible();
  });
});
