/* Prints the résumé with a browser already on the machine (Edge or Chrome), so Vamos needs no new dependency.
   VAMOS_BROWSER names one by path; otherwise the usual places are tried. The browser runs headless with a
   profile of its own in a temporary folder, so it never touches (or hands off to) the one you have open. */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Where Edge and Chrome live, by platform, in the order they are tried. */
export function candidates(env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): string[] {
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean) as string[];
    return roots.flatMap(r => [join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'), join(r, 'Chromium', 'Application', 'chrome.exe')]);
  }
  if (platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium'];
}

/** The browser to print with, or null when there is none. */
export function findBrowser(env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): string | null {
  if (env.VAMOS_BROWSER) return existsSync(env.VAMOS_BROWSER) ? env.VAMOS_BROWSER : null;
  return candidates(env, platform).find(p => { try { return statSync(p).isFile(); } catch { return false; } }) ?? null;
}

const run = (file: string, args: string[], ms: number) => new Promise<void>((ok, fail) =>
  execFile(file, args, { timeout: ms, windowsHide: true }, (e, _out, err) => e ? fail(new Error(`${e.message}${err ? `\n${String(err).trim().slice(-600)}` : ''}`)) : ok()));

/** Print an HTML file to PDF. Throws with the browser's own words when it fails. */
export async function printPdf(browser: string, html: string, pdf: string, ms = 90_000): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vamos-print-'));
  try {
    rmSync(pdf, { force: true });
    await run(browser, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      `--user-data-dir=${profile}`, '--no-pdf-header-footer', '--print-to-pdf-no-header', '--virtual-time-budget=8000',
      `--print-to-pdf=${pdf}`, pathToFileURL(html).href], ms);
    if (!existsSync(pdf) || readFileSync(pdf).subarray(0, 5).toString() !== '%PDF-') throw new Error(`${browser} ran but wrote no PDF`);
  } finally {
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it a moment; it is a temporary folder */ }
  }
}
