import hashlib
import hmac
import secrets
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from google.auth.exceptions import GoogleAuthError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel, ConfigDict, Field

from app.api.tenant_context import canonical_host
from app.core.config import settings
from app.db.session import tenant_session
from app.services.password_service import verify_password

router = APIRouter()
SESSION = "__Host-fm_session"
CHALLENGE = "__Host-fm_login"
CSRF = "__Host-fm_csrf"
DEV_SESSION = "fm_session"
DEV_CHALLENGE = "fm_login"
DEV_CSRF = "fm_csrf"


def session_cookie_name() -> str:
    return SESSION if settings.SESSION_COOKIE_SECURE else DEV_SESSION


def challenge_cookie_name() -> str:
    return CHALLENGE if settings.SESSION_COOKIE_SECURE else DEV_CHALLENGE


def csrf_cookie_name() -> str:
    return CSRF if settings.SESSION_COOKIE_SECURE else DEV_CSRF


def digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def tenant_id(host: str = Depends(canonical_host)) -> UUID:
    with psycopg.connect(settings.DATABASE_URL) as conn:
        row = conn.execute("SELECT public.lookup_tenant_hostname(%s)", (host,)).fetchone()
    if not row or not row[0]:
        raise HTTPException(404, "Not found")
    with tenant_session(settings.DATABASE_URL, row[0]) as conn:
        active = conn.execute("SELECT 1 FROM tenants WHERE id = %s AND status = 'active'", (row[0],)).fetchone()
    if not active:
        raise HTTPException(404, "Not found")
    return row[0]


def check_origin(request: Request):
    hosts = request.headers.getlist("host")
    origins = request.headers.getlist("origin")
    if len(hosts) != 1 or len(origins) != 1:
        raise HTTPException(403, "Invalid origin")
    raw_host = hosts[0].lower()
    raw_origin = origins[0].lower()
    allowed = {f"https://{raw_host}"}
    if not settings.SESSION_COOKIE_SECURE:
        allowed.add(f"http://{raw_host}")
    if raw_origin not in allowed:
        raise HTTPException(403, "Invalid origin")


def verify_google_token(token: str):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(503, "Login unavailable")
    try:
        claims = id_token.verify_oauth2_token(token, google_requests.Request(), settings.GOOGLE_CLIENT_ID)
    except (ValueError, GoogleAuthError):
        raise HTTPException(401, "Invalid identity token")
    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com") or not claims.get("sub"):
        raise HTTPException(401, "Invalid identity token")
    return claims


def set_cookie(response: Response, key: str, value: str, max_age: int, httponly: bool = True):
    response.set_cookie(
        key,
        value,
        max_age=max_age,
        secure=settings.SESSION_COOKIE_SECURE,
        httponly=httponly,
        samesite="strict" if settings.SESSION_COOKIE_SECURE else "lax",
        path="/",
    )


def clear_cookie(response: Response, key: str, httponly: bool = True):
    response.delete_cookie(
        key,
        path="/",
        secure=settings.SESSION_COOKIE_SECURE,
        httponly=httponly,
        samesite="strict" if settings.SESSION_COOKIE_SECURE else "lax",
    )


@router.post("/session/challenge")
def challenge(request: Request, response: Response, tid: UUID = Depends(tenant_id), host: str = Depends(canonical_host)):
    check_origin(request)
    nonce = secrets.token_urlsafe(32)
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        conn.execute(
            "INSERT INTO login_challenges (tenant_id, hostname, nonce_hash, expires_at) VALUES (%s, %s, %s, now() + interval '5 minutes')",
            (tid, host, digest(nonce)),
        )
    set_cookie(response, challenge_cookie_name(), nonce, 300)
    response.headers["Cache-Control"] = "no-store"
    return {"nonce": nonce}


def get_google_verifier():
    return verify_google_token


class LoginBody(BaseModel):
    id_token: str


class PasswordLoginBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


@router.post("/session/google")
def login(
    body: LoginBody,
    request: Request,
    response: Response,
    tid: UUID = Depends(tenant_id),
    host: str = Depends(canonical_host),
    verifier=Depends(get_google_verifier),
):
    check_origin(request)
    cookie_name = challenge_cookie_name()
    nonce = request.cookies.get(cookie_name, "")
    if not nonce or len(nonce) > 128:
        raise HTTPException(401, "Invalid login challenge")
    claims = verifier(body.id_token)
    if not isinstance(claims.get("nonce"), str) or not hmac.compare_digest(claims["nonce"], nonce):
        raise HTTPException(401, "Invalid login challenge")
    verified_email = claims.get("email").strip().lower() if claims.get("email_verified") is True and isinstance(claims.get("email"), str) else None
    display_name = claims.get("name")
    token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        consumed = conn.execute(
            "DELETE FROM login_challenges WHERE nonce_hash = %s AND hostname = %s AND expires_at > now() RETURNING nonce_hash",
            (digest(nonce), host),
        ).fetchone()
        if not consumed:
            raise HTTPException(401, "Invalid login challenge")
        existing = conn.execute("SELECT id FROM users WHERE google_subject = %s", (claims["sub"],)).fetchone()
        if existing:
            user = existing[0]
            conn.execute(
                "UPDATE users SET email = COALESCE(%s, email), display_name = COALESCE(%s, display_name) WHERE id = %s",
                (verified_email, display_name, user),
            )
        elif verified_email:
            by_email = conn.execute(
                "SELECT id FROM users WHERE lower(email) = %s AND google_subject IS NULL",
                (verified_email,),
            ).fetchone()
            if by_email:
                user = by_email[0]
                conn.execute(
                    "UPDATE users SET google_subject = %s, display_name = COALESCE(%s, display_name) WHERE id = %s",
                    (claims["sub"], display_name, user),
                )
            else:
                user = conn.execute(
                    "INSERT INTO users (id, google_subject, email, display_name) VALUES (%s, %s, %s, %s) RETURNING id",
                    (uuid4(), claims["sub"], verified_email, display_name),
                ).fetchone()[0]
        else:
            user = conn.execute(
                "INSERT INTO users (id, google_subject, email, display_name) VALUES (%s, %s, %s, %s) RETURNING id",
                (uuid4(), claims["sub"], None, display_name),
            ).fetchone()[0]
        conn.execute("SELECT public.claim_tenant_invitations(%s, %s)", (tid, user))
        conn.execute(
            "INSERT INTO app_sessions (token_hash, tenant_id, hostname, user_id, csrf_hash, expires_at) VALUES (%s, %s, %s, %s, %s, now() + interval '8 hours')",
            (digest(token), tid, host, user, digest(csrf)),
        )
    set_cookie(response, session_cookie_name(), token, 28800)
    set_cookie(response, csrf_cookie_name(), csrf, 28800, httponly=False)
    clear_cookie(response, cookie_name)
    response.headers["Cache-Control"] = "no-store"
    return {"authenticated": True}


