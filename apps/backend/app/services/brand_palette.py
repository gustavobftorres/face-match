import colorsys
import re
from io import BytesIO

from PIL import Image

from app.services.branding import contrast_ratio

COLOR_KEYS = ("primary", "secondary", "accent", "background", "surface", "text")
CUSTOM_PALETTE = "custom"
MIN_TEXT_CONTRAST = 4.5
_HEX = re.compile(r"^#[0-9a-f]{6}$")
_WHITE = "#ffffff"
_HUE_BUCKETS = 24


class InvalidColors(ValueError):
    pass


def normalize_colors(colors: dict) -> dict[str, str]:
    if not isinstance(colors, dict) or set(colors) != set(COLOR_KEYS):
        raise InvalidColors(f"colors must define exactly: {', '.join(COLOR_KEYS)}")
    normalized = {}
    for key in COLOR_KEYS:
        value = colors[key]
        if not isinstance(value, str) or not _HEX.fullmatch(value.strip().lower()):
            raise InvalidColors(f"{key} must be a #rrggbb hex color")
        normalized[key] = value.strip().lower()
    for surface_key in ("background", "surface"):
        if contrast_ratio(normalized["text"], normalized[surface_key]) < MIN_TEXT_CONTRAST:
            raise InvalidColors(f"text must have at least {MIN_TEXT_CONTRAST}:1 contrast against {surface_key}")
    return normalized


def _to_hex(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{max(0, min(255, round(channel * 255))):02x}" for channel in rgb)


def _from_hex(value: str) -> tuple[float, float, float]:
    return tuple(int(value[i : i + 2], 16) / 255 for i in (1, 3, 5))


def _hls_hex(hue: float, lightness: float, saturation: float) -> str:
    return _to_hex(colorsys.hls_to_rgb(hue, lightness, saturation))


def _mix(color: str, other: str, weight: float) -> str:
    a, b = _from_hex(color), _from_hex(other)
    return _to_hex(tuple(x * (1 - weight) + y * weight for x, y in zip(a, b, strict=True)))


def _darken_until_readable(color: str, against: str = _WHITE) -> str:
    hue, lightness, saturation = colorsys.rgb_to_hls(*_from_hex(color))
    candidate = color
    while contrast_ratio(against, candidate) < MIN_TEXT_CONTRAST and lightness > 0.05:
        lightness -= 0.02
        candidate = _hls_hex(hue, lightness, saturation)
    return candidate


def _hue_distance(a: float, b: float) -> float:
    delta = abs(a - b) % 1
    return min(delta, 1 - delta)


def _logo_swatches(png: bytes) -> list[tuple[float, float, float, float, str]]:
    with Image.open(BytesIO(png)) as source:
        image = source.convert("RGBA")
    image.thumbnail((128, 128))
    buckets: dict[int, list[float]] = {}
    raw = image.tobytes()
    for offset in range(0, len(raw), 4):
        red, green, blue, alpha = raw[offset : offset + 4]
        if alpha < 128:
            continue
        rgb = (red / 255, green / 255, blue / 255)
        hue, lightness, saturation = colorsys.rgb_to_hls(*rgb)
        if saturation < 0.3 or not 0.15 <= lightness <= 0.85:
            continue
        bucket = buckets.setdefault(int(hue * _HUE_BUCKETS) % _HUE_BUCKETS, [0, 0.0, 0.0, 0.0, 0.0])
        bucket[0] += 1
        for index, channel in enumerate(rgb):
            bucket[index + 1] += channel * saturation
        bucket[4] += saturation
    swatches = []
    for count, red, green, blue, weight in buckets.values():
        rgb = (red / weight, green / weight, blue / weight)
        hue, lightness, saturation = colorsys.rgb_to_hls(*rgb)
        color = _to_hex(rgb)
        readability = min(1.0, contrast_ratio(_WHITE, color) / MIN_TEXT_CONTRAST)
        swatches.append((count * saturation * saturation * readability, hue, lightness, saturation, color))
    return sorted(swatches, reverse=True)


def suggest_palette(png: bytes) -> dict[str, str]:
    swatches = _logo_swatches(png)
    distinct = []
    for entry in swatches:
        if all(_hue_distance(entry[1], kept[1]) >= 0.05 for kept in distinct):
            distinct.append(entry)
    distinct = [entry for entry in distinct if entry[0] >= distinct[0][0] * 0.04] if distinct else []
    neutral_hue = 0.08
    if not distinct:
        base = _hls_hex(neutral_hue, 0.32, 0.12)
        return {
            "primary": _darken_until_readable(base),
            "secondary": _darken_until_readable(_hls_hex(neutral_hue, 0.2, 0.1)),
            "accent": _hls_hex(neutral_hue, 0.55, 0.08),
            "background": _hls_hex(neutral_hue, 0.975, 0.1),
            "surface": _WHITE,
            "text": _hls_hex(neutral_hue, 0.1, 0.08),
        }
    primary_entry = distinct[0]
    rest = distinct[1:]
    accent_entry = max(rest, key=lambda entry: entry[3] * (1 - abs(entry[2] - 0.55))) if rest else None
    remaining = [entry for entry in rest if entry is not accent_entry]
    secondary_entry = min(remaining, key=lambda entry: entry[2]) if remaining else None
    hue, _lightness, saturation = primary_entry[1], primary_entry[2], primary_entry[3]
    primary = _darken_until_readable(primary_entry[4])
    secondary = _darken_until_readable(secondary_entry[4] if secondary_entry else _hls_hex(hue, 0.26, saturation * 0.8))
    accent = accent_entry[4] if accent_entry else _hls_hex((hue + 0.08) % 1, 0.55, min(1.0, saturation + 0.1))
    background = _mix(_WHITE, primary_entry[4], 0.045)
    text = _hls_hex(hue, 0.11, min(saturation, 0.22))
    return normalize_colors(
        {
            "primary": primary,
            "secondary": secondary,
            "accent": accent,
            "background": background,
            "surface": _WHITE,
            "text": text,
        }
    )
