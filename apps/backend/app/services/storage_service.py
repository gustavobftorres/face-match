from io import BytesIO
from pathlib import Path
from typing import Protocol
from uuid import UUID

from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.core.config import settings

MAX_DIRECT_UPLOAD_BYTES = 15 * 1024 * 1024


class StorageBackend(Protocol):
    def put_bytes(self, key: str, data: bytes, content_type: str = "image/jpeg") -> str: ...
    def get_bytes(self, key: str) -> bytes | None: ...
    def exists(self, key: str) -> bool: ...
    def delete(self, key: str) -> None: ...


class LocalDiskStorage:
    def __init__(self, base_dir: str | Path = settings.LOCAL_STORAGE_DIR):
        self.base_dir = Path(base_dir).resolve()

    def _resolve(self, key: str) -> Path:
        clean = key.lstrip("/").replace("\\", "/")
        target = (self.base_dir / clean).resolve()
        if target != self.base_dir and self.base_dir not in target.parents:
            raise ValueError("Storage key escapes base directory")
        return target

    def put_bytes(self, key: str, data: bytes, content_type: str = "image/jpeg") -> str:
        target = self._resolve(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(target.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(target)
        return key

    def get_bytes(self, key: str) -> bytes | None:
        target = self._resolve(key)
        if not target.is_file():
            return None
        return target.read_bytes()

    def exists(self, key: str) -> bool:
        return self._resolve(key).is_file()

    def delete(self, key: str) -> None:
        target = self._resolve(key)
        if target.is_file():
            target.unlink(missing_ok=True)


def build_storage_key(tenant_id: UUID, event_id: UUID, file_id: str, variant: str) -> str:
    return f"{tenant_id}/{event_id}/{variant}/{file_id}.jpg"


def apply_watermark(image: Image.Image, label: str = "FACE MATCH") -> Image.Image:
    base = image.convert("RGBA")
    width, height = base.size
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    text = f"{(label or 'FACE MATCH').strip().upper()}  •  PRÉVIA"
    font_size = max(14, min(36, width // 22))
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", font_size)
    except OSError:
        font = ImageFont.load_default()
    bbox = draw.textbbox((0, 0), text, font=font)
    text_w = max(1, bbox[2] - bbox[0])
    text_h = max(1, bbox[3] - bbox[1])
    step_x = max(text_w + 64, width // 2)
    step_y = max(text_h + 72, height // 3)
    tile_size = max(width, height) * 2
    tile = Image.new("RGBA", (tile_size, tile_size), (0, 0, 0, 0))
    tile_draw = ImageDraw.Draw(tile)
    for y in range(0, tile_size, step_y):
        offset = (y // step_y % 2) * (step_x // 2)
        for x in range(-step_x, tile_size, step_x):
            tile_draw.text((x + offset + 1, y + 1), text, font=font, fill=(0, 0, 0, 95))
            tile_draw.text((x + offset, y), text, font=font, fill=(255, 255, 255, 130))
    rotated = tile.rotate(30, resample=Image.Resampling.BICUBIC)
    left = (rotated.width - width) // 2
    top = (rotated.height - height) // 2
    cropped = rotated.crop((left, top, left + width, top + height))
    combined = Image.alpha_composite(base, cropped)
    return combined.convert("RGB")


def render_jpeg_variant(
    raw_bytes: bytes,
    max_width: int,
    quality: int = 82,
    watermark_label: str | None = None,
) -> bytes:
    with Image.open(BytesIO(raw_bytes)) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode != "RGB":
            image = image.convert("RGB")
        if max(image.size) > max_width:
            image.thumbnail((max_width, max_width), Image.Resampling.LANCZOS)
        if watermark_label:
            image = apply_watermark(image, label=watermark_label)
        output = BytesIO()
        image.save(output, format="JPEG", quality=quality, optimize=True, progressive=True)
        return output.getvalue()


storage_service: StorageBackend = LocalDiskStorage()
