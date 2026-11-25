const test = require('node:test');
const assert = require('node:assert/strict');
const { currentSource } = require('../dist/research/currentSource');

test('live comparison uses the published object identity and returns mapped fields and provenance', async () => {
    const result = await currentSource('edh', '18', async url => {
        assert.match(url, /\/HD000018\/json$/);
        return Response.json({ items: [{ id: 'HD000018', type_of_inscription: 'Votive inscription', diplomatic_text: 'I O M\nSACRVM' }] });
    });
    assert.equal(result.data.inscriptions[0].content, 'I O M\nSACRVM');
    assert.equal(result.source.objectId, 'HD000018');
    assert.ok(Date.parse(result.source.retrievedAt));
    assert.match(result.source.url, /HD000018$/);
});

test('unsupported saved identities avoid lookup, and upstream failures never appear as empty facts', async () => {
    let calls = 0;
    const fetcher = async () => { calls++; return new Response(null, { status: 404 }); };
    await assert.rejects(currentSource('spreadsheet', '123', fetcher), { status: 422 });
    await assert.rejects(currentSource('edh', null, fetcher), { status: 422 });
    assert.equal(calls, 0);
    await assert.rejects(currentSource('edh', '18', fetcher), { status: 502 });
    assert.equal(calls, 1);
    await assert.rejects(currentSource('edh', '18', async () => Response.json({ items: [{ id: 'HD000019' }] })), { status: 502 });
});
