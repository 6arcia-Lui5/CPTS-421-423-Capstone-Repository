import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recordEpiDoc } from '../lib/epidoc.js';

const example = {
  id: 'sample', itemName: 'Teaching sample <A & B>', museumName: 'Example repository',
  museumNumber: 'S.1', dateCulturePeriod: 'First century BCE', dateStart: -100, dateEnd: -1,
  productionPlace: 'Production place', findspot: 'Findspot', bibliography: 'Source A & B',
  sourceUrl: 'https://example.org/object?id=1&part=2',
  inscriptions: [
    { content: 'Α\u0323\nἄ·\n[α] & <β>', language: 'Ancient Greek', script: 'Greek', translation: 'Sample & translation' },
    { content: 'D M\n\nVIXIT', language: 'Latin' },
  ],
};

test('record export reproduces the EpiDoc 9.8 validation fixture', async () => {
  const fixture = await readFile(new URL('./fixtures/epidoc-catalog.xml', import.meta.url), 'utf8');
  assert.equal(recordEpiDoc(example), fixture.replaceAll('\r\n', '\n'));
});

test('sparse records preserve unmapped language labels and omit unknown dates', () => {
  const result = recordEpiDoc({ id: 'sparse', itemName: 'Draft', inscriptions: [{ content: 'X', language: 'Unclassified' }] });
  assert.match(result, /<textLang mainLang="und">Unclassified<\/textLang>/);
  assert.match(result, /xml:lang="und"><ab/);
  assert.doesNotMatch(result, /origDate|type="translation"/);
  assert.match(result, /Repository not recorded/);
});

test('refuses illegal XML characters and empty inscriptions without changing source text', () => {
  assert.throws(() => recordEpiDoc({ ...example, inscriptions: [] }), /original text/);
  assert.throws(() => recordEpiDoc({ ...example, itemName: 'Bad\u0001title' }), /control characters/);
  assert.throws(() => recordEpiDoc({ ...example, inscriptions: [{ content: '\ud800' }] }), /control characters/);
});

test('preserves a source year zero as a custom date bound', () => {
  assert.match(recordEpiDoc({ ...example, dateStart: 0, dateEnd: 2 }), /notBefore-custom="0" notAfter="0002"/);
});

test('carries EDH rights, source editor and edition link without interpreting catalog slashes', () => {
  const result = recordEpiDoc({ ...example, sourceProvider: 'edh', sourceProvenance: {
    credit: 'Epigraphic Database Heidelberg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    editor: 'Editor A & B', epidocUrl: 'https://edh.ub.uni-heidelberg.de/edh/inschrift/HD000001/xml',
  }, inscriptions: [{ content: 'A / B\nC', language: 'Latin' }] });
  assert.match(result, /<resp>Editor of the Heidelberg source edition<\/resp><name>Editor A &amp; B<\/name>/);
  assert.match(result, /<availability>.*Epigraphic Database Heidelberg.*<licence target="https:\/\/creativecommons.org\/licenses\/by-sa\/4.0\/">CC BY-SA 4.0/);
  assert.match(result, /HD000001\/xml">Heidelberg source EpiDoc edition/);
  assert.match(result, /<lb n="1"\/>A \/ B<lb n="2"\/>C/);
});
