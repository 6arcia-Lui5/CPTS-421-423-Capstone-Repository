# Handheld Words: ML models

Two models read an inscription's text and estimate its date and broad geographic
area. The catalog compares these estimates with the object's recorded date and
findspot. A difference can flag the record for review.

This supports the project goal of finding inconsistencies across epigraphic
databases: a flag means "the text and the metadata don't agree, a scholar
should look."

## What is in this folder

The local neural service uses one PyTorch CPU thread by default for single-inscription checks. Explicit `OMP_NUM_THREADS` or `MKL_NUM_THREADS` settings take precedence. The lightweight hosted package uses the linear model.

| File | Purpose |
|---|---|
| `build_dataset.py` | Parses EpiDoc XML into `data/inscriptions.csv` |
| `labels.py` | Shared label rules and the fixed 80/10/10 split |
| `train_baseline.py` | Baseline: TF-IDF character n-grams + linear models |
| `train_deep.py` | Deep model: character CNN + BiGRU, trained on date and region together |
| `evaluate_flags.py` | Tests the flags on clean records and planted errors |
| `predictor.py` | Loads models, makes predictions, decides flags |
| `service.py` | FastAPI service (`/predict`, `/check`, `/check/batch`, demo page) |
| `demo/index.html` | Demo page served at `/` |
| `reports/*.json` | Test-set metrics |

## Data

Public EpiDoc corpora on GitHub (about 10,500 inscriptions):

