from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlsplit


def validate_web_url(value: object) -> str:
    if not isinstance(value, str):
        raise ValueError("Enter a valid HTTP or HTTPS URL.")
    url = value.strip()
    if len(url) > 2048 or not url or any(ord(char) < 32 for char in url) or "\\" in url:
        raise ValueError("Enter a valid HTTP or HTTPS URL.")
    try:
        parsed = urlsplit(url)
        port = parsed.port
        host = parsed.hostname
    except ValueError:
        raise ValueError("Enter a valid HTTP or HTTPS URL.") from None
    if parsed.scheme not in {"http", "https"} or not host or parsed.username or parsed.password or not parsed.netloc:
        raise ValueError("Enter a valid HTTP or HTTPS URL.")
    if port is not None and not 1 <= port <= 65535:
        raise ValueError("Enter a valid HTTP or HTTPS URL.")
    return url


def public_addresses(url: str) -> list[str]:
    parsed = urlsplit(validate_web_url(url))
    host = parsed.hostname
    assert host is not None
    try:
        addresses = {item[4][0] for item in socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)}
    except OSError:
        raise ValueError("The website hostname could not be resolved.") from None
    if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
        raise ValueError("Website audit accepts only public websites.")
    return sorted(addresses)
