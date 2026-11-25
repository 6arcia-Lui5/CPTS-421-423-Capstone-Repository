# Museum keyword discovery

The integrated application adds keyword search to **Discoveries** and **Import**, under **Search external collections**, for the Met, Cleveland, the Art Institute of Chicago, the Epigraphic Database Heidelberg, the Minneapolis Institute of Art and SMK (National Gallery of Denmark). Select a source, enter a term, inspect and select objects, then choose **Add selected to research list**. Use Discoveries to Keep, Dismiss, or Undo the last decision. **Preview selected** remains a separate secondary action; the existing saved-import preview requires explicit confirmation before importing catalog records. The object-ID form also accepts I.Sicily inscriptions such as ISic000612. Spreadsheet imports are available on the Import page.

Search is `GET /api/research/discovery/search?provider=met|cleveland|chicago|edh|mia|smk&q=coin%20pendant&page=1`, behind the existing approved-account gate. It writes no database rows. Responses have `provider`, `input`, `queries`, `items`, `partial`, `warnings`, `limits`, `requests`, `page`, `pageSize`, `totalPages`, and `hasNext`. Each compact item includes provider/object identity, title, museum, thumbnail URL, source URL, retrieval timestamp, matching query variants, and `researchList`. That field is null for an unsaved object or `{id,decision,revision,previousDecision}` for this user's saved candidate. One owner/provider-filtered database read covers at most the 25 displayed IDs; another user's saved decisions are never included. Source matching means the museum returned the object; it is not a scholarly relevance judgment or an exact-text match claim.

## I.Sicily editions by ID

Enter **ISic000612** or **612** to retrieve an individual EpiDoc XML file from the official I.Sicily repository. The draft retains the edition title, editor credit, source identity, and any published museum inventory, material, object type and dating. In Original source facts, `editionXml` preserves the primary scholarly edition, including Greek or Latin letters, lines, supplied text and abbreviation markup. `languageCode` records the edition's declared language. Researchers can review the source before entering a literal transcription. Saving an edition creates no catalog inscription or ML input. [I.Sicily source repository](https://github.com/ISicily/ISicily) and [reuse and attribution](https://isicily.org/how-to/)

The importer accepts official records declaring CC BY 4.0 and checks the identifier inside the XML. Requests are restricted to the repository's inscription directory. XML responses are bounded to 256 KiB and primary edition fragments to 48 KiB. Apply migration **006_isicily_source.sql** for the personal research list. The six other providers offer keyword search.

