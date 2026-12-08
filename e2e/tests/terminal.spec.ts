import { expect, test } from '@playwright/test';
import { register, submitJob, VECTOR_ADD } from './helpers.ts';

test.describe('Mini terminal', () => {
  test('runs several commands on the compiled program @simulated', async ({ page }) => {
    // Needs an agent in simulation mode, as in GitHub Actions
    await register(page, 'Client');
    await submitJob(page, VECTOR_ADD, 'Terminal');
    await expect(page.getByText('Completed', { exact: true })).toBeVisible({ timeout: 90_000 });

    // Each command is a new job, run next to the program on a machine of the grid
    const command = page.getByLabel('Command');
    await command.fill('./program 1000');
    await command.press('Enter');
    await expect(page.getByText('[simulated] $ ./program 1000')).toBeVisible({ timeout: 30_000 });

    await command.fill('nvidia-smi');
    await command.press('Enter');
    await expect(page.getByText('[simulated] $ nvidia-smi')).toBeVisible({ timeout: 30_000 });
    // The output of the first command is still there, like in a terminal
    await expect(page.getByText('[simulated] $ ./program 1000')).toBeVisible();

    // The commands are jobs too: they appear in My jobs
    await page.goto('/jobs');
    await expect(page.getByText(/\$ nvidia-smi/).first()).toBeVisible();
  });
});
