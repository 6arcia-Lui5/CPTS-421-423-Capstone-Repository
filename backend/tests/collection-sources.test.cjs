const { test } = require('node:test');
const assert = require('node:assert/strict');
const { museumRows } = require('../dist/research/sources');
const { searchMuseums } = require('../dist/research/discovery');
const { discoveryInput } = require('../dist/research/discoveries');

test('Met geography role separates a place of manufacture, documented excavation and ambiguous geography', async () => {
  const museum = { objectID: 1, title: 'Cartouche', country: 'Egypt', region: 'Upper Egypt', locale: 'Tomb WV 22' };
  const rowFor = async fields => (await museumRows('met', ['1'], async () => Response.json({ ...museum, ...fields })))[0];
  const excavated = await rowFor({ geographyType: 'From', excavation: 'Documented excavation, 1915' });
  assert.match(excavated.data.findspot, /Tomb WV 22/);
  assert.equal(excavated.source.findspotCountry, 'Egypt');
  assert.equal(excavated.data.productionPlace, null);
  const from = await rowFor({ geographyType: 'From' });
  assert.equal(from.data.productionPlace, null);
  assert.equal(from.data.findspot, undefined);
  assert.equal(from.source.geography.country, 'Egypt');
  assert.equal((await rowFor({ geographyType: 'Made in' })).data.productionPlace, 'Upper Egypt, Egypt');
  assert.equal((await rowFor({ geographyType: 'Attributed to' })).data.productionPlace, 'Upper Egypt, Egypt');
  const found = await rowFor({ geographyType: 'Found', city: 'Saqqara' });
  assert.equal(found.data.findspot, 'Tomb WV 22, Saqqara, Upper Egypt, Egypt');
  assert.equal(found.data.productionPlace, null);
  const hedged = await rowFor({ geographyType: 'Probably made in' });
  assert.equal(hedged.data.productionPlace, null);
  assert.equal(hedged.source.geography.role, 'Probably made in');
});

test('Cleveland uses a recognized leading place from its culture statement and keeps the full statement', async () => {
  const object = { id: 94122, title: 'Stela', accession_number: '1914.1', culture: ['Egypt, Third Intermediate (1069–715 BCE), Dynasty 22'] };
  const rowFor = async fields => (await museumRows('cleveland', ['94122'], async () => Response.json({ data: { ...object, ...fields } })))[0];
  const row = await rowFor({});
  assert.equal(row.data.productionPlace, 'Egypt');
  assert.deepEqual(row.source.culture, object.culture);
  for (const culture of [['Korea, Goryeo dynasty (918–1392)'], ['Roman'], [], undefined]) {
    assert.equal((await rowFor({ culture })).data.productionPlace, null);
  }
});

test('Heidelberg research list identity accepts shorthand and validates IDs before lookup', () => {
  assert.deepEqual(discoveryInput({ sourceProvider: 'edh', objectIds: ['18', 'hd18', 'HD000018'] }).ids, ['HD000018']);
  for (const objectId of ['HD000000', '1234567', 'XX000001', '../HD000018']) {
    assert.throws(() => discoveryInput({ sourceProvider: 'edh', objectIds: [objectId] }));
  }
  assert.throws(() => discoveryInput({ sourceProvider: 'chicago', objectIds: ['HD000018'] }));
});

