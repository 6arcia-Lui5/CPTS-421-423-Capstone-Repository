"""Look up text parallels in a local reference set from Heidelberg."""
import csv
import gzip
from pathlib import Path

import numpy as np

CORPUS = Path(__file__).resolve().parent / "models" / "edh-parallels.tsv.gz"


class EdhParallels:
    def __init__(self, vectorizer):
        self.vectorizer = vectorizer
        with gzip.open(CORPUS, "rt", encoding="utf-8", newline="") as corpus:
            self.rows = list(csv.reader(corpus, delimiter="\t"))
        self.ids = {row[0]: i for i, row in enumerate(self.rows)}
        self.texts = {row[2]: i for i, row in enumerate(self.rows)}
        # The fitted TF-IDF vectorizer L2-normalizes both corpus and query.
        self.by_feature = vectorizer.transform([row[2] for row in self.rows]).T.tocsr()

    def lookup(self, prediction, exclude_id=None):
        text = prediction["clean_text"]
        letters = [c for c in text if c.isalpha()]
        if len(letters) < 5 or any(not ("a" <= c <= "z") for c in letters):
            return None
        scores = (self.vectorizer.transform([text]) @ self.by_feature).toarray()[0]
        # A record cannot serve as its own parallel, including an identical edition.
        for idx in (self.ids.get(exclude_id), self.texts.get(text)):
            if idx is not None:
                scores[idx] = 0
        order = np.argsort(-scores, kind="stable")[:10]
        hits = []
        votes = {}
        for idx in order:
            similarity = float(scores[idx])
            if similarity <= 0:
                break
            identifier, region, reading = self.rows[idx]
            votes[region] = votes.get(region, 0) + similarity ** 2
            if len(hits) < 3:
                excerpt = reading if len(reading) <= 120 else reading[:120].rstrip() + "…"
                hits.append({"id": identifier, "region": region, "reading": excerpt,
                             "similarity": round(similarity, 3)})
        if not hits:
            return None
        total = sum(votes.values())
        ranked = sorted(prediction["region_probs"], key=lambda region:
                        prediction["region_probs"][region] + votes.get(region, 0) / total, reverse=True)
        return {"regions": ranked[:3], "records": hits}
