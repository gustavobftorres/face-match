from collections.abc import Sequence
from pathlib import Path

import numpy as np

from app.services.event_recognition import DETAIL_DIMENSION, MAX_IMAGE_DIMENSION, encode_event_photo, encode_selfie

from .models import FaceScore, ReferenceImage, Scan, SearchResult


class EventSearchAdapter:
    score_semantics = "negative_distance"

    def __init__(self, name: str = "event-search") -> None:
        self.name = name
        self._references: dict[Path, np.ndarray] = {}

    def describe(self) -> dict:
        return {"selfie_bound": MAX_IMAGE_DIMENSION, "event_bounds": [MAX_IMAGE_DIMENSION, DETAIL_DIMENSION]}

    def search(self, gallery: Sequence[ReferenceImage], scan: Scan) -> SearchResult:
        try:
            if len({ref.identity_id for ref in gallery}) != len(gallery):
                raise ValueError("event search requires one selfie per identity")
            faces = encode_event_photo(scan.path.read_bytes())
            if not faces:
                return SearchResult(False, score_semantics=self.score_semantics)
            vectors = np.asarray(faces, dtype=np.float32)
            scores = []
            for ref in gallery:
                if ref.path not in self._references:
                    self._references[ref.path] = np.asarray(encode_selfie(ref.path.read_bytes()), dtype=np.float32)
                distances = np.linalg.norm(vectors - self._references[ref.path], axis=1)
                scores.append(FaceScore(ref.identity_id, -float(distances.min())))
            return SearchResult(True, tuple(scores), score_semantics=self.score_semantics)
        except Exception as exc:
            return SearchResult(False, error=f"{type(exc).__name__}: {exc}", score_semantics=self.score_semantics)