test('Heidelberg search and detail retain the diplomatic reading and source edition separately', async () => {
  const object = { id: 'HD000001', type_of_inscription: 'epitaph', diplomatic_text: 'Α\u0313 / D M', transcription: 'Ἀ / D(is) M(anibus)',
    findspot_ancient: 'Cumae', country: 'Italy', province_label: 'Latium et Campania (Regio I)',
    not_before: '130', not_after: '71', responsible_individual: 'Editor', language: 'L' };
  const search = await searchMuseums('edh', 'votum', async raw => {
    const url = new URL(raw);
    assert.equal(url.searchParams.get('atext1'), 'votum');
    assert.equal(url.searchParams.get('offset'), '25');
    return Response.json({ items: [object], total: 26 });
  }, { page: 2 });
  assert.equal(search.items[0].objectId, object.id);
  assert.equal(search.hasNext, false);
  const [row] = await museumRows('edh', ['1'], async url => {
    assert.match(url, /HD000001\/json$/);
    return Response.json({ items: [object] });
  });
  assert.deepEqual(row.errors, []);
  assert.equal(row.data.dateStart, 71);
  assert.equal(row.data.dateEnd, 130);
  assert.equal(row.data.inscriptions[0].content, object.diplomatic_text);
  assert.equal(row.source.edition, object.transcription);
  assert.equal(row.source.findspotCountry, 'Italy');
  assert.equal(row.source.romanProvince, object.province_label);
  assert.equal(row.source.license, 'CC BY-SA 4.0');
  assert.match(row.source.epidocUrl, /HD000001\/xml$/);
  const [partial] = await museumRows('edh', ['1'], async () => Response.json({ items: [{...object, not_after: null, diplomatic_text: null}] }));
  assert.equal(partial.data.dateStart, null);
  assert.equal(partial.data.inscriptions, undefined);
  assert.equal(partial.source.dateAsSupplied.not_before, '130');
});

test('Chicago uses a matching query and preserves attribution and editorial notes through preview', async () => {
  const object = { id: 112, title: 'Signet ring', artist_display: 'Attributed to a workshop', artist_title: 'Workshop', artist_id: 17,
    artist_titles: ['Workshop', 'Artist'], artist_ids: [14, 17], main_reference_number: '1970.11',
    inscriptions: 'Translation: a name', image_id: '434a94cb-272e-06a0-5b4f-ba00a49c636d', is_public_domain: false };
  const search = await searchMuseums('chicago', 'ring', async raw => {
    const params = JSON.parse(new URL(raw).searchParams.get('params'));
    assert.equal(params.query.multi_match.query, 'ring');
    assert.equal(params.from, 25);
    return Response.json({ pagination: { total: 26 }, data: [object] });
  }, { page: 2 });
  assert.equal(search.items.length, 1);
  assert.equal(search.items[0].imageSourceUrl, null);
  const [row] = await museumRows('chicago', ['112'], async () => Response.json({ data: object }));
  assert.equal(row.data.inscriptions, undefined);
  assert.equal(row.source.inscriptionNote, object.inscriptions);
  assert.deepEqual(row.source.attribution, { display: object.artist_display, primaryName: object.artist_title, primaryId: 17, names: object.artist_titles, ids: object.artist_ids });
  assert.equal(row.data.museumNumber, object.main_reference_number);
  const [mismatch] = await museumRows('chicago', ['113'], async () => Response.json({ data: object }));
  assert.match(mismatch.errors[0], /did not match/);
});

test('Minneapolis supports paginated search and keeps rights and inscription notes with the object', async () => {
  const object = { id: 109279, title: 'Drawing with an inscription', medium: 'Pen and ink', dated: '17th century',
    accession_number: '2010.47.5', rights_type: 'Public Domain', public_access: 1, image: 'valid',
    Cache_Location: '109000\\200\\70\\109279', Primary_RenditionNumber: 'mia_2016540.jpg', inscription: 'Inscription on the mount' };
  const result = await searchMuseums('mia', 'coin', async raw => {
    const url = new URL(raw);
    assert.equal(url.origin + url.pathname, 'https://search.artsmia.org/coin');
    assert.equal(url.searchParams.get('from'), '25');
    assert.equal(url.searchParams.get('size'), '25');
    return Response.json({ hits: { total: { value: 26, relation: 'eq' }, hits: [{ _id: '109279', _source: object }] } });
  }, { page: 2 });
  assert.equal(result.requests, 1);
  assert.equal(result.hasNext, false);
  assert.equal(result.items[0].imageSourceUrl, 'https://img.artsmia.org/web_objects_cache/109000/200/70/109279/mia_2016540_400.jpg');
  const [row] = await museumRows('mia', ['0109279'], async url => {
    assert.equal(url, 'https://search.artsmia.org/id/109279');
    return Response.json(object);
  });
  assert.equal(row.data.museumNumber, object.accession_number);
  assert.equal(row.data.materials, object.medium);
  assert.equal(row.data.productionPlace, null);
  const [withCountry] = await museumRows('mia', ['109279'], async () => Response.json({ ...object, country: 'Greece' }));
  assert.equal(withCountry.data.productionPlace, 'Greece');
  assert.equal(row.data.dateStart, null);
  assert.equal(row.source.inscriptionNote, object.inscription);
  assert.equal(row.data.inscriptions, undefined);
  for (const changed of [{ rights_type: 'In Copyright' }, { Cache_Location: '../elsewhere' }]) {
    const [restricted] = await museumRows('mia', ['109279'], async () => Response.json({ ...object, ...changed }));
    assert.equal(restricted.data.imageSourceUrl, null);
    assert.deepEqual(restricted.errors, []);
  }
});