A live check of the Greek record ISic000612 retained two restored passages in the EpiDoc source and its museum inventory ME 20219. The Latin record ISic000312 retained abbreviation expansions and inventory 1335. Both cite Jonathan Prag as editor and carry CC BY 4.0. [Greek edition](https://sicily.classics.ox.ac.uk/inscription/ISic000612) and [Latin edition](https://sicily.classics.ox.ac.uk/inscription/ISic000312)

## Minneapolis and SMK

Minneapolis (`mia`) searches collection metadata, including descriptive and inscription notes. Look up an object by its numeric Mia ID. Drafts retain the accession number, medium, dimensions, published date label and source link. The museum's descriptions of inscriptions, signatures and marks stay in Original source facts for scholarly review. Verified public-domain image links use the museum's 400-pixel image. [Minneapolis search API](https://github.com/artsmia/collection-elasticsearch) · [Mia collection data and licensing](https://github.com/artsmia/collection)

SMK (`smk`) uses the National Gallery of Denmark's object numbers, including case, spaces and slash suffixes. Examples include **KMS6086**, **KKSgb15513 verso** and **KKSgb22167/8**. Separate multiple numbers with a comma, semicolon or newline. SMK supplies titles, object types, dimensions, material, techniques and production dates as available. Requests use English, and source-language text is retained when supplied. Inscription annotations and image rights are preserved in Original source facts. Public-domain records can include an SMK thumbnail. [SMK API](https://api.smk.dk/api/v1/docs/) · [SMK Open dataset](https://sprogteknologi.dk/dataset/smk-open)

Apply migration **005_mia_smk_sources.sql** through the research migration runner to save research-list candidates from either provider. No API keys are required. Both services provide enough search metadata for a single request per keyword variant. Selecting a result for preview retrieves its full record.

On November 18, 2026, local read-only searches returned 25 items on each of the first two pages of **coin** at Minneapolis (100 reported matches) and **medal** at SMK (434). The two pages within each source had no common IDs in this run. The first three detail lookups from each source succeeded. Broad keyword matches include a Minneapolis skirt attributed to a Coin Yao artist. The SMK search returned a bronze medal dated 1953 with a published signature note. These checks measure retrieval and mapping. Relevance for a particular research question requires review. [Minneapolis skirt](https://collections.artsmia.org/art/90775) · [SMK medal](https://open.smk.dk/artwork/image/KMS6086)

## Chicago and Heidelberg

Chicago matches the search against titles, artist names, media and inscription notes. Drafts retain accession numbers, date intervals, origin and the museum's published attribution. Preserve the displayed wording when citing a workshop or an uncertain attribution. The museum's inscription note can contain translations and curatorial commentary. It is stored as an editorial note. The importer links a photograph when the museum marks it public domain. The artwork metadata fields used by this importer are CC0. [Art Institute of Chicago API](https://api.artic.edu/docs/)

Heidelberg searches words in the inscription, for example **votum**. Enter an object ID as **HD000018** or **18**. The catalog retains the source's diplomatic text with its case, accents and line separators. The editor's expanded text, editor credit, dating endpoints, findspot, edition and EpiDoc XML links remain in the source facts. The API can label the earlier endpoint `not_after`. With both endpoints available the importer orders them chronologically. With one endpoint it preserves the supplied value for review. HD000001, for example, is dated 71 to 130 CE in the published edition. Data reuse is under CC BY-SA 4.0. [Heidelberg API](https://edh.ub.uni-heidelberg.de/data/api) · [Published edition](https://edh.ub.uni-heidelberg.de/edh/inschrift/HD000001) · [Reuse terms](https://edh.ub.uni-heidelberg.de/data/download)

Apply migration **004_collection_sources.sql** after 001–003 to save new research-list candidates from both sources. It widens the existing provider and ID constraints and retains earlier rows. An application rollback can retain the migration. Import commits create pending drafts owned by the signed-in researcher. The completed import links to catalog results filtered by source.

## Working from a saved collection or catalog record

Open one of your collections and choose **Import into this collection**, or choose a **New import destination** on Import or Discoveries. The saved preview shows the destination before confirmation. Each new draft is added to the catalog and, if selected, to that collection. For an object already in the catalog, select the existing record in Search and use **Add selected to collection**.

Open a source-backed record from a collection or catalog search. Under **Review and source history**, **Compare with current source** retrieves the institution's current record by its stored identifier. The table shows the saved and current titles, accession numbers, dates, locations, materials, dimensions, and readings where supplied. The retrieval time and source link accompany the comparison. Reviewing these values is read-only.


In a read-only check on November 18, 2026, the shared catalog had four approved records. All four had source IDs, and all four current provider responses matched their saved IDs and titles. None had a saved inscription to evaluate with the text model. These counts cover approved records only.

In a signed-in browser against a disposable PostgreSQL schema, Mia 109279 went directly into a study collection and SMK KMS6086 went into the catalog alone. After editing each draft's title, the comparison showed the local title alongside the museum's title and preserved the revision. Repeat previews identified both duplicates. The same browser workflow kept I.Sicily ISic000612 in the research list and imported its Greek edition into a collection with the restoration markup intact. A separate Heidelberg HD000018 draft returned three cited ML parallels. The runner removed the test schema after readback.

To repeat these live browser checks with the configured development accounts, start the local ML service and run the commands in `backend` with its normal database connection available.

```powershell
$env:E2E_RESEARCH = '1'
$env:E2E_LIVE_MUSEUMS = '1'
$env:E2E_ML = '1'
$env:ML_SERVICE_URL = 'http://127.0.0.1:8001'
npm.cmd run test:workflow -- research-catalog.spec.mjs -g "live museum records|live I.Sicily edition|live Heidelberg import"
```

## Query rules

Terms are at most 80 characters and four words. Two-word terms also try reversed word order; multiword terms try hyphenated and spaced forms. `jewelry` and `jewellery` are linked. Unicode letters are accepted, so users can enter museum terms in other languages directly. This feature does not provide automatic translation or claim a reviewed multilingual glossary.

Supported roots expand to the finite lists in `backend/src/research/discovery.ts`: `blunder*`, `erro*`, `forg*`, `garble*`, `imitate*`, `nonsens*`, `pseudo*`, `mistake*`. Other roots are rejected. `fake` is an ordinary term. These developer-reviewed defaults are open for Holly's review; they are not claimed exhaustive or client-approved. No raw asterisk is sent upstream. General spelling correction and all possible word permutations are not included.

## Request and cost limits

Each page makes at most eight keyword queries and displays up to 25 unique objects. Each variant receives floor(25 / number of variants) matches, so the combined page never drops a fetched candidate to meet the display cap. Previous/Next advances each variant by that slice size. Duplicate identities merge on a page and may reappear across pages. Selection resets on page changes. The application caps each variant at 10,000 results (also the Met API limit); use narrower terms beyond that. Dropped details, failed queries, and deadline exhaustion are disclosed. No recall or precision improvement has been established.

Met uses `/public/collection/v1.1/search` with `offset` and `limit`, then fetches at most 25 distinct object-detail records. Cleveland uses `/api/artworks/` with `skip`, `limit`, and a small `fields` projection. There are at most **33 upstream requests per page**, **two concurrent requests**, an **18-second overall deadline**, and existing **8-second/1-MiB upstream response limits**. The last page at the 10,000-result cap uses a reduced limit. Successful queries remain available when other queries fail. Hosting must allow the deadline plus authentication/response overhead.

Keyword discovery makes read-only metadata requests. I.Sicily ID lookup uses the pinned `@xmldom/xmldom` XML parser. Thumbnail URLs load from the existing museum image hosts. Repeated user searches repeat requests; there is no cross-request cache or global rate limiter. Existing approved-account checks remain in force. The integrated personal-decision lookup requires migration **003_discovery_decisions.sql** alongside 001 and 002. It introduces no further schema beyond the [discovery queue](feature-discovery-decisions.md).

Search results and query matches live only in the current page's memory and are lost on reload. **Add selected to research list** sends only provider and validated source IDs to the trusted existing candidate API; it waits for account synchronization, refetches current source summaries, and creates Not reviewed candidates without importing or auto-Keeping them. Repeated adds retain existing decisions and revisions. Saved results display **In research list**, **Kept**, or **Dismissed earlier**, with a link to review the decision. Saving has its own explicit request: at most 25 selected object requests under the adapter's two-request concurrency and 24-second retrieval deadline, with partial errors shown. Candidate storage remains capped at 1,000/user and 8 KiB of source text/candidate; no query-response archives or photographs are added.

Previewing selected results separately refetches current source facts through the existing importer and stores its normal preview job (30-day retention). Only a later explicit import creates catalog artifacts. Keep, Dismiss, and Undo never delete or modify catalog records. Museum-sourced multilingual expansion is available for saved catalog search; this external discovery endpoint still accepts directly entered terms without automatic translation.

## Live collection trial (November 18, 2026)

An approved contributor signed in to an isolated review catalog. Four searches selected 14 objects. Each batch went through the research list, preview, explicit import and owner readback. A second preview flagged every imported ID as a duplicate. The shared catalog record count was unchanged.

| Search | Drafts | Published source examples |
| --- | ---: | --- |
| Chicago, signet ring | 2 | [Bruges signet ring](https://www.artic.edu/artworks/229963), [Brahmi-inscribed signet ring](https://www.artic.edu/artworks/144841) |
| Chicago, coin | 4 | [Coin portraying Mariniana](https://www.artic.edu/artworks/10062) |
| Heidelberg, votum | 6 | [Votive inscription at Refojos de Lima](https://edh.ub.uni-heidelberg.de/edh/inschrift/HD000018) |
| Chicago, Pisanello | 2 | [Bowcase and Quiver of Arrows](https://www.artic.edu/artworks/113569), [Portrait sketches](https://www.artic.edu/artworks/113568) |

All 14 drafts retained date bounds, source identity and a reported origin or findspot. Thirteen contained material. All six Heidelberg drafts retained a diplomatic reading and the edited text. Six of eight Chicago records supplied an attribution, including cultural attributions such as “Roman.” The Pisanello pair shared museum artist ID 42218. Five Chicago records supplied an inscription note, including a translation on object 144841. The museum's public-domain IIIF link for 229963 returned HTTP 403 during this trial. The original record link remained available.

These counts describe the selected records. In a read-only control, Chicago's plain `q` search returned 133,286 results for both **signet ring** and **zzzxxqqy**. The structured query used in the application returned two and zero respectively. Broader recall and usability still require researcher evaluation.

## Historical evidence and limitations (November 4, 2026)

Official documentation checked: [Met API](https://metmuseum.github.io/) and [Cleveland API](https://openaccess-api.clevelandart.org/). Met documentation identifies the new paginated v1.1 search endpoint and the October 1 retirement of the old search endpoint. Existing `/v1/objects/{id}` lookups remain documented. Neither documentation establishes reliable raw wildcard semantics.

Live read-only Node requests verified Met v1.1 `coin pendant` (HTTP 200, 120 reported matches). A full feature search returned 12 objects, four query variants, 16 upstream requests and a limited-sample warning in approximately 1.54 seconds. Example: object `465540`, **Coin/Pendant**, with a museum thumbnail and source record link. This is one connectivity smoke test, not a performance benchmark or accuracy evaluation.

Cleveland's first small request timed out at eight seconds. One subsequent feature search also had four timed-out query requests, returned zero objects after about 16 seconds, and disclosed incomplete results. No additional live retry was attempted. Cleveland success normalization/pagination is fixture-tested against its documented response shape; live success from this environment remains unverified. Do not interpret those failures as evidence that the museum contains no matches.

Original standalone-branch verification: both builds, frontend lint, 48 frontend unit tests and 135 backend tests passed; one existing PostgreSQL-dependent test was skipped. Seven new backend tests covered explicit variants, finite roots, cold repeated request budgets, per-query overflow, maximum concurrency, identity/provenance deduplication, no results, partial errors, cancellation/deadline, unsafe/malformed upstream data, account denial, repeated/unknown query rejection, and search-selected IDs entering the existing preview with zero artifact writes.

Integration verification on November 4: both builds and frontend lint passed; 144 backend tests and 54 frontend unit tests passed, with two opt-in database suites skipped in the default backend command. The dedicated real-PostgreSQL discovery suite separately passed **11 tests with none skipped**, using controlled museum responses and a uniquely generated disposable schema. Its new bridge scenario searches an unsaved object, adds the selected source identity, Keeps it, and observes the saved state on rediscovery. It also checks Dismissed state after a new server/pool, per-user decision isolation, repeated Add preserving the revision, Undo restoring Keep, and unchanged catalog-record counts. A focused unit test bounds annotation to one parameterized 12-ID owner/provider lookup; HTTP coverage checks remembered state and informative 503 when migration 003 is missing. Disposable schema removal is verified. These checks establish software behavior, not museum availability or research quality. Independent rendered desktop/mobile checks are owned by the parent development turn and are recorded separately.

## Run and review

Use the normal local setup in README. Run `npm run build --prefix backend`, `npm test --prefix backend`, `npm run build --prefix frontend`, `npm run lint --prefix frontend`, and `npm run test:unit --prefix frontend` (use `npm.cmd` on Windows if needed). Focused checks: `node --test backend/tests/museum-discovery.test.cjs` after backend build.

Sign in with an approved account, open Import, search `coin pendant`, expand Details and Queries tried, select an object, and create a preview. Verify that no artifact is created until the existing import confirmation is used. Check cancellation, an empty query result, a source error, narrower searches after a limited sample, and both museum choices. Retain existing import tests when changing this feature. For evaluation, have Holly judge representative known examples and compare missed examples and irrelevant results; passing software tests does not establish better research results.

Integrated review path in an isolated database: search → select an object → **Add selected to research list** → **Open research list** → Keep → Dismiss → repeat the museum search and observe **Dismissed earlier** → **Review decision** → **Undo last decision** → repeat the search and observe **Kept**. Confirm that another approved account sees its own independent state, and that the catalog count is unchanged throughout. **Preview selected** remains separately available; adding or Keeping an object does not approve an import.

## Keyword pagination update (November 4, 2026)

Keyword search now appears directly on Discoveries; known object IDs remain in a collapsed secondary form. Select this page selects all displayed objects. The import-preview request disables controls until it completes to prevent duplicate jobs. No migration or dependency change is required.

Validation: 146 backend tests pass, with two optional database suites skipped; 54 frontend unit tests and lint pass. Ten discovery tests include complete three-page coverage of 56 objects for both providers, invalid-page rejection, bounded requests/concurrency, partial failure, access controls, and owner-scoped decision lookup. Live headless Edge checks at localhost:5518 also passed for both museums: coin returned 25 objects per page, Next changed identities, Previous restored page 1, and paging cleared selection. Desktop and 390px mobile layouts passed with no page/console errors or research writes. Browser plugin was unavailable, so the existing Playwright fallback was used. No hosted deployment was performed. Evidence is in the workspace development-review/keyword-pagination directory.

A repeated live Met request returned only 18 details with an explicit incomplete-results warning, despite an earlier complete 25-object response. Live counts depend on upstream detail availability. The UI offers **Retry this page** for partial responses; no claim of continuous museum availability or exhaustive keyword recall is made.
