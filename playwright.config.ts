import { defineConfig } from "@playwright/test";

const PORTA = 3002;

/** Caminho completo num navegador de verdade, contra o Supabase local (nunca contra o banco publicado). */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: process.env.E2E_URL ?? `http://localhost:${PORTA}`,
    channel: "chrome",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    viewport: { width: 390, height: 844 },
    contextOptions: { reducedMotion: "reduce" },
    trace: "off",
    // Passo preso falha logo e diz onde, em vez de esperar o teste inteiro estourar.
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },
  // Com E2E_URL, usa um site que já está no ar nesta máquina.
  webServer: process.env.E2E_URL
    ? undefined
    : {
        command: `node scripts/local.mjs next start -p ${PORTA}`,
        url: `http://localhost:${PORTA}/entrar`,
        timeout: 60_000,
        reuseExistingServer: !process.env.CI,
      },
});