test('SMK case-sensitive object numbers, search, dates and source notes survive normalization', async () => {
  const id = 'KKSgb15513 verso';
  assert.deepEqual(discoveryInput({ sourceProvider: 'smk', objectIds: [id, id, 'KKSgb22167/8'] }).ids, [id, 'KKSgb22167/8']);
  for (const invalid of ['../KMS1', 'KMS1,2', 'KMS1?lang=da', 'a'.repeat(101)]) {
    assert.throws(() => discoveryInput({ sourceProvider: 'smk', objectIds: [invalid] }));
  }
  const object = { object_number: id, titles: [{ title: 'Study' }], materials: ['Paper'], inscriptions: [{ type: 'signature', content: 'Initials on reverse' }],
    production_date: [{ start: '1953-01-01T00:00:00.000Z', end: '1953-12-31T00:00:00.000Z', period: '1953' }],
    image_thumbnail: 'https://api.smk.dk/api/v1/thumbnail/28359b97-0b9f-4e52-8d7d-474d911c7754.jpg', has_image: true, public_domain: true };
  const result = await searchMuseums('smk', 'medal', async raw => {
    const url = new URL(raw);
    assert.equal(url.origin + url.pathname, 'https://api.smk.dk/api/v1/art/search/');
    assert.deepEqual(['keys', 'lang', 'offset', 'rows'].map(k => url.searchParams.get(k)), ['medal', 'en', '25', '25']);
    return Response.json({ found: 27, items: [object, { object_number: '../invalid' }] });
  }, { page: 2 });
  assert.equal(result.items.length, 1);
  assert.equal(result.partial, true);
  assert.equal(result.items[0].sourceUrl, 'https://open.smk.dk/artwork/image/KKSgb15513%20verso');
  const [row] = await museumRows('smk', [id], async raw => {
    const url = new URL(raw);
    assert.equal(url.origin + url.pathname, 'https://api.smk.dk/api/v1/art');
    assert.equal(url.searchParams.get('object_number'), id);
    return Response.json({ items: [object] });
  });
  assert.deepEqual(row.errors, []);
  assert.deepEqual([row.data.dateStart, row.data.dateEnd, row.data.dateCulturePeriod], [1953, 1953, '1953']);
  assert.deepEqual(row.source.inscriptionNotes, object.inscriptions);
  assert.equal(row.data.inscriptions, undefined);
  assert.equal(row.data.imageSourceUrl, object.image_thumbnail);
  for (const changed of [{ public_domain: false }, { image_thumbnail: 'https://unrelated.example/image' }]) {
    const [restricted] = await museumRows('smk', [id], async () => Response.json({ items: [{ ...object, ...changed }] }));
    assert.equal(restricted.data.imageSourceUrl, null);
  }
  const [mismatch] = await museumRows('smk', [id.toLowerCase()], async () => Response.json({ items: [object] }));
  assert.match(mismatch.errors[0], /ID did not match/);
});

