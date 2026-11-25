const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const sharp = require('sharp');
const { registerChicagoPhotos } = require('../dist/research/chicagoPhotos');
const imageId = '939f8e2a-3ddd-eeb3-c733-c1fab69b7ad2';
const objectId = '113568';
const valid = { id: Number(objectId), image_id: imageId, is_public_domain: true };
const path = '/source-images/chicago/' + objectId;

async function open(t, fetcher) {
    const app = express();
    registerChicagoPhotos(app, fetcher);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({error:error.message}));
    const server = await new Promise(resolve => {
        const handle = app.listen(0, '127.0.0.1', () => resolve(handle));
    });
    t.after(() => new Promise(resolve => server.close(resolve)));
    return 'http://127.0.0.1:' + server.address().port;
}

test('Chicago photo route validates the exact public object, coalesces concurrent requests and serves the verified JPEG', async t => {
    const jpeg = await sharp({create:{width:20,height:20,channels:3,background:'red'}}).jpeg().toBuffer();
    const calls = [];
    const base = await open(t, async (url, options) => {
        calls.push(url);
        assert.equal(options.redirect, 'error');
        assert.equal(options.headers['AIC-User-Agent'], 'Handheld Words research catalog');
        if (url === 'https://api.artic.edu/api/v1/artworks/113568?fields=id,image_id,is_public_domain') return Response.json({data:valid});
        assert.equal(url, 'https://www.artic.edu/iiif/2/' + imageId + '/full/843,/0/default.jpg');
        assert.equal(options.headers.Accept, 'image/jpeg');
        return new Response(jpeg, {headers:{'content-type':'image/jpeg'}});
    });
    const replies = await Promise.all([base + path, base + path + '?imageId=' + imageId].map(url => fetch(url)));
    for (const response of replies) {
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'image/jpeg');
        assert.match(response.headers.get('cache-control'), /private/);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), jpeg);
    }
    assert.equal((await fetch(base + path + '?imageId=00000000-0000-0000-0000-000000000000')).status, 404);
    assert.equal((await fetch(base + path + '?imageId=bogus')).status, 400);
    assert.equal((await fetch(base + '/source-images/chicago/0')).status, 400);
    assert.equal(calls.length, 2);
});

test('Chicago photo route declines unavailable images and mismatched object metadata before requesting image bytes', async t => {
    for (const [data, status] of [[{...valid, is_public_domain:false},404],[{...valid,image_id:null},404],[{...valid,id:42},502]]) {
        let calls = 0;
        const base = await open(t, async () => { calls++; return Response.json({data}); });
        assert.equal((await fetch(base + path)).status, status);
        assert.equal(calls, 1);
    }
});

test('Chicago photo route rejects non-images, truncated JPEGs and oversized streams', async t => {
    const jpeg = await sharp({create:{width:30,height:30,channels:3,background:'blue'}}).jpeg().toBuffer();
    for (const response of [
        new Response('wrong media', {headers:{'content-type':'text/html'}}),
        new Response(jpeg.subarray(0,150), {headers:{'content-type':'image/jpeg'}}),
        new Response(Buffer.alloc(2 * 1024 * 1024 + 1), {headers:{'content-type':'image/jpeg'}})
    ]) {
        const base = await open(t, async url => url.includes('api.artic.edu') ? Response.json({data:valid}) : response);
        assert.equal((await fetch(base + path)).status, 502);
    }
});