@router.post("/session/password")
def login_with_password(
    body: PasswordLoginBody,
    request: Request,
    response: Response,
    tid: UUID = Depends(tenant_id),
    host: str = Depends(canonical_host),
):
    check_origin(request)
    normalized_email = body.email.strip().lower()
    token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        user_row = conn.execute(
            "SELECT id, password_hash FROM users WHERE lower(email) = %s",
            (normalized_email,),
        ).fetchone()
        if not user_row or not verify_password(body.password, user_row[1]):
            raise HTTPException(401, "Invalid email or password")
        user_id = user_row[0]
        member = conn.execute(
            "SELECT role FROM tenant_memberships WHERE tenant_id = %s AND user_id = %s AND role IN ('owner', 'admin')",
            (tid, user_id),
        ).fetchone()
        if not member:
            raise HTTPException(401, "Invalid email or password")
        conn.execute(
            "INSERT INTO app_sessions (token_hash, tenant_id, hostname, user_id, csrf_hash, expires_at) VALUES (%s, %s, %s, %s, %s, now() + interval '8 hours')",
            (digest(token), tid, host, user_id, digest(csrf)),
        )
    set_cookie(response, session_cookie_name(), token, 28800)
    set_cookie(response, csrf_cookie_name(), csrf, 28800, httponly=False)
    response.headers["Cache-Control"] = "no-store"
    return {"authenticated": True}


def authenticated(request: Request, tid: UUID = Depends(tenant_id), host: str = Depends(canonical_host)):
    token = request.cookies.get(session_cookie_name(), "")
    if not token or len(token) > 128:
        raise HTTPException(401, "Authentication required")
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = conn.execute(
            "SELECT user_id, csrf_hash FROM app_sessions WHERE token_hash = %s AND hostname = %s AND expires_at > now() AND revoked_at IS NULL",
            (digest(token), host),
        ).fetchone()
    if not row:
        raise HTTPException(401, "Authentication required")
    return tid, row[0], row[1], token


@router.get("/session")
def current_session(response: Response, auth=Depends(authenticated)):
    tid, user_id = auth[:2]
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = conn.execute(
            """SELECT u.email, u.display_name, m.role
               FROM users u
               LEFT JOIN tenant_memberships m ON m.tenant_id = %s AND m.user_id = u.id
               WHERE u.id = %s""",
            (tid, user_id),
        ).fetchone()
    response.headers["Cache-Control"] = "no-store"
    return {
        "authenticated": True,
        "user_id": str(user_id),
        "email": row[0] if row else None,
        "display_name": row[1] if row else None,
        "role": row[2] if row else None,
    }


def require_csrf(request: Request, auth) -> None:
    check_origin(request)
    value = request.headers.get("x-csrf-token", "")
    if not value or len(value) > 128 or not hmac.compare_digest(digest(value), auth[2]):
        raise HTTPException(403, "Invalid CSRF token")


@router.delete("/session", status_code=204)
def logout(request: Request, response: Response, auth=Depends(authenticated)):
    require_csrf(request, auth)
    with tenant_session(settings.DATABASE_URL, auth[0]) as conn:
        conn.execute("UPDATE app_sessions SET revoked_at = now() WHERE token_hash = %s", (digest(auth[3]),))
    clear_cookie(response, session_cookie_name(), httponly=True)
    clear_cookie(response, csrf_cookie_name(), httponly=False)
    response.headers["Cache-Control"] = "no-store"


@router.get("/events/{event_id}")
def get_event(event_id: UUID, response: Response, auth=Depends(authenticated)):
    tid, user_id, _, _ = auth
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = conn.execute(
            """SELECT e.id, e.name, e.slug, e.status FROM events e
               WHERE e.id = %s AND (EXISTS (SELECT 1 FROM tenant_memberships m WHERE m.tenant_id = e.tenant_id AND m.user_id = %s AND m.role IN ('owner','admin'))
                 OR (e.status = 'published' AND EXISTS (SELECT 1 FROM event_participations p WHERE p.tenant_id = e.tenant_id AND p.event_id = e.id AND p.user_id = %s)))""",
            (event_id, user_id, user_id),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Not found")
    response.headers["Cache-Control"] = "no-store"
    return dict(zip(("id", "name", "slug", "status"), row))
