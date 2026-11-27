from __future__ import annotations

import httpx

from .config import Settings


class AiUnavailable(Exception):
    pass


class AiGateway:
    def __init__(self, settings: Settings):
        self.settings = settings

    @property
    def enabled(self) -> bool:
        return self.settings.ai_enabled and bool(self.settings.ai_base_url and self.settings.ai_api_key and self.settings.ai_model)

    def complete(self, system: str, user: str) -> tuple[str, dict]:
        if not self.enabled:
            raise AiUnavailable("AI provider is not configured")
        response = httpx.post(self.settings.ai_base_url.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {self.settings.ai_api_key}"},
            json={"model": self.settings.ai_model, "messages": [
                {"role": "system", "content": system}, {"role": "user", "content": user}]}, timeout=60)
        response.raise_for_status()
        payload = response.json()
        return payload["choices"][0]["message"]["content"], payload.get("usage", {})
