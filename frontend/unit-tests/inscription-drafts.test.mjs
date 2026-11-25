import test from 'node:test';
import assert from 'node:assert/strict';
import { addPhotoDraft, fitPhotoReading } from '../lib/inscriptionDrafts.js';
import { prepareInscriptionDraft } from '../lib/recordDraft.js';
const draft = { content: 'D M', language: 'Latin', script: 'Latin', translation: '' };
const blank = { clientKey: 'empty', content: '', language: '', script: '', translation: '', serifsPresent: false, stopmarksPresent: false };

test('photo draft fills the untouched placeholder instead of leaving a required blank entry', () => {
  const result = addPhotoDraft([blank], draft, () => 'new');
  assert.equal(result.length, 1);
  assert.equal(result[0].clientKey, 'empty');
  assert.equal(result[0].content, 'D M');
  assert.equal(blank.content, '');
});
test('saved and partially edited inscriptions are preserved when a photo draft is added', () => {
  const existing = [{ ...blank, id: 'saved' }, { ...blank, clientKey: 'typed', language: 'Greek' }];
  const result = addPhotoDraft(existing, draft, () => 'new');
  assert.equal(result.length, 3);
  assert.deepEqual(result.slice(0, 2), existing);
  assert.equal(result[2].clientKey, 'new');
  assert.equal(result[2].id, undefined);
});
test('photo insertion respects the maximum without dropping any existing entry', () => {
  const existing = Array.from({ length: 30 }, (_, i) => ({ ...blank, clientKey: String(i) }));
  assert.equal(addPhotoDraft(existing, draft), existing);
});

test('researcher edits retain their exact case, marks and line breaks when added and prepared for saving', () => {
  const content = 'Α\u0323\nἈθήνησι · ש\u05c1';
  const [entry] = addPhotoDraft([blank], { ...draft, content });
  assert.equal(prepareInscriptionDraft(entry, true).content, content);
  assert.equal(prepareInscriptionDraft(entry, false).content, content);
});

test('oversize OCR drafts stop before splitting a marked or supplementary letter', () => {
  const prefix = 'Α'.repeat(9999);
  for (const character of ['α\u0323', '𐅀']) assert.equal(fitPhotoReading(prefix + character), prefix);
  assert.equal(fitPhotoReading(prefix + 'Vα\u0323'), prefix + 'V');
  assert.equal(fitPhotoReading('α\u0301'), 'α\u0301');
});
