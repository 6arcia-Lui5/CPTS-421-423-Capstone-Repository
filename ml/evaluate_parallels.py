"""Compare the delivered reference-assisted ranking with the same model alone."""
import argparse
import json
from pathlib import Path
import time

import numpy as np
import pandas as pd
import torch
from sklearn.metrics import f1_score

from edh_parallels import EdhParallels
from predictor import Predictor, clean


def evaluate(csv_path, model, references):
    data = pd.read_csv(csv_path)
    rows = data[(data.split == "test") & data.region_label.notna()].sort_values("id").drop_duplicates("text")
    gold, bare, assisted, latency = [], [], [], []
    top3 = {"model": 0, "with_parallels": 0}
    coverage = exact_overlaps = 0
    for row in rows.itertuples():
        exact_overlaps += clean(row.text) in references.texts
        prediction = model.predict(row.text)
        start = time.perf_counter()
        parallels = references.lookup(prediction, row.id.removeprefix("edh:"))
        latency.append((time.perf_counter() - start) * 1000)
        plain_ranks = list(prediction["region_probs"])[:3]
        ranks = parallels["regions"] if parallels else plain_ranks
        coverage += parallels is not None
        gold.append(row.region_label)
        bare.append(plain_ranks[0])
        assisted.append(ranks[0])
        top3["model"] += row.region_label in plain_ranks
        top3["with_parallels"] += row.region_label in ranks
    results = {}
    for key, picks in [("model", bare), ("with_parallels", assisted)]:
        results[key] = {"correct": sum(p == g for p, g in zip(picks, gold)), "top3_correct": top3[key],
                        "macro_f1": round(f1_score(gold, picks, labels=sorted(set(gold)),
                                                   average="macro", zero_division=0), 4)}
    return {"data": str(csv_path), "model": model.model_name, "n": len(gold), "covered": coverage,
            "exact_reference_overlaps_excluded": exact_overlaps, "scores": results,
            "newly_correct": sum(b != g and a == g for b, a, g in zip(bare, assisted, gold)),
            "newly_wrong": sum(b == g and a != g for b, a, g in zip(bare, assisted, gold)),
            "median_lookup_ms": round(float(np.median(latency)), 2)}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv", nargs="+", type=Path)
    p.add_argument("--model", choices=["deep", "baseline"], default="deep")
    args = p.parse_args()
    torch.set_num_threads(2)
    model = Predictor(args.model)
    index = EdhParallels(model.base["vec"])
    for source in args.csv:
        print(json.dumps(evaluate(source, model, index), indent=2), flush=True)
