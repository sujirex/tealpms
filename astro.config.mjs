// @ts-check
import { defineConfig } from 'astro/config';

// TealPMS: static Astro build on Cloudflare Pages, served at tealpms.sujikumar.com.
export default defineConfig({
  site: 'https://tealpms.sujikumar.com',
  output: 'static',
  outDir: './dist',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  trailingSlash: 'ignore',
});
