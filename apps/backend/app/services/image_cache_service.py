import asyncio
import logging
import os
import uuid
from collections.abc import Iterable
from io import BytesIO
from pathlib import Path

import httpx
from PIL import Image, ImageOps

from app.core.config import settings

logger = logging.getLogger(__name__)

IMAGE_VARIANT_WIDTHS: dict[str, int] = {
    "thumb": 480,
    "preview": 1080,
}

IMAGE_CACHE_HEADERS: dict[str, str] = {
    "Cache-Control": "public, max-age=604800, immutable",
}


PREWARM_CONCURRENCY = 4
PREWARM_QUEUE_LIMIT = 48
PREWARM_TIMEOUT_SECONDS = 2.0


class ImageCacheService:
    def __init__(self, cache_dir: str = settings.THUMBNAIL_CACHE_DIR):
        self.cache_dir = Path(cache_dir)
        self._client: httpx.AsyncClient | None = None
        self._prewarm_client: httpx.AsyncClient | None = None
        self._pending: dict[tuple[str, str], str | None] = {}
        self._inflight: dict[tuple[str, str], asyncio.Task[Path | None]] = {}
        self._warming: set[tuple[str, str]] = set()
        self._visible_waiters = 0
        self._closing = False

    def get_cache_path(self, file_id: str, variant: str) -> Path:
        return self.cache_dir / variant / f"{file_id}.jpg"

    def get_http_client(self, *, speculative: bool = False) -> httpx.AsyncClient:
        client = self._prewarm_client if speculative else self._client
        if client is None or client.is_closed:
            max_connections = PREWARM_CONCURRENCY if speculative else 40
            max_keepalive_connections = PREWARM_CONCURRENCY if speculative else 20
            client = httpx.AsyncClient(
                follow_redirects=True,
                timeout=20.0,
                limits=httpx.Limits(
                    max_connections=max_connections, max_keepalive_connections=max_keepalive_connections
                ),
            )
            if speculative:
                self._prewarm_client = client
            else:
                self._client = client
        return client

    async def close(self) -> None:
        self._closing = True
        self._pending.clear()
        try:
            tasks = tuple(self._inflight.values())
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            await asyncio.gather(
                *(
                    client.aclose()
                    for client in (self._client, self._prewarm_client)
                    if client is not None and not client.is_closed
                )
            )
        finally:
            self._inflight.clear()
            self._warming.clear()
            self._client = self._prewarm_client = None
            self._closing = False

    @staticmethod
    def resize_to_jpeg(raw_bytes: bytes, max_width: int, quality: int = 82) -> bytes:
        image = Image.open(BytesIO(raw_bytes))
        image = ImageOps.exif_transpose(image)
        if image.mode != "RGB":
            image = image.convert("RGB")
        if max(image.size) > max_width:
            image.thumbnail((max_width, max_width), Image.LANCZOS)
        output = BytesIO()
        image.save(output, format="JPEG", quality=quality, optimize=True, progressive=True)
        return output.getvalue()

    def save_variant_bytes(self, file_id: str, variant: str, data: bytes) -> Path:
        target = self.get_cache_path(file_id, variant)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = target.parent / f".{file_id}.{uuid.uuid4().hex}.tmp"
        tmp_path.write_bytes(data)
        os.replace(tmp_path, target)
        return target

    async def _fetch_candidate_image(
        self,
        url: str,
        headers: dict[str, str] | None = None,
        *,
        speculative: bool,
    ) -> tuple[bytes, str] | None:
        client = self.get_http_client(speculative=speculative)
        try:
            response = await client.get(url, headers=headers)
        except Exception:
            return None
        content_type = response.headers.get("content-type", "").lower()
        if response.status_code != 200 or not content_type.startswith("image/"):
            return None
        if not response.content:
            return None
        return response.content, content_type

    async def _fetch_variant_bytes(
        self,
        file_id: str,
        variant: str,
        access_token: str | None = None,
        *,
        speculative: bool,
    ) -> bytes | None:
        width = IMAGE_VARIANT_WIDTHS[variant]
        if access_token:
            api_url = settings.DRIVE_API_FILE_MEDIA_URL.format(file_id=file_id)
            fetched = await self._fetch_candidate_image(
                api_url,
                headers={"Authorization": f"Bearer {access_token}"},
                speculative=speculative,
            )
            if fetched is not None:
                raw_bytes, _ = fetched
                return await asyncio.to_thread(self.resize_to_jpeg, raw_bytes, width)

        thumbnail_candidates = (
            settings.DRIVE_FAST_THUMBNAIL_URL.format(file_id=file_id, width=width),
            settings.DRIVE_THUMBNAIL_SIZE_URL.format(file_id=file_id, width=width),
        )
        for url in thumbnail_candidates:
            fetched = await self._fetch_candidate_image(url, speculative=speculative)
            if fetched is not None:
                raw_bytes, content_type = fetched
                if "jpeg" in content_type or "jpg" in content_type:
                    return raw_bytes
                return await asyncio.to_thread(self.resize_to_jpeg, raw_bytes, width)

        fallback_url = settings.DRIVE_PUBLIC_DOWNLOAD_URL.format(file_id=file_id)
        fetched = await self._fetch_candidate_image(fallback_url, speculative=speculative)
        if fetched is not None:
            raw_bytes, _ = fetched
            return await asyncio.to_thread(self.resize_to_jpeg, raw_bytes, width)
        return None

    def _cached_variant(self, key: tuple[str, str]) -> Path | None:
        path = self.get_cache_path(*key)
        try:
            return path if path.is_file() and path.stat().st_size > 0 else None
        except FileNotFoundError:
            return None

    def _start_fetch(
        self, key: tuple[str, str], access_token: str | None, *, speculative: bool
    ) -> asyncio.Task[Path | None]:
        task = asyncio.create_task(self._fetch_and_cache(key, access_token, speculative=speculative))
        self._inflight[key] = task
        if speculative:
            self._warming.add(key)
        return task

    async def _fetch_and_cache(
        self, key: tuple[str, str], access_token: str | None, *, speculative: bool
    ) -> Path | None:
        try:
            async with asyncio.timeout(PREWARM_TIMEOUT_SECONDS if speculative else None):
                data = await self._fetch_variant_bytes(*key, access_token, speculative=speculative)
                return self.save_variant_bytes(*key, data) if data else None
        except TimeoutError:
            return None
        except Exception as exc:
            logger.warning("Could not cache image variant %s for %s (%s)", key[1], key[0], type(exc).__name__)
            return None
        finally:
            self._inflight.pop(key, None)
            self._warming.discard(key)
            self._drain_prewarm_queue()

    def _drain_prewarm_queue(self) -> None:
        if self._closing or self._visible_waiters:
            return
        while self._pending and len(self._warming) < PREWARM_CONCURRENCY:
            key = next(iter(self._pending))
            token = self._pending.pop(key)
            if key not in self._inflight and not self._cached_variant(key):
                self._start_fetch(key, token, speculative=True)

    async def get_or_fetch_variant(
        self,
        file_id: str,
        variant: str,
        access_token: str | None = None,
    ) -> Path | None:
        if variant not in IMAGE_VARIANT_WIDTHS or self._closing:
            return None
        key = (file_id, variant)
        if cached := self._cached_variant(key):
            return cached

        self._visible_waiters += 1
        self._pending.pop(key, None)
        try:
            if task := self._inflight.get(key):
                was_warming = key in self._warming
                result = await asyncio.shield(task)
                if result is not None or not was_warming or self._closing:
                    return result
                if cached := self._cached_variant(key):
                    return cached
            task = self._inflight.get(key) or self._start_fetch(key, access_token, speculative=False)
            return await asyncio.shield(task)
        finally:
            self._visible_waiters -= 1
            self._drain_prewarm_queue()

    async def enqueue_prewarm(self, file_ids: Iterable[str], access_token: str | None) -> None:
        if self._closing:
            return
        for file_id in file_ids:
            if len(self._pending) >= PREWARM_QUEUE_LIMIT:
                break
            key = (file_id, "thumb")
            if key not in self._pending and key not in self._inflight and not self._cached_variant(key):
                self._pending[key] = access_token
        self._drain_prewarm_queue()


image_cache_service = ImageCacheService()
