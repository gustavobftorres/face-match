import hmac

from starlette.responses import PlainTextResponse

from app.core.config import settings

SECRET_HEADER = b"x-origin-verify"
PROTOCOL_HEADER = b"x-forwarded-proto"
SCHEMES = {
    "http": {b"http": "http", b"https": "https"},
    "websocket": {b"http": "ws", b"https": "wss"},
}


def presents_valid_secret(headers: list[tuple[bytes, bytes]], secrets: list[bytes]) -> bool:
    presented = [value for name, value in headers if name == SECRET_HEADER]
    if len(presented) != 1:
        return False
    valid = False
    for secret in secrets:
        valid |= hmac.compare_digest(presented[0], secret)
    return valid


class OriginGate:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        secrets = [secret.encode() for secret in settings.ORIGIN_VERIFY_SECRETS]
        if scope["type"] not in SCHEMES or not secrets:
            return await self.app(scope, receive, send)
        if not presents_valid_secret(scope["headers"], secrets):
            if scope["type"] == "websocket":
                return await send({"type": "websocket.close", "code": 1008})
            return await PlainTextResponse("Forbidden", status_code=403)(scope, receive, send)
        forwarded = dict(scope)
        forwarded["headers"] = [(name, value) for name, value in scope["headers"] if name != SECRET_HEADER]
        protocols = [value.strip().lower() for name, value in scope["headers"] if name == PROTOCOL_HEADER]
        if len(protocols) == 1 and protocols[0] in SCHEMES[scope["type"]]:
            forwarded["scheme"] = SCHEMES[scope["type"]][protocols[0]]
        await self.app(forwarded, receive, send)
