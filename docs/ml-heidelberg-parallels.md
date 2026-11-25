# Checking a region against Heidelberg inscriptions

On an artifact record, **Check inscription → Similar Heidelberg inscriptions** shows the three closest reference records, short normalized readings, their broad geographic labels and a second regional estimate. Opening an HD identifier leads to the original catalog entry. The reference search runs inside the ML service and uses the existing character TF-IDF vectorizer. Researchers can compare the wording and investigate whether a common funerary formula or a close textual parallel explains the result.

## Paired evaluation

Each pair below scores the same unique, geographically labeled inscriptions in the project's reconstructed test split. “Model” uses the shipped checkpoint. “With parallels” includes the second estimate for eligible inputs and the original prediction on the rest. Top three counts a success if any of the first three regions matches the source label. Macro-F1 weights the regions with test examples equally.

| Heidelberg identifiers | Checkpoint | Correct first choice, model → with parallels | Correct in top three | Macro-F1 |
|---|---|---:|---:|---:|
| HD000001–HD010000 | Neural ensemble | 612 → 682 of 1,023 | 842 → 909 | .361 → .430 |
| HD000001–HD010000 | Hosted-style baseline | 519 → 666 of 1,023 | 800 → 885 | .320 → .408 |
| HD010001–HD020000 | Neural ensemble | 548 → 527 of 937 | 758 → 769 | .388 → .309 |
| HD010001–HD020000 | Hosted-style baseline | 470 → 514 of 937 | 714 → 743 | .330 → .297 |

The reference search covered 1,009 of 1,023 cases in the first range and 927 of 937 in the second. On the first range the neural model gained 145 correct first choices and lost 75. On the second it gained 90 and lost 111. The baseline gained 124 and lost 80 on that range, while its lower macro-F1 indicates uneven results across regions. These regressions are why the record panel offers the reference-assisted ranking as a second estimate. The primary model and flag rules drive the metadata check. Median reference lookup added 2.9–3.7 ms per eligible or skipped query across these four local runs. This evaluation measures geographic ranking and provides no new dating or photo-transcription score.

## Reference set and scope

The bundled 281,878-byte corpus contains 7,743 unique normalized texts from the first range's training partition. Training, validation and test are grouped using the existing text-hash rule. Validation in the first range selected ten neighbors and equal weight for model scores and neighbor votes. The service sorts by cosine similarity and squares each neighbor's similarity before voting. The second range contributed no reference text or parameter choices. Neither test set contained an exact normalized reference text. During actual lookups the service excludes the input's normalized text and, when available, the imported Heidelberg source ID.

The test sets are predominantly Latin and come from the same database. Historical checkpoint training membership cannot be independently reconstructed. Similar formulae or different editions can link related texts even when their normalized strings differ. The script check admits Latin letters after normalization and cannot identify the language of a Latin-script input. Client artifacts, Greek inscriptions and other institutions need separate evaluation. Dates and broad geographic suggestions remain subject to scholarly review. [Heidelberg source and license](../ml/models/edh-parallels-LICENSE.md) · [Prior validation protocol](ml-improvement-plan.md)

The stored-record check now prefers an ordered numeric date range, including ranges that cross BCE/CE. A single numeric endpoint or a reversed pair prompts review. Older records with only a text date use the existing parser. The geographic comparison uses the catalog findspot. Heidelberg's published Roman province takes precedence when supplied and the imported findspot still matches. For a bounded set of mainland Portuguese districts and Spanish provinces represented in the source, the panel names the modern place and its mapping to Hispania. Edited findspots use the current catalog value. Missing, ambiguous or unrecognized locations leave the comparison open.

For three locations in the app's source trial, the two archived ranges pair the modern district with a recognized Hispania province on 40 Braga records, seven Viana do Castelo records and 30 Córdoba records. All labeled examples for those district/country pairs agreed. Country-only “Italy” can include several model areas, so an unchanged Heidelberg record with only that value skips comparison.

## Local service timing

Three single-inscription HTTP requests were timed on the development machine under load. With four PyTorch threads they took 17.9–21.9 seconds, exceeding the catalog backend's ten-second deadline. With two threads they took 0.37–7.35 seconds, and with one they took 0.25–3.52 seconds. All settings produced the same first-choice region, reference-assisted region ordering and point-estimate year on these three inputs. The local neural service defaults to one thread. These sequential checks measure latency on this machine. Concurrent throughput and other hardware remain unmeasured.

## Reproduce from the repository root

Use the project's Python ML environment and its bundled checkpoints. The first two commands reconstruct two checksum-verified EDH archives. The corpus builder writes the distributable training subset, and each evaluation compares the two rankings through the same checkpoint.

```powershell
python ml/prepare_edh_evaluation.py
python ml/prepare_edh_evaluation.py --shard second
python ml/build_edh_parallels.py .local/ml-accuracy/edh-subset-labelled.csv
python ml/evaluate_parallels.py .local/ml-accuracy/edh-subset-labelled.csv .local/ml-accuracy-second/edh-subset-labelled.csv --model deep
python ml/evaluate_parallels.py .local/ml-accuracy/edh-subset-labelled.csv .local/ml-accuracy-second/edh-subset-labelled.csv --model baseline
python -m unittest discover -s ml/tests -v
```
