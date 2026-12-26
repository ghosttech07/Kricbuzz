// The browser code as one text, for the tests that read it: the start file and the pages that load later.
import { readFileSync } from 'node:fs';
export const clientCode = ['app.js', 'pages/shared.js', 'pages/account.js', 'pages/cricket.js', 'pages/match.js'].map((f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')).join('\n');
