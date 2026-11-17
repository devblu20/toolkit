import io

import pytest
from PIL import Image

from app.image_tools import process_image


def sample_image(size=(400, 200), mode="RGB", format="PNG"):
    image = Image.new(mode, size, (38, 84, 180, 255) if mode == "RGBA" else (38, 84, 180))
    output = io.BytesIO()
    image.save(output, format)
    return output.getvalue()


def test_resize_keeps_aspect_ratio_and_does_not_upscale():
    source = sample_image()
    result, (_, mime, data) = process_image("sample.png", source,
                                            {"operation": "Resize", "max_width": "120", "max_height": "80"})
    with Image.open(io.BytesIO(data)) as output:
        assert output.size == (120, 60)
    assert mime == "image/png"
    assert (result["width"], result["height"]) == (120, 60)
    unchanged, _ = process_image("sample.png", source,
                                 {"operation": "Resize", "max_width": "800"})
    assert (unchanged["width"], unchanged["height"]) == (400, 200)


def test_convert_transparent_png_to_jpeg_uses_white_background():
    image = Image.new("RGBA", (20, 10), (255, 0, 0, 0))
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    result, (name, mime, data) = process_image("transparent.png", buffer.getvalue(),
                                               {"operation": "Convert", "format": "JPEG", "quality": "90"})
    with Image.open(io.BytesIO(data)) as output:
        assert output.format == "JPEG" and output.mode == "RGB"
        assert min(output.getpixel((0, 0))) > 245
    assert name.endswith(".jpg") and mime == "image/jpeg"
    assert result["output_format"] == "JPEG"


def test_compress_never_returns_more_bytes_than_original():
    source = sample_image()
    result, (_, _, data) = process_image("sample.png", source, {"operation": "Compress"})
    assert len(data) <= len(source)
    assert result["after_bytes"] == len(data)


def test_convert_cmyk_jpeg_to_png():
    image = Image.new("CMYK", (30, 20), (0, 100, 100, 0))
    source = io.BytesIO()
    image.save(source, "JPEG")
    result, (name, mime, data) = process_image(
        "print.jpg", source.getvalue(), {"operation": "Convert", "format": "PNG"})
    with Image.open(io.BytesIO(data)) as output:
        assert output.format == "PNG" and output.mode == "RGB"
        assert output.size == (30, 20)
    assert name == "image-toolkit.png" and mime == "image/png"
    assert result["output_format"] == "PNG"


def test_resize_16_bit_png_and_preserve_alpha_in_webp():
    grayscale = Image.new("I;16", (300, 150), 32768)
    source = io.BytesIO()
    grayscale.save(source, "PNG")
    _, (_, _, resized_data) = process_image(
        "depth.png", source.getvalue(), {"operation": "Resize", "max_width": "120"})
    with Image.open(io.BytesIO(resized_data)) as output:
        assert output.size == (120, 60)

    transparent = Image.new("RGBA", (20, 10), (255, 0, 0, 0))
    source = io.BytesIO()
    transparent.save(source, "PNG")
    _, (_, _, webp_data) = process_image(
        "alpha.png", source.getvalue(), {"operation": "Convert", "format": "WEBP"})
    with Image.open(io.BytesIO(webp_data)) as output:
        assert output.format == "WEBP" and output.mode == "RGBA"
        assert output.getpixel((0, 0))[3] == 0


@pytest.mark.parametrize("name,data,options,message", [
    ("image.jpg", sample_image(), {"operation": "Compress"}, "format does not match"),
    ("image.png", b"not an image", {"operation": "Compress"}, "readable"),
    ("image.png", sample_image(), {"operation": "Resize", "max_width": "9000"}, "max width"),
    ("image.png", sample_image(), {"operation": "Convert", "format": "SVG"}, "output format"),
])
def test_invalid_image_inputs(name, data, options, message):
    with pytest.raises(ValueError, match=message):
        process_image(name, data, options)


def test_image_api_upload_run_download_and_owner(client):
    source = sample_image()
    upload = client.post("/api/files", data={"file": (io.BytesIO(source), "sample.png")})
    assert upload.status_code == 201
    response = client.post("/api/tools/image-toolkit/run", json={
        "inputs": {"file": upload.json["id"]},
        "options": {"operation": "Convert", "format": "WEBP", "quality": "75"},
    })
    assert response.status_code == 200, response.json
    assert response.json["status"] == "done"
    result = response.json["result"]
    assert result["output_format"] == "WEBP"
    downloaded = client.get(f"/api/files/{result['file_id']}/download")
    assert downloaded.status_code == 200
    with Image.open(io.BytesIO(downloaded.data)) as image:
        assert image.format == "WEBP" and image.size == (400, 200)
    assert client.application.test_client().get(f"/api/files/{result['file_id']}/download").status_code == 404
