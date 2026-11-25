"""Build the bundled EDH reference texts from the pinned first evaluation shard."""
import argparse
import csv
import gzip
import io
from pathlib import Path
import re

from build_dataset import leiden_to_stone

HERE = Path(__file__).resolve().parent


def build(labelled_csv, output):
    rows = []
    seen = set()
    with labelled_csv.open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            if row["split"] != "train" or not row["region_label"]:
                continue
            match = re.fullmatch(r"edh:(HD\d{6})", row["id"])
            if not match or not 1 <= int(match[1][2:]) <= 10_000:
                raise ValueError("Expected the HD000001–HD010000 reference shard")
            text = leiden_to_stone(row["text"])
            if text not in seen:
                rows.append((match[1], row["region_label"], text))
                seen.add(text)
    if len(rows) != 7743:
        raise ValueError(f"Expected 7743 unique training inscriptions, got {len(rows)}")
    buffer = io.StringIO(newline="")
    csv.writer(buffer, delimiter="\t", lineterminator="\n").writerows(rows)
    output.write_bytes(gzip.compress(buffer.getvalue().encode("utf-8"), mtime=0))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("labelled_csv", type=Path)
    parser.add_argument("--out", type=Path, default=HERE / "models" / "edh-parallels.tsv.gz")
    args = parser.parse_args()
    build(args.labelled_csv, args.out)
