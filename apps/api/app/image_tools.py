from __future__ import annotations

import io
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError


FORMATS = {"PNG": ("PNG", ".png", "image/png"),
           "JPEG": ("JPEG", ".jpg", "image/jpeg"),
           "WEBP": ("WEBP", ".webp", "image/webp")}
EXTENSIONS = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP"}
MAX_PIXELS = 25_000_000
MAX_EDGE = 8000


def integer_option(options: dict, key: str, *, default: int | None = None,
                   minimum: int = 1, maximum: int = MAX_EDGE) -> int | None:
    value = options.get(key, default)
    if value in (None, ""):
        return None
    if type(value) is bool:
        raise ValueError(f"Choose a valid {key.replace('_', ' ')}.")
    try:
        parsed = int(value)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f"Choose a valid {key.replace('_', ' ')}.") from None
    if str(parsed) != str(value).strip() or not minimum <= parsed <= maximum:
        raise ValueError(f"Choose a {key.replace('_', ' ')} from {minimum} to {maximum}.")
    return parsed


def process_image(name: str, data: bytes, options: dict) -> tuple[dict, tuple[str, str, bytes]]:
    if Path(name).suffix.lower() not in EXTENSIONS:
        raise ValueError("Choose a PNG, JPEG, or WebP image.")
    if not isinstance(options, dict):
        raise ValueError("Choose image options.")
    operation = options.get("operation", "Compress")
    if operation not in {"Compress", "Resize", "Convert"}:
        raise ValueError("Choose Compress, Resize, or Convert.")
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in FORMATS or source.format != EXTENSIONS[Path(name).suffix.lower()]:
                raise ValueError("The image format does not match its filename.")
            if getattr(source, "is_animated", False):
                raise ValueError("Animated images are not supported. Choose a still image.")
            if source.width * source.height > MAX_PIXELS:
                raise ValueError("Choose an image up to 25 megapixels.")
            source.load()
            original_width, original_height = source.size
            image = ImageOps.exif_transpose(source)
            source_format = source.format
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ValueError("Choose a readable PNG, JPEG, or WebP image.") from None

    target_format = options.get("format", "WEBP") if operation == "Convert" else source_format
    if target_format not in FORMATS:
        raise ValueError("Choose PNG, JPEG, or WebP as the output format.")
    width, height = image.size
    if operation == "Resize":
        max_width = integer_option(options, "max_width", default=1200)
        max_height = integer_option(options, "max_height")
        if max_width is None and max_height is None:
            raise ValueError("Enter a maximum width or height.")
        scale = min(1.0, max_width / width if max_width else 1.0,
                    max_height / height if max_height else 1.0)
        if scale < 1:
            image = image.resize((max(1, round(width * scale)), max(1, round(height * scale))),
                                 Image.Resampling.LANCZOS)
    quality = integer_option(options, "quality", default=80, minimum=30, maximum=95)
    if target_format == "JPEG":
        if image.mode in {"RGBA", "LA"} or (image.mode == "P" and "transparency" in image.info):
            rgba = image.convert("RGBA")
            background = Image.new("RGB", rgba.size, "white")
            background.paste(rgba, mask=rgba.getchannel("A"))
            image = background
        else:
            image = image.convert("RGB")
    elif target_format == "WEBP":
        image = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
    elif image.mode == "CMYK":
        # PNG cannot encode CMYK pixels. Preserve the visible colours when
        # converting print-oriented JPEGs to a screen-friendly format.
        image = image.convert("RGB")

    output = io.BytesIO()
    if target_format == "PNG":
        image.save(output, "PNG", optimize=True)
    elif target_format == "WEBP":
        image.save(output, "WEBP", quality=quality, method=6)
    else:
        image.save(output, "JPEG", quality=quality, optimize=True)
    result = output.getvalue()
    if operation == "Compress" and source_format == target_format and len(result) >= len(data):
        result = data
    _, extension, mime = FORMATS[target_format]
    metadata = {"operation": operation, "source_format": source_format, "output_format": target_format,
                "original_width": original_width, "original_height": original_height,
                "width": image.width, "height": image.height,
                "before_bytes": len(data), "after_bytes": len(result)}
    return metadata, (f"image-toolkit{extension}", mime, result)
