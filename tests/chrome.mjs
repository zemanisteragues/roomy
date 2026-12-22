import { chromium } from 'playwright-core';
export const url = process.env.ROAM_URL || 'http://127.0.0.1:3000';
export const launch = () =>
  chromium.launch({
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }),
    args: [
      '--ignore-gpu-blocklist',
      '--enable-gpu',
      process.platform === 'darwin' ? '--use-angle=metal' : '--enable-unsafe-swiftshader',
    ],
    headless: true,
  });