- I.Sicily (https://github.com/ISicily/ISicily): Sicily, Latin and Greek
- Inscriptions of Israel/Palestine (https://github.com/Brown-University-Library/iip-texts): Greek, Hebrew, Aramaic, Latin
- U.S. Epigraphy (https://github.com/Brown-University-Library/usep-data): Latin and Greek objects in U.S. collections, mostly from Italy, Greece and Egypt

The text used is what is on the object: editor expansions and restorations are
removed, and lost text becomes `#`. This matches what a new record will look like.

Labels:
- **Date**: the listed not-before / not-after range. Only ranges of 300 years or
  less, between 800 BCE and 1000 CE, are used for training.
- **Region**: about 12 larger areas of the Roman world: Italia, Sicilia, Hispania,
  Gallia, Germania and Raetia, Britannia, Danube and Balkans, Africa, Greece,
  Asia Minor and Cyprus, Aegyptus, and Levant. Each record's province (as EDH
  records it) or modern place name is mapped to its area. Neighbouring provinces
  use the same formulas, so the text can't reliably tell Baetica from Lusitania,
  but it can often tell Hispania from Africa, and that is the kind of mismatch
  worth flagging. Users can type a province or a modern country; both are mapped.
- **Split**: decided by a hash of the text, so an inscription that appears in two
  corpora always lands in the same split and can't leak into the test set.



## How it works

- **Baseline.** Character 1–4-grams with TF-IDF. Logistic regression for region,
  ridge regression for the midpoint year.
- **Deep model.** Characters go through an embedding, three convolutions
  (widths 3, 5, 7) and a bidirectional GRU. Two heads: one picks the region, one
  gives a probability for each 25-year period from 800 BCE to 1000 CE. Characters
  are used instead of words because inscriptions are full of abbreviations and
  broken words (the same choice as DeepMind's Ithaca and Aeneas). During training,
  5% of characters are randomly hidden to mimic damage.
- **Date interval.** The deep model's interval is the central part of its date
  distribution. Its width is tuned on validation data so that about 80% of true
  ranges overlap it.

### Flag rules

- **Date flag**: the listed range misses the predicted interval by more than 50
  years. (Smaller misses are normal and not flagged.)
- **Region flag**: the model gives the listed region under 3% probability and it
  is not among the model's top three regions.
- **Region prediction**: the service averages the deep model and the baseline
  50/50 for region, because the two make different mistakes. The deep model alone
  is used for date.

## Results

### Heidelberg parallels in the catalog

Open a record with Latin-script inscription text and choose **Check inscription → Similar Heidelberg inscriptions**. The panel shows three cited normalized readings and a second regional estimate derived from the model and its ten nearest reference texts. The original model supplies the primary estimate and review flags. A record's numeric date interval takes precedence over its display date. The regional comparison uses its findspot.

The reference set contains 7,743 distinct training texts from Heidelberg. Lookup runs inside the ML service. The hosted build packages the same references with the lighter baseline checkpoint. Direct clients can request the same result on `/check` or `/check/batch` by setting `include_parallels: true` on a record. `exclude_edh_id` omits a known source identity, including an edited reading. Identical normalized readings are always excluded. Reference lookup requires at least five letters and only A–Z letters after the model's accent normalization. Other valid input still receives the model estimate. [Evaluation and reproduction](../docs/ml-heidelberg-parallels.md) · [Reference corpus credits](models/edh-parallels-LICENSE.md)

### Input normalization

The October 29 local input fixes preserve readable `[[erased letters]]` and reject fewer than five usable characters, matching corpus inclusion. On a reconstructed 1,023-record Latin-heavy EDH test subset, canonical predictions were unchanged; a controlled readable-erasure notation test improved region accuracy from 53.86% to 59.82% and reduced mean date error from 66.99 to 59.12 years. Checkpoints were unchanged. This is notation robustness, not a new general-accuracy score. See [protocol, limits and reproduction commands](../docs/ml-input-evaluation.md).

The tables below are an earlier training snapshot and do not match all of the
final committed JSON reports. Use `reports/comparison.json` and
`reports/flagging_metrics.json` for the latest recorded results on this branch:
92,470 training rows; 11,285 region test rows; 8,948 date test rows; 57.43% region
top-one accuracy; 81.11% top-three accuracy; 61.5-year mean date error; and 83.18%
detection of planted 300-year date shifts. These metrics measure different tasks.
They do not establish a general 70% or 85% accuracy threshold. The October 28
integration checks model loading and example inference, not a rerun of training
or held-out evaluation. The demo pairs were selected to illustrate behavior and
must not be used to estimate accuracy.

### Earlier training snapshot

Held-out test set: inscriptions never used in training (10% of the data,
about 8,300 with a region and 6,000 with a usable date). Trained on about
67,000 inscriptions from I.Sicily, IIP, U.S. Epigraphy and EDH. Exact numbers
are in `reports/comparison.json` and `reports/flagging_metrics*.json`.

| | Simple guess | Baseline | Deep model |
|---|---|---|---|
| Area correct (of about 12) | 27% (always the most common) | 50% | **55%** |
| Area in top 3 | | 77% | **81%** |
| Date error, median | | 46 years | **37 years** |
| Date error, mean | 99 years (always the average) | 68 years | **61 years** |
| Date within 50 years | | 54% | **62%** |
| 80% date range, median width | | 201 years | **125 years** |

The deep model's date ranges are about 40% narrower than the baseline's while
still covering the true date 87% of the time.

Flags, tested by planting errors into held-out records (deep model):

| | Rate |
|---|---|
| Dates moved 300 years that get flagged | **85%** |
| Wrong areas that get flagged | **57%** |
| Correct records wrongly flagged (date) | 6% |
| Correct records wrongly flagged (area) | 4% |

Wrong areas are harder to catch than wrong dates, because neighbouring areas in
the Latin west (Italia, Gallia, Hispania) share most of their formulas. A swap
between distant areas, such as Britannia and the Levant, is caught far more often.

## Run it

Use Python 3.11 or newer (Python 3.12 for the local integration). The bundled
baseline was saved with scikit-learn 1.9.1, which is now pinned in
`requirements.txt`. Python 3.10 installs older scikit-learn versions and loads
this checkpoint with version-mismatch warnings; the fallback in `predictor.py`
does not establish prediction compatibility. Keep dependencies in a virtual
environment. Use a CPU PyTorch wheel for a CPU-only inference demo if desired.

```bash
pip install -r requirements.txt

# 1. get the data (about 300 MB)
mkdir -p ../data && cd ../data
git clone --depth 1 https://github.com/ISicily/ISicily
git clone --depth 1 https://github.com/Brown-University-Library/iip-texts
git clone --depth 1 https://github.com/Brown-University-Library/usep-data
cd ../ml

# optional: EDH (about 81,000 Latin inscriptions). Download all eight
# edhEpidocDump_*.zip files from https://zenodo.org/records/3575155 and
# unzip them into ../data/EDH. build_dataset.py picks them up if present.
# optional: LIRE v3.0 (EDH + EDCS). Download LIRE_v3-0.parquet from
# https://zenodo.org/records/8431452 into ../data/LIRE and pip install pyarrow.
# Only its EDCS-only records are used, capped at 15,000 per area
# (--lire-max-per-area), because Rome alone is about half of EDCS.

# 2. build data and train (about 10 minutes on a laptop CPU)
python build_dataset.py --data-dir ../data
python train_baseline.py
python train_deep.py
python evaluate_flags.py deep
python evaluate_flags.py baseline

# 3. start the service and open http://localhost:8001
uvicorn service:app --port 8001
```

Trained model files are in `models/` so step 2 can be skipped for the demo.

## Connecting to the web app

The Express backend has a new route file, `backend/src/routes/mlRoutes.ts`:

- `POST /api/ml/check` forwards `{ text, not_before, not_after, region }` to the ML service.
- `GET /api/ml/records/:id/check` loads a stored record, joins its inscription
  text, reads a year range out of "Date/ Culture/ Time Period" (for example
  "2nd-3rd century CE"), and returns the prediction and any flags.

Set `ML_SERVICE_URL` in `backend/.env` if the service is not on `http://localhost:8001`.

On the local integration branch, both routes are behind the existing approved-
account access wall, and requests to Python time out after ten seconds. The
standalone Python demo is a separate development surface: run it on localhost.
It is not authenticated through Clerk. The integrated artifact detail page has
its own **Run ML check** action behind the approved-account access wall. That
action shows review suggestions without updating catalog values. A hosted
deployment still needs a separately configured Python service.

Stored-record date checks require an explicit era and a supported whole format.
Ambiguous or unrecognized date text and dates outside 800 BCE to 1000 CE are
skipped with an explanatory note; the parser does not reinterpret museum numbers
or mixed BCE/CE spans as a single date range.

## Limits

- The place model only knows the regions in its loaded checkpoint. Unknown
  places get a note instead of a flag; `/health` lists the actual supported areas.
- Region is partly tied to language and corpus (Hebrew text is almost always
  from Israel/Palestine). Within a corpus, for example between cities in Sicily
  or regions of Israel/Palestine, it is a harder and more honest test.
- Flags are hints. A flag can also mean the text is too short to judge.
- EDH and LIRE support and later trained checkpoints are already included. Next
  steps are a reproducible evaluation on representative client data, optional
  comparison with other approaches, and a catalog workflow for stored inscriptions.
