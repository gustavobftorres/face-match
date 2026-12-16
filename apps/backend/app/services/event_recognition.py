from io import BytesIO

import face_recognition
import numpy as np
from PIL import Image, ImageOps

from app.services.ai_service import MAX_IMAGE_DIMENSION

DETAIL_DIMENSION = 1600
Box = tuple[int, int, int, int]


class InvalidSelfie(ValueError):
    pass


def _decode(content: bytes) -> Image.Image:
    with Image.open(BytesIO(content)) as source:
        image = ImageOps.exif_transpose(source)
        return image if image.mode == "RGB" else image.convert("RGB")


def _pixels(image: Image.Image, bound: int) -> np.ndarray:
    if max(image.size) > bound:
        scale = bound / max(image.size)
        size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(size, Image.Resampling.LANCZOS, reducing_gap=2.0)
    return np.array(image)


def encode_selfie(content: bytes) -> np.ndarray:
    try:
        pixels = _pixels(_decode(content), MAX_IMAGE_DIMENSION)
    except (OSError, ValueError, Image.DecompressionBombError, SyntaxError) as exc:
        raise InvalidSelfie from exc
    boxes = face_recognition.face_locations(pixels, number_of_times_to_upsample=0)
    if not boxes:
        boxes = face_recognition.face_locations(pixels, number_of_times_to_upsample=1)
    if len(boxes) != 1:
        raise InvalidSelfie
    (encoding,) = face_recognition.face_encodings(pixels, known_face_locations=boxes)
    return encoding


def _overlaps(box: Box, original: Box, scale: float) -> bool:
    top, right, bottom, left = box
    y1, x2, y2, x1 = (value * scale for value in original)
    width = max(0, min(right, x2) - max(left, x1))
    height = max(0, min(bottom, y2) - max(top, y1))
    smaller = min((right - left) * (bottom - top), (x2 - x1) * (y2 - y1))
    return width * height >= smaller * 0.5


def encode_event_photo(content: bytes) -> list[np.ndarray]:
    image = _decode(content)
    large = max(image.size) > MAX_IMAGE_DIMENSION
    base = _pixels(image, MAX_IMAGE_DIMENSION)
    boxes = face_recognition.face_locations(base)
    encodings = face_recognition.face_encodings(base, known_face_locations=boxes) if boxes else []
    if large:
        detail = _pixels(image, DETAIL_DIMENSION)
        scale = max(detail.shape[:2]) / max(base.shape[:2])
        extra = [
            box
            for box in face_recognition.face_locations(detail)
            if not any(_overlaps(box, original, scale) for original in boxes)
        ]
        if extra:
            encodings.extend(face_recognition.face_encodings(detail, known_face_locations=extra))
    return encodings
