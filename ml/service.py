"""
FastAPI service for the Handheld Words ML models.

Run:   uvicorn service:app --port 8001
Docs:  http://localhost:8001/docs
Demo:  http://localhost:8001/

Endpoints
  GET  /health           model status and test metrics
  POST /predict          {"text": ...}  -> date and region prediction
  POST /check            {"text", "not_before", "not_after", "region"} -> prediction + flags
  POST /check/batch      {"records": [...]} -> flags for many records

The Express backend can call /check when a record is created or edited
and store the flags for review.
"""
import json
import os
from pathlib import Path
from typing import List, Optional
import warnings

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator

from predictor import Predictor, prepare_text
from edh_parallels import EdhParallels

HERE = Path(__file__).parent
app = FastAPI(title="Handheld Words ML", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# Requests score one inscription at a time. Leave explicit deployment thread settings in control.
if (HERE / "models" / "deep.pt").is_file() and not (os.getenv("OMP_NUM_THREADS") or os.getenv("MKL_NUM_THREADS")):
    import torch
    torch.set_num_threads(1)

predictors = {"deep": Predictor("deep"), "baseline": Predictor("baseline")}
try:
    parallels = EdhParallels(predictors["deep"].base["vec"])
except FileNotFoundError:
    warnings.warn("EDH reference corpus missing. Text parallels are unavailable.", RuntimeWarning)
    parallels = None


class TextIn(BaseModel):
    text: str = Field(..., min_length=1, description="Inscription text (Leiden brackets are fine)")
    model: str = "deep"

    @field_validator("text")
    @classmethod
    def enough_visible_text(cls, value):
        # Match corpus inclusion before any endpoint starts model inference.
        # Keep the original notation for the predictor's shared normalization.
        prepare_text(value)
        return value


class RecordIn(TextIn):
    id: Optional[str] = None
    not_before: Optional[int] = Field(None, description="Listed earliest year; BCE is negative")
    not_after: Optional[int] = Field(None, description="Listed latest year; BCE is negative")
    region: Optional[str] = None
    include_parallels: bool = False
    exclude_edh_id: Optional[str] = Field(None, pattern=r"^HD\d{6}$")


class BatchIn(BaseModel):
    records: List[RecordIn]


def get(model):
    if model not in predictors:
        raise HTTPException(400, f"model must be one of {list(predictors)}")
    return predictors[model]


@app.get("/health")
def health():
    reports = {}
    for name in ("baseline", "deep", "flagging", "comparison"):
        f = HERE / "reports" / (f"{name}.json" if name == "comparison" else f"{name}_metrics.json")
        if f.exists():
            reports[name] = json.loads(f.read_text(encoding="utf-8"))
    return {"status": "ok", "active_model": predictors["deep"].model_name,
            "regions": predictors["deep"].regions, "metrics": reports}


@app.post("/predict")
def predict(body: TextIn):
    return get(body.model).predict(body.text)


@app.post("/check")
def check(body: RecordIn):
    out = get(body.model).check(body.text, body.not_before, body.not_after, body.region)
    out["id"] = body.id
    if body.include_parallels:
        out["edh_parallels"] = parallels.lookup(out, body.exclude_edh_id) if parallels else None
    return out


@app.post("/check/batch")
def check_batch(body: BatchIn):
    results = []
    for r in body.records:
        out = check(r)
        results.append({"id": r.id, "flagged": out["flagged"], "flags": out["flags"],
                        "date": out["date"], "region": out["region"],
                        **({"edh_parallels": out["edh_parallels"]} if r.include_parallels else {})})
    return {"n": len(results), "n_flagged": sum(r["flagged"] for r in results), "results": results}


@app.get("/")
def demo_page():
    return FileResponse(HERE / "demo" / "index.html")


@app.get("/examples")
def examples():
    f = HERE / "demo" / "examples.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
