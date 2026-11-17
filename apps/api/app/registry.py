from __future__ import annotations

import json
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import Literal

from .config import REPO_ROOT


class InputSpec(BaseModel):
    id: str
    kind: Literal["file", "text", "url"]
    label: str
    accept: str | None = None
    max_chars: int | None = None
    multiple: bool = False


class OptionSpec(BaseModel):
    id: str
    label: str
    kind: Literal["select", "chips"]
    values: list[str]


class SeoSpec(BaseModel):
    title: str
    description: str


class Manifest(BaseModel):
    model_config = ConfigDict(extra="allow")
    slug: str
    name: str
    category: Literal["documents", "ai-analysis", "writing", "web"]
    summary: str
    type: Literal["utility", "ai"]
    credits: int = Field(ge=0)
    free: bool
    inputs: list[InputSpec]
    options: list[OptionSpec] = Field(max_length=4)
    result: Literal["text", "file", "table", "chart", "chat"]
    seo: SeoSpec


MANIFEST_DIR = REPO_ROOT / "apps" / "web" / "sample-data" / "manifests"


def all_manifests() -> list[Manifest]:
    return [Manifest.model_validate(json.loads(path.read_text(encoding="utf-8"))) for path in sorted(MANIFEST_DIR.glob("*.json"))]


def get_manifest(slug: str) -> Manifest | None:
    path = MANIFEST_DIR / f"{slug}.json"
    if not path.is_file() or path.stem != slug:
        return None
    return Manifest.model_validate(json.loads(path.read_text(encoding="utf-8")))