test('I.Sicily known-ID previews retain the primary original-script edition with editorial markup', async () => {
  const xml = `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc>
    <titleStmt><title>Test dedication</title><editor>Test Editor</editor></titleStmt>
    <publicationStmt><idno type="filename">ISic000612</idno><availability><licence target="http://creativecommons.org/licenses/by/4.0/"/></availability></publicationStmt>
    <sourceDesc><msDesc><msIdentifier><repository role="museum">Test Museum</repository><idno type="inventory">M1</idno></msIdentifier>
    <physDesc><objectDesc><supportDesc><support><objectType>base</objectType><material>marble</material></support></supportDesc></objectDesc></physDesc>
    <history><origin><origDate notBefore-custom="-0200" notAfter-custom="-0001">2nd or 1st century BCE</origDate>
    <origPlace><region>Sicilia</region> <placeName type="ancient" ref="http://pleiades.stoa.org/places/462527">Tyndaris</placeName>
    <placeName type="modern" ref="http://sws.geonames.org/10282151">Tindari</placeName> <geo>38.14227, 15.04385</geo></origPlace></origin></history></msDesc></sourceDesc>
    </fileDesc></teiHeader><text><body><div type="edition" subtype="primary" xml:lang="grc"><ab><lb n="1"/>θεοῖς <supplied reason="lost">πᾶσι</supplied></ab></div>
    <div type="edition" subtype="simple-lemmatized"><ab>OTHER EDITION</ab></div><div type="translation"><p>TRANSLATION</p></div></body></text></TEI>`;
  assert.deepEqual(discoveryInput({ sourceProvider: 'isicily', objectIds: ['612', 'isic612', 'ISic000612'] }).ids, ['ISic000612']);
  await assert.rejects(searchMuseums('isicily', 'Greek', () => assert.fail('ID-only source issued a keyword request')), /object ID/);
  await assert.rejects(museumRows('isicily', ['../ISic000612'], () => assert.fail('invalid ID reached upstream')), /object IDs/);
  const [row] = await museumRows('isicily', ['612'], async (url, opts) => {
    assert.equal(url, 'https://raw.githubusercontent.com/ISicily/ISicily/master/inscriptions/ISic000612.xml');
    assert.equal(opts.redirect, 'error');
    return new Response(xml);
  });
  assert.deepEqual(row.errors, []);
  assert.equal(row.source.languageCode, 'grc');
  assert.match(row.source.editionXml, /θεοῖς <supplied reason="lost">πᾶσι<\/supplied>/);
  assert.doesNotMatch(row.source.editionXml, /TRANSLATION|OTHER EDITION/);
  assert.equal(row.source.credit, 'I.Sicily, Test Editor');
  assert.equal(row.source.license, 'CC BY 4.0');
  assert.deepEqual([row.data.dateStart, row.data.dateEnd, row.data.materials, row.data.museumNumber], [-200, -1, 'marble', 'M1']);
  assert.equal(row.data.productionPlace, 'Tyndaris (Tindari), Sicilia');
  assert.deepEqual(row.source.origPlace, { ancient: 'Tyndaris', ancientRef: 'http://pleiades.stoa.org/places/462527', modern: 'Tindari',
    modernRef: 'http://sws.geonames.org/10282151', region: 'Sicilia', coordinates: [38.14227, 15.04385] });
  const [unplaced] = await museumRows('isicily', ['612'], async () => new Response(xml.replace(/<origPlace>[\s\S]*<\/origPlace>/, '')));
  assert.equal(unplaced.data.productionPlace, null);
  assert.equal(unplaced.source.origPlace, null);
  assert.equal(row.data.inscriptions, undefined);
  for (const [invalid, error] of [
    [xml.replace('ISic000612','ISic000111'), /ID did not match/],
    ['<!DOCTYPE TEI>' + xml, /Unsupported/],
    [xml.replace('Test Editor', '&unresolved;'), /Invalid I.Sicily XML/],
    [xml.replace('licenses/by/4.0','licenses/by-nc/4.0'), /licence/],
    [xml + ' '.repeat(262144), /too large/],
  ]) {
    const [bad] = await museumRows('isicily', ['612'], async () => new Response(invalid));
    assert.match(bad.errors[0], error);
  }
});
