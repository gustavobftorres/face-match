import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/lib/brand-colors.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const colors = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const siqui = { background: '#fcf9f2', surface: '#ffffff', text: '#211e1d', primary: '#e6511a', secondary: '#6d238e', accent: '#f7b519' };

test('hex validation requires a complete six-key palette', () => {
  assert.equal(colors.isHexColor('#A1B2C3'), true);
  assert.equal(colors.isHexColor('red'), false);
  assert.equal(colors.isHexColor('#abc'), false);
  assert.equal(colors.isCompleteBrandColors(siqui), true);
  assert.equal(colors.isCompleteBrandColors({ ...siqui, accent: '' }), false);
  assert.equal(colors.isCompleteBrandColors(null), false);
});

test('contrast math matches WCAG reference values', () => {
  assert.equal(Math.round(colors.contrastRatio('#000000', '#ffffff') * 10) / 10, 21);
  assert.equal(colors.contrastRatio('#777777', '#777777'), 1);
  assert.equal(colors.readableTextOn('#ffffff'), '#111111');
  assert.equal(colors.readableTextOn('#0b1020'), '#ffffff');
});

test('contrast issues flag unreadable text only', () => {
  assert.deepEqual(colors.brandContrastIssues(siqui), []);
  assert.equal(colors.brandContrastIssues({ ...siqui, text: '#f0ede6' }).length, 2);
  assert.equal(colors.brandContrastIssues({ ...siqui, surface: '#2a2a2a' }).length, 1);
});

test('mixing and motif derivation stay inside the brand palette', () => {
  assert.equal(colors.mixColors('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(colors.withAlpha('#211e1d', 0.1), 'rgba(33, 30, 29, 0.1)');
  const motif = colors.deriveMotifPalette(siqui);
  assert.equal(motif.length, 6);
  assert.equal(motif[0], siqui.accent);
  assert.equal(motif[3], siqui.primary);
  assert.ok(motif.every(colors.isHexColor));
});
