from io import BytesIO

import pytest
from PIL import Image, ImageDraw

from app.services.brand_palette import COLOR_KEYS, InvalidColors, normalize_colors, suggest_palette
from app.services.branding import PALETTES, contrast_ratio, process_logo


def logo(stripes, size=(240, 120), transparent_margin=0):
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    width = (size[0] - 2 * transparent_margin) // len(stripes)
    for index, color in enumerate(stripes):
        left = transparent_margin + index * width
        draw.rectangle([left, 0, left + width - 1, size[1] - 1], fill=color)
    out = BytesIO()
    image.save(out, format="PNG")
    return process_logo(out.getvalue())


def assert_readable(colors):
    assert tuple(colors) == COLOR_KEYS
    assert contrast_ratio(colors["text"], colors["background"]) >= 4.5
    assert contrast_ratio(colors["text"], colors["surface"]) >= 4.5
    assert contrast_ratio("#ffffff", colors["primary"]) >= 4.5
    assert contrast_ratio("#ffffff", colors["secondary"]) >= 4.5


def test_normalize_accepts_presets_and_lowercases():
    upper = {key: value.upper() for key, value in PALETTES["siqui"].items()}
    assert normalize_colors(upper) == PALETTES["siqui"]


@pytest.mark.parametrize(
    "colors",
    [
        {**PALETTES["ocean"], "primary": "red"},
        {**PALETTES["ocean"], "primary": "#12345"},
        {**PALETTES["ocean"], "primary": "url(#x)"},
        {key: value for key, value in PALETTES["ocean"].items() if key != "accent"},
        {**PALETTES["ocean"], "extra": "#000000"},
        {**PALETTES["ocean"], "text": "#f4f9fd"},
        {**PALETTES["ocean"], "surface": "#20303f"},
        {**PALETTES["ocean"], "primary": 123},
    ],
)
def test_normalize_rejects_invalid_or_unreadable(colors):
    with pytest.raises(InvalidColors):
        normalize_colors(colors)


def test_suggestion_follows_logo_hues_and_stays_readable():
    colors = suggest_palette(
        logo([(230, 81, 26, 255), (186, 120, 211, 255), (247, 181, 25, 255)], transparent_margin=30)
    )
    assert_readable(colors)
    red, green, blue = (int(colors["primary"][i : i + 2], 16) for i in (1, 3, 5))
    assert red > green and red > blue
    assert colors["surface"] == "#ffffff"
    assert contrast_ratio(colors["background"], "#ffffff") < 1.15


def test_suggestion_for_monochrome_or_empty_logo_is_neutral_and_readable():
    for data in (logo([(0, 0, 0, 255), (255, 255, 255, 255)]), logo([(0, 0, 0, 0)])):
        assert_readable(suggest_palette(data))
