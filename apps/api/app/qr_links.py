from __future__ import annotations

import io

import qrcode


def make_qr(short_url: str) -> bytes:
    image = qrcode.make(short_url, box_size=10, border=4)
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()
