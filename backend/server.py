"""
CTF Platform API - PostgreSQL Version
Integrated with RLabZ LMS (shared PostgreSQL database)

Features:
- PUBLIC CTF Platform (anyone can register, categories, challenges, leaderboard)
- LMS Student CTF (course-based challenges for enrolled students)
- Admin management (courses, modules, challenges, enrollments)
- Notification system
- Docker container support
"""

from fastapi import (
    FastAPI,
    APIRouter,
    HTTPException,
    Depends,
    Query,
    Body,
    WebSocket,
    WebSocketDisconnect,
    status,
    File,
    UploadFile,
    Form,
)
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from fastapi.middleware.trustedhost import TrustedHostMiddleware
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional, Dict, Any
import uuid
import asyncio
import json
import random
from datetime import datetime, timezone, timedelta
import bcrypt
import argon2  # LMS uses Argon2 for password hashing
import jwt
import asyncpg
import zipfile
import shutil
import hashlib
import time
import tempfile
import httpx
import smtplib
import secrets
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from judge_service import JudgeService

# Judge0's worker pool is the real bottleneck behind grading. Letting every
# request through at once only grows the queue past the poll budget, which
# turns healthy submissions into "pending". Cap in-flight batches instead.
JUDGE_CONCURRENCY = int(os.environ.get("JUDGE_CONCURRENCY", "8"))
_judge_semaphore: Optional[asyncio.Semaphore] = None


def get_judge_semaphore() -> asyncio.Semaphore:
    global _judge_semaphore
    if _judge_semaphore is None:
        _judge_semaphore = asyncio.Semaphore(JUDGE_CONCURRENCY)
    return _judge_semaphore


# ─── Coding "Run" guards ──────────────────────────────────────────────────────
# Run is interactive and cheap to repeat: editors re-run unchanged code, and
# students hammer it while a submission is queued. Submit is authoritative. So
# Run gets one in-flight slot per user and a short result cache, and Submit
# keeps the judge workers it needs.
RUN_CACHE_TTL_SECONDS = int(os.environ.get("RUN_CACHE_TTL_SECONDS", "60"))
RUN_CACHE_MAX_ENTRIES = int(os.environ.get("RUN_CACHE_MAX_ENTRIES", "500"))

_run_inflight: set = set()  # user_ids with a run in progress
_run_cache: Dict[str, tuple] = {}  # key -> (expires_at_monotonic, payload)



def _validate_coding_language(lang: str) -> str:
    """Normalize and reject a language Judge0 cannot run.

    Unknown languages used to be silently graded as C, which turns a correct
    solution into a wrong answer that looks like the student's fault.
    """
    norm = (lang or "c").lower().strip()
    try:
        JudgeService.get_language_id(norm)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Unsupported language: {lang}")
    return norm

def _run_cache_key(
    source_code: str,
    language: str,
    stdin: Optional[str],
    tests: List[Dict[str, Any]],
    time_limit_ms: int,
) -> str:
    payload = json.dumps(
        {
            "source": source_code,
            "language": language,
            "stdin": stdin,
            # Only the fields that change the program's behaviour. Admin-only
            # fields (points, is_hidden) are irrelevant for a run.
            "tests": [
                {"id": t.get("id"), "input": t.get("input"), "expected": t.get("expected")}
                for t in tests
            ],
            "time_limit_ms": time_limit_ms,
        },
        sort_keys=True,
    )
    return hashlib.sha256(payload.encode()).hexdigest()


def _run_cache_get(key: str) -> Optional[Dict[str, Any]]:
    entry = _run_cache.get(key)
    if not entry:
        return None
    expires_at, payload = entry
    if expires_at <= time.monotonic():
        _run_cache.pop(key, None)
        return None
    return payload


def _run_cache_put(key: str, payload: Dict[str, Any]) -> None:
    if len(_run_cache) >= RUN_CACHE_MAX_ENTRIES:
        # Bounded and short-lived; dropping everything is cheaper than an LRU
        # and never wrong.
        _run_cache.clear()
    _run_cache[key] = (time.monotonic() + RUN_CACHE_TTL_SECONDS, payload)


# Optional Docker support
try:
    import docker
    from docker.errors import DockerException

    docker_client = docker.from_env()
except (ImportError, Exception):
    docker_client = None
    logging.warning("Docker is not available. Container features will be disabled.")

# Load environment
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Database Configuration
DATABASE_URL = os.environ.get("DATABASE_URL")

# JWT Configuration
JWT_SECRET = os.environ.get("JWT_SECRET", "ctf-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = 24

# SMTP Configuration (for OTP emails)
SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", 587))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_FROM = os.environ.get("SMTP_FROM", "noreply@rajagiri.edu")
SMTP_FROM_NAME = os.environ.get("SMTP_FROM_NAME", "RLabZ CTF")

# Session Configuration
SESSION_EXPIRY_HOURS = 24  # Sessions expire after 24 hours
OTP_EXPIRY_MINUTES = 5  # OTP codes expire after 5 minutes
PASSWORD_RESET_EXPIRY_MINUTES = 60  # Password reset tokens expire after 60 minutes


# Logging
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)


# ===========================================
# DATABASE CONNECTION
# ===========================================


class Database:
    _pool: Optional[asyncpg.Pool] = None

    @classmethod
    async def get_pool(cls) -> asyncpg.Pool:
        if cls._pool is None:
            min_size = int(os.environ.get("DB_POOL_MIN", 5))
            max_size = int(os.environ.get("DB_POOL_MAX", 20))

            async def init_connection(conn):
                # Register uuid codec: asyncpg encodes/decodes uuid as str
                await conn.set_type_codec(
                    "uuid", encoder=str, decoder=str, schema="pg_catalog", format="text"
                )

            cls._pool = await asyncpg.create_pool(
                DATABASE_URL, min_size=min_size, max_size=max_size, init=init_connection
            )
        return cls._pool

    @classmethod
    async def close(cls):
        if cls._pool:
            await cls._pool.close()
            cls._pool = None


# ===========================================
# PYDANTIC MODELS
# ===========================================


# User Models
class UserLogin(BaseModel):
    email: EmailStr
    password: str
    force_login: bool = False  # If True, clears stale session and logs in


class UserRegister(BaseModel):
    """Public CTF registration"""

    username: str
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: str
    name: Optional[str] = None
    email: str
    score: int = 0
    role: str = "user"


class UserUpdate(BaseModel):
    """Admin update user (ban/unban, change role)"""

    is_banned: Optional[bool] = None
    role: Optional[str] = None


# Session & OTP Models
class ForceLogoutRequest(BaseModel):
    """Request to initiate force logout (sends OTP)"""

    email: EmailStr
    password: str


class OTPVerifyRequest(BaseModel):
    """Verify OTP and complete force logout"""

    email: EmailStr
    otp_code: str
    password: str  # Re-verify password for security


# Public CTF Models
class Hint(BaseModel):
    text: str
    cost: int = 10


class Question(BaseModel):
    question: str
    flag: str
    points: int = 25


class CategoryCreate(BaseModel):
    name: str
    description: str = ""
    icon: str = "🏴"
    color: str = "gray"


class ProfileUpdate(BaseModel):
    bio: Optional[str] = None
    social_links: Optional[Dict[str, str]] = None


class PublicChallengeCreate(BaseModel):
    category_id: str
    title: str
    description: str
    difficulty: str = "medium"  # easy, medium, hard
    points: int = 100
    flag: str
    author: Optional[str] = None  # Challenge builder/author name
    docker_image: Optional[str] = None
    docker_port: Optional[int] = None  # Deprecated - use ports instead
    ports: List[int] = []  # Ports to expose for players (e.g., [22, 80, 3000])
    github_repo: Optional[str] = None
    github_path: Optional[str] = None
    hints: List[Hint] = []
    questions: List[Question] = []
    tags: List[
        str
    ] = []  # Tags for filtering/display (e.g., "web", "crypto", "forensics")
    is_published: bool = True
    # Multi-container pack support
    challenge_pack_id: Optional[str] = (
        None  # ID of the challenge pack (for docker-compose based challenges)
    )
    is_multi_container: bool = False  # True if using a multi-container pack
    has_docker: bool = False  # True if this challenge has a lab environment
    # False hides the AttackBox for this challenge (and the backend refuses
    # to spawn one), so a challenge cannot be used to farm pods.
    allow_attackbox: bool = True
    # Coding Arena support
    is_coding_challenge: bool = False
    language: str = "c"
    starter_code: str = ""
    test_cases: List[Dict[str, Any]] = []
    time_limit_ms: int = 2000
    memory_limit_mb: int = 128


class CodingRunRequest(BaseModel):
    source_code: str
    language: str = "c"
    stdin: Optional[str] = ""


class CodingSubmitRequest(BaseModel):
    source_code: str
    language: str = "c"


class TeamJoinRequest(BaseModel):
    code: str


class TeamCreate(BaseModel):
    name: str
    max_members: int = 4


class TeamUpdate(BaseModel):
    name: Optional[str] = None
    max_members: Optional[int] = None


class TeamMemberAssign(BaseModel):
    user_id: str


class FlagSubmit(BaseModel):
    challenge_id: str
    flag: str


class QuestionSubmit(BaseModel):
    challenge_id: str
    question_index: int
    flag: str


class HintRequest(BaseModel):
    challenge_id: str
    hint_index: int


# Student Models
class StudentFlag(BaseModel):
    flag: str
    points: int = 50
    description: str = ""


class StudentChallengeCreate(BaseModel):
    title: str
    short_description: str = ""
    context: str = ""
    course_id: str
    module_id: str
    topic_number: int
    topic_name: str = ""
    is_capstone: bool = False
    docker_image: Optional[str] = None
    docker_compose: Optional[str] = None
    flags: List[StudentFlag] = []
    hints: List[dict] = []
    points: int = 100
    order: int = 0



# ===========================================
# HELPER FUNCTIONS
# ===========================================


def generate_uuid() -> str:
    return str(uuid.uuid4())


# Team codes are read aloud and typed by hand at check-in: no 0/O or 1/I.
TEAM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_team_code() -> str:
    return "".join(secrets.choice(TEAM_CODE_ALPHABET) for _ in range(6))


def slugify(text: str) -> str:
    """Generate a URL-friendly slug from text."""
    import re

    text = text.lower()
    text = re.sub(r"[^\w\s-]", "", text)
    text = re.sub(r"[\s_-]+", "-", text)
    text = text.strip("-")
    return text


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


# Create Argon2 password hasher (matches LMS settings)
argon2_hasher = argon2.PasswordHasher()


def verify_password(password: str, hashed: str) -> bool:
    """Verify password against hash. Supports both Argon2 (LMS) and bcrypt (CTF)."""
    try:
        # Try Argon2 first (LMS uses Argon2)
        if hashed.startswith("$argon2"):
            try:
                argon2_hasher.verify(hashed, password)
                return True
            except argon2.exceptions.VerifyMismatchError:
                return False
        # Fall back to bcrypt (CTF registered users)
        else:
            return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception as e:
        logger.error(f"Password verification error: {e}")
        return False


def create_token(user_id: str) -> str:
    payload = {
        "user_id": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRATION_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


SENSITIVE_AUDIT_KEYS = {
    "password",
    "token",
    "secret",
    "authorization",
    "cookie",
    "api_key",
    "key",
    "access_token",
    "refresh_token",
    "otp",
    "code",
    "session_token",
}


def _sanitize_audit_value(value: Any, depth: int = 0) -> Any:
    if depth > 3:
        return "[truncated]"
    if isinstance(value, dict):
        sanitized: Dict[str, Any] = {}
        for k, v in value.items():
            key_lower = str(k).lower()
            if key_lower in SENSITIVE_AUDIT_KEYS or any(
                s in key_lower for s in ["password", "token", "secret"]
            ):
                sanitized[str(k)] = "[redacted]"
            else:
                sanitized[str(k)] = _sanitize_audit_value(v, depth + 1)
        return sanitized
    if isinstance(value, list):
        return [_sanitize_audit_value(v, depth + 1) for v in value[:50]]
    if isinstance(value, (str, int, float, bool)) or value is None:
        if isinstance(value, str) and len(value) > 500:
            return value[:500] + "..."
        return value
    return str(value)


def _extract_audit_entity_type(request: Request) -> str:
    route = request.scope.get("route")
    route_path = getattr(route, "path", request.url.path)
    path = route_path.replace("/api/", "").lstrip("/")
    parts = [p for p in path.split("/") if p and not p.startswith("{")]
    if not parts:
        return "system"
    return "_".join(parts[:3])[:120]


def _extract_audit_entity_id(request: Request) -> Optional[str]:
    path_params = request.path_params or {}
    for key, value in path_params.items():
        if value is not None and key.lower().endswith("id"):
            return str(value)
    return None


def _extract_user_id_from_auth_header(request: Request) -> Optional[str]:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        return None
    token = auth.split(" ", 1)[1].strip()
    if not token:
        return None
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("user_id") or payload.get("sub")
        return str(user_id) if user_id else None
    except Exception:
        return None


async def create_audit_log(
    request: Request,
    action: str,
    status_code: int,
    changes: Optional[Dict[str, Any]] = None,
) -> None:
    try:
        pool = await Database.get_pool()
        user_id = _extract_user_id_from_auth_header(request)
        entity_type = _extract_audit_entity_type(request)
        entity_id = _extract_audit_entity_id(request)
        ip_address = request.client.host if request.client else None
        user_agent = request.headers.get("user-agent")

        payload: Dict[str, Any] = {
            "method": request.method,
            "path": request.url.path,
            "query": dict(request.query_params),
            "status_code": status_code,
        }
        if changes:
            payload["changes"] = _sanitize_audit_value(changes)

        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO audit_logs (id, "userId", action, "entityType", "entityId", changes, "ipAddress", "userAgent")
                VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
                """,
                str(uuid.uuid4()),
                user_id,
                action,
                entity_type,
                entity_id,
                json.dumps(payload),
                ip_address,
                user_agent,
            )
    except Exception as e:
        logger.warning(f"Audit logging skipped: {e}")


def generate_code(length: int = 8) -> str:
    """Generate a random code for enrollment"""
    import random
    import string

    return "".join(random.choices(string.ascii_uppercase + string.digits, k=length))

    if seconds < 60:
        return "just now"
    elif seconds < 3600:
        mins = int(seconds / 60)
        return f"{mins} minute{'s' if mins > 1 else ''} ago"
    elif seconds < 86400:
        hours = int(seconds / 3600)
        return f"{hours} hour{'s' if hours > 1 else ''} ago"
    else:
        days = int(seconds / 86400)
        return f"{days} day{'s' if days > 1 else ''} ago"


# ===========================================
# SESSION & OTP HELPERS
# ===========================================


def generate_otp() -> str:
    """Generate a 6-digit OTP code"""
    return "".join([str(secrets.randbelow(10)) for _ in range(6)])


def generate_session_token() -> str:
    """Generate a secure session token"""
    return secrets.token_urlsafe(32)


async def send_otp_email(email: str, otp_code: str, username: str = "User") -> bool:
    """Send OTP email for force logout verification"""
    if not SMTP_USER or not SMTP_PASS:
        logger.warning("SMTP not configured, OTP email skipped")
        logger.info(f"OTP for {email}: {otp_code}")  # Log for dev purposes
        return True  # Return True in dev mode

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"🔐 RLabZ CTF - Verification Code: {otp_code}"
        msg["From"] = f"{SMTP_FROM_NAME} <{SMTP_FROM}>"
        msg["To"] = email

        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f4f4f5; margin: 0; padding: 40px 20px;">
            <div style="max-width: 480px; margin: 0 auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
                <div style="background: linear-gradient(135deg, #18181b 0%, #3f3f46 100%); padding: 32px; text-align: center;">
                    <h1 style="color: white; margin: 0; font-size: 24px; font-weight: 600;">🔐 Session Verification</h1>
                </div>
                <div style="padding: 32px;">
                    <p style="color: #52525b; font-size: 15px; margin: 0 0 24px;">Hi {username},</p>
                    <p style="color: #52525b; font-size: 15px; margin: 0 0 24px;">
                        Someone is trying to log into your account from a new device. 
                        If this is you, use the verification code below to complete the login:
                    </p>
                    <div style="background: #f4f4f5; border-radius: 12px; padding: 24px; text-align: center; margin-bottom: 24px;">
                        <div style="font-size: 36px; font-weight: 700; color: #18181b; letter-spacing: 8px; font-family: monospace;">
                            {otp_code}
                        </div>
                        <p style="color: #71717a; font-size: 13px; margin: 12px 0 0;">
                            Code expires in 5 minutes
                        </p>
                    </div>
                    <p style="color: #71717a; font-size: 13px; margin: 0; padding-top: 16px; border-top: 1px solid #e4e4e7;">
                        ⚠️ If this wasn't you, someone has your password. Please change it immediately.
                    </p>
                </div>
                <div style="background: #fafafa; padding: 16px 32px; text-align: center; border-top: 1px solid #e4e4e7;">
                    <p style="color: #a1a1aa; font-size: 12px; margin: 0;">
                        RLabZ CTF Platform • ctf.rlabz.edu
                    </p>
                </div>
            </div>
        </body>
        </html>
        """

        text_content = f"""
        RLabZ CTF - Verification Code
        
        Hi {username},
        
        Someone is trying to log into your account from a new device.
        Your verification code is: {otp_code}
        
        This code expires in 5 minutes.
        
        If this wasn't you, please change your password immediately.
        """

        msg.attach(MIMEText(text_content, "plain"))
        msg.attach(MIMEText(html_content, "html"))

        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            server.login(SMTP_USER, SMTP_PASS)
            server.sendmail(SMTP_FROM, email, msg.as_string())

        logger.info(f"OTP email sent to {email}")
        return True

    except Exception as e:
        logger.error(f"Failed to send OTP email: {e}")
        return False


async def create_session(
    conn, user_id: str, session_token: str, request: Request = None
) -> str:
    """Create a new active session for user"""
    ip_address = request.client.host if request else "unknown"
    user_agent = (
        request.headers.get("user-agent", "unknown")[:500] if request else "unknown"
    )

    expires_at = datetime.now(timezone.utc) + timedelta(hours=SESSION_EXPIRY_HOURS)

    await conn.execute(
        """
        INSERT INTO ctf_active_sessions (user_id, session_token, ip_address, user_agent, expires_at)
        VALUES ($1, $2, $3, $4, $5)
    """,
        user_id,
        session_token,
        ip_address,
        user_agent,
        expires_at,
    )

    return session_token


async def get_active_session(conn, user_id: str) -> Optional[dict]:
    """Check if user has an active session"""
    # Clean up expired sessions first
    await conn.execute("""
        UPDATE ctf_active_sessions 
        SET is_active = false 
        WHERE expires_at < NOW() AND is_active = true
    """)

    # Also invalidate stale sessions (no activity for 2+ hours)
    # This prevents false positives from abandoned sessions
    await conn.execute("""
        UPDATE ctf_active_sessions 
        SET is_active = false 
        WHERE is_active = true 
        AND last_activity_at < NOW() - INTERVAL '2 hours'
    """)

    session = await conn.fetchrow(
        """
        SELECT id, session_token, ip_address, user_agent, created_at, last_activity_at
        FROM ctf_active_sessions
        WHERE user_id = $1 AND is_active = true AND expires_at > NOW()
        ORDER BY created_at DESC
        LIMIT 1
    """,
        user_id,
    )

    return dict(session) if session else None


async def invalidate_user_sessions(conn, user_id: str) -> int:
    """Invalidate all active sessions for a user (for force logout)"""
    result = await conn.execute(
        """
        UPDATE ctf_active_sessions 
        SET is_active = false 
        WHERE user_id = $1 AND is_active = true
    """,
        user_id,
    )

    # Extract count from result (e.g., "UPDATE 3")
    count = int(result.split()[-1]) if result else 0
    logger.info(f"Invalidated {count} sessions for user {user_id}")
    return count


async def invalidate_session_by_token(conn, session_token: str) -> bool:
    """Invalidate a specific session by token"""
    result = await conn.execute(
        """
        UPDATE ctf_active_sessions 
        SET is_active = false 
        WHERE session_token = $1 AND is_active = true
    """,
        session_token,
    )

    return "UPDATE 1" in result


async def create_otp(
    conn, user_id: str, email: str, purpose: str = "force_logout"
) -> str:
    """Create and store OTP code"""
    otp_code = generate_otp()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES)

    # Invalidate any existing OTPs for this user/purpose
    await conn.execute(
        """
        DELETE FROM ctf_otp_codes 
        WHERE user_id = $1 AND purpose = $2 AND is_used = false
    """,
        user_id,
        purpose,
    )

    await conn.execute(
        """
        INSERT INTO ctf_otp_codes (user_id, email, code, purpose, expires_at)
        VALUES ($1, $2, $3, $4, $5)
    """,
        user_id,
        email,
        otp_code,
        purpose,
        expires_at,
    )

    return otp_code


async def verify_otp(
    conn, user_id: str, otp_code: str, purpose: str = "force_logout"
) -> bool:
    """Verify OTP code"""
    otp = await conn.fetchrow(
        """
        SELECT id FROM ctf_otp_codes
        WHERE user_id = $1 AND code = $2 AND purpose = $3 
              AND is_used = false AND expires_at > NOW()
    """,
        user_id,
        otp_code,
        purpose,
    )

    if otp:
        # Mark as used
        await conn.execute(
            """
            UPDATE ctf_otp_codes SET is_used = true, used_at = NOW() WHERE id::text = $1
        """,
            otp["id"],
        )
        return True

    return False


def generate_reset_token() -> str:
    """Generate a secure password reset token (URL-safe)"""
    return secrets.token_urlsafe(32)


async def create_password_reset_token(conn, user_id: str, email: str) -> str:
    """Create and store password reset token"""
    token = generate_reset_token()
    expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=PASSWORD_RESET_EXPIRY_MINUTES
    )

    # Invalidate any existing reset tokens for this user
    await conn.execute(
        """
        DELETE FROM ctf_otp_codes 
        WHERE user_id = $1 AND purpose = 'password_reset' AND is_used = false
    """,
        user_id,
    )

    # Store token (using ctf_otp_codes table with purpose = 'password_reset')
    await conn.execute(
        """
        INSERT INTO ctf_otp_codes (user_id, email, code, purpose, expires_at)
        VALUES ($1, $2, $3, 'password_reset', $4)
    """,
        user_id,
        email,
        token,
        expires_at,
    )

    return token


async def verify_reset_token(conn, token: str) -> Optional[dict]:
    """Verify password reset token and return user info"""
    result = await conn.fetchrow(
        """
        SELECT o.id, o.user_id, o.email, u.name
        FROM ctf_otp_codes o
        JOIN users u ON u.id = o.user_id
        WHERE o.code = $1 AND o.purpose = 'password_reset'
              AND o.is_used = false AND o.expires_at > NOW()
    """,
        token,
    )

    return dict(result) if result else None


async def consume_reset_token(conn, token: str) -> bool:
    """Mark reset token as used"""
    result = await conn.execute(
        """
        UPDATE ctf_otp_codes SET is_used = true, used_at = NOW()
        WHERE code = $1 AND purpose = 'password_reset' AND is_used = false
    """,
        token,
    )
    return "UPDATE 1" in result


def send_password_reset_email(to_email: str, user_name: str, reset_token: str) -> bool:
    """Send password reset email with token link"""
    if not SMTP_USER or not SMTP_PASS:
        logger.warning("SMTP not configured - cannot send password reset email")
        return False

    try:
        reset_url = f"https://ctf.rlabz.edu/reset-password?token={reset_token}"

        msg = MIMEMultipart("alternative")
        msg["Subject"] = "Reset Your RLabZ Password"
        msg["From"] = f"{SMTP_FROM_NAME} <{SMTP_FROM}>"
        msg["To"] = to_email

        text_content = f"""
Hi {user_name},

You requested to reset your password for your RLabZ CTF account.

Click the link below to reset your password:
{reset_url}

This link will expire in 60 minutes.

If you didn't request this, you can safely ignore this email.

- The RLabZ Team
        """.strip()

        html_content = f"""
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f5f5f5;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: 0 auto; background-color: #ffffff;">
        <tr>
            <td style="padding: 40px 30px; text-align: center; background-color: #09090b;">
                <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700;">RLabZ CTF</h1>
            </td>
        </tr>
        <tr>
            <td style="padding: 40px 30px;">
                <h2 style="margin: 0 0 20px 0; color: #09090b; font-size: 20px;">Reset Your Password</h2>
                <p style="color: #4a4a4a; font-size: 16px; line-height: 1.6; margin: 0 0 20px 0;">
                    Hi {user_name},
                </p>
                <p style="color: #4a4a4a; font-size: 16px; line-height: 1.6; margin: 0 0 30px 0;">
                    You requested to reset your password for your RLabZ CTF account. Click the button below to set a new password:
                </p>
                <table width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                        <td style="text-align: center;">
                            <a href="{reset_url}" style="display: inline-block; padding: 14px 32px; background-color: #09090b; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 16px; border-radius: 8px;">
                                Reset Password
                            </a>
                        </td>
                    </tr>
                </table>
                <p style="color: #888888; font-size: 14px; line-height: 1.6; margin: 30px 0 0 0;">
                    This link will expire in <strong>60 minutes</strong>.
                </p>
                <p style="color: #888888; font-size: 14px; line-height: 1.6; margin: 10px 0 0 0;">
                    If you didn't request this, you can safely ignore this email.
                </p>
            </td>
        </tr>
        <tr>
            <td style="padding: 20px 30px; text-align: center; background-color: #fafafa; border-top: 1px solid #eaeaea;">
                <p style="color: #888888; font-size: 12px; margin: 0;">
                    © 2026 RLabZ. All rights reserved.
                </p>
            </td>
        </tr>
    </table>
</body>
</html>
        """.strip()

        msg.attach(MIMEText(text_content, "plain"))
        msg.attach(MIMEText(html_content, "html"))

        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            server.login(SMTP_USER, SMTP_PASS)
            server.send_message(msg)

        logger.info(f"Password reset email sent to {to_email}")
        return True

    except Exception as e:
        logger.error(f"Failed to send password reset email: {e}")
        return False


# ===========================================
# MIDDLEWARE CLASSES
# ===========================================


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        # Permissions Policy for added security
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=()"
        )
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app):
        super().__init__(app)
        self.rate_limit_records = {}
        self.limit = 300  # requests per window
        self.window = 60  # seconds (1 minute)

    async def dispatch(self, request: Request, call_next):
        # Exempt static files, documentation, or OPTIONS requests
        if (
            request.url.path.startswith(("/public", "/docs", "/openapi.json"))
            or request.method == "OPTIONS"
        ):
            return await call_next(request)

        client_ip = request.client.host
        current_time = int(asyncio.get_event_loop().time())
        window_start = current_time // self.window

        key = (client_ip, window_start)

        # Simple cleanup to prevent internal memory growth
        if len(self.rate_limit_records) > 10000:
            self.rate_limit_records.clear()

        count = self.rate_limit_records.get(key, 0)

        if count >= self.limit:
            return Response("Too Many Requests", status_code=429)

        self.rate_limit_records[key] = count + 1
        return await call_next(request)


class AuditLogMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if not request.url.path.startswith("/api"):
            return await call_next(request)

        if request.method == "OPTIONS":
            return await call_next(request)

        if request.url.path in {"/api/health", "/api/"}:
            return await call_next(request)

        try:
            content_length = int(request.headers.get("content-length", "0") or "0")
        except ValueError:
            content_length = 0

        extra_changes = {
            "content_type": request.headers.get("content-type"),
            "content_length": content_length,
        }

        response = await call_next(request)
        await create_audit_log(
            request=request,
            action=request.method,
            status_code=response.status_code,
            changes=extra_changes,
        )
        return response


# ===========================================
# FASTAPI APP SETUP
# ===========================================

app = FastAPI(
    title="RLabZ CTF Platform API",
    description="CTF Platform integrated with RLabZ LMS",
    version="2.0.0",
)

import mimetypes


# Note: This will be accessible at /api/uploads/... since api_router has /api prefix
# We'll add a direct app route too for backward compatibility
@app.get("/uploads/{file_path:path}")
async def serve_upload(file_path: str):
    """Serve uploaded files manually to avoid aiofiles dependency"""
    try:
        upload_dir = (ROOT_DIR / "uploads").resolve()
        file_location = (upload_dir / file_path).resolve()

        # Security check
        if not str(file_location).startswith(str(upload_dir)):
            raise HTTPException(status_code=403, detail="Access denied")

        if not file_location.exists() or not file_location.is_file():
            raise HTTPException(status_code=404, detail="File not found")

        mime_type, _ = mimetypes.guess_type(file_location)

        return FileResponse(
            path=file_location,
            media_type=mime_type or "application/octet-stream",
            filename=file_location.name,
        )
    except Exception as e:
        logger.error(f"Error serving file: {e}")
        raise HTTPException(status_code=404, detail="File not found")


from seo_routes import seo_router

api_router = APIRouter(prefix="/api")
app.include_router(seo_router, prefix="/api")
security = HTTPBearer()
security_optional = HTTPBearer(auto_error=False)


# Also serve uploads via api_router for frontend compatibility
@api_router.get("/uploads/{file_path:path}")
async def serve_upload_via_api(file_path: str):
    """Serve uploaded files via API path for frontend compatibility"""
    return await serve_upload(file_path)


# ===========================================
# AUTHENTICATION MIDDLEWARE
# ===========================================


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict:
    """Get current authenticated user from LMS database"""
    try:
        token = credentials.credentials
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("user_id")

        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            user = await conn.fetchrow(
                """
                SELECT u.id, u.name, u.email, u."ctfScore" as score,
                       u."isActive", u."isLocked" as is_banned,
                       u.avatar_url, u."createdAt" as created_at,
                       u.google_id, u.github_id, u.bio, u.social_links,
                       u."teamId" as team_id, t.name as team_name,
                       r.type as role_type
                FROM users u
                JOIN "Role" r ON u."roleId" = r.id
                LEFT JOIN ctf_teams t ON t.id = u."teamId"
                WHERE u.id::text = $1
            """,
                user_id,
            )

            if not user:
                raise HTTPException(status_code=401, detail="User not found")
            if (user["is_banned"] or not user["isActive"]) and user["role_type"] != "SUPERADMIN":
                raise HTTPException(status_code=403, detail="Account is suspended or banned")

            # Parse social_links JSON if it's a string
            social_links = {}
            if user.get("social_links"):
                try:
                    social_links = (
                        json.loads(user["social_links"])
                        if isinstance(user["social_links"], str)
                        else (user["social_links"] or {})
                    )
                except:
                    pass

            # Update session last_activity_at (heartbeat to keep session alive)
            await conn.execute(
                """
                UPDATE ctf_active_sessions 
                SET last_activity_at = NOW() 
                WHERE user_id = $1 AND is_active = true
            """,
                user_id,
            )

            role_map = {
                "SUPERADMIN": "superadmin",
                "ADMIN": "admin",
                "INSTRUCTOR": "admin",
                "STUDENT": "student",
                "CTF_USER": "user",
            }
            role = role_map.get(user["role_type"], "user")

            # Team gate: participants must join a team before using the
            # platform (the event runs in teams). Enforced here, not only in
            # the UI, so the API cannot be bypassed. Admins are exempt, and
            # auth/team endpoints must stay reachable for joining to work.
            if role == "user" and not user.get("team_id"):
                path = request.url.path
                if not (
                    path.startswith("/api/auth") or path.startswith("/api/teams")
                ):
                    raise HTTPException(
                        status_code=403,
                        detail="TEAM_REQUIRED: join a team first",
                    )

            return {
                "id": user["id"],
                "name": user["name"],
                "username": user["name"],  # Alias for frontend compatibility
                "email": user["email"],
                "score": user["score"] or 0,
                "role": role,
                "role_type": user["role_type"],  # Include for LMS integration
                "is_active": user["isActive"],
                "avatar_url": user["avatar_url"],
                "team_id": user.get("team_id"),
                "team_name": user.get("team_name"),
                "created_at": user["created_at"].isoformat()
                if user["created_at"]
                else None,
                "google_id": user.get("google_id"),
                "github_id": user.get("github_id"),
                "bio": user.get("bio") or "",
                "social_links": social_links,
            }
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def get_current_user_optional(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_optional),
) -> Optional[dict]:
    """Optional authentication for public pages"""
    if not credentials:
        return None
    try:
        return await get_current_user(request, credentials)
    except HTTPException as exc:
        # Do not swallow the team gate: a logged-in user without a team must
        # not reach the API just because an endpoint allows anonymous access.
        if exc.status_code == 403 and str(exc.detail).startswith("TEAM_REQUIRED"):
            raise
        return None
    except:
        return None


async def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    """Require admin or superadmin role"""
    if current_user.get("role") not in ["admin", "superadmin"]:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user


async def require_superadmin(current_user: dict = Depends(get_current_user)) -> dict:
    """Require superadmin role only"""
    if current_user.get("role") != "superadmin":
        raise HTTPException(status_code=403, detail="Superadmin access required")
    return current_user


# ===========================================
# BASIC ROUTES
# ===========================================


@api_router.get("/")
async def root():
    return {"message": "RLabZ CTF Platform API v2.0 (PostgreSQL)"}


@api_router.get("/health")
async def health():
    try:
        pool = await Database.get_pool()
        return {"status": "healthy", "database": "connected"}
    except Exception as e:
        return {"status": "unhealthy", "error": str(e)}


# ===========================================
# AUTH ROUTES (Uses LMS users)
# ===========================================


@api_router.post("/auth/login")
async def login(credentials: UserLogin, request: Request):
    """Login with LMS credentials - Single session enforcement"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        user = await conn.fetchrow(
            """
            SELECT u.id, u.name, u.email, u.password,
                   u."ctfScore" as score, u."isLocked" as is_banned,
                   u.avatar_url, u."teamId" as team_id, t.name as team_name,
                   r.type as role_type
            FROM users u
            JOIN "Role" r ON u."roleId" = r.id
            LEFT JOIN ctf_teams t ON t.id = u."teamId"
            WHERE LOWER(u.email) = LOWER($1)
        """,
            credentials.email,
        )

        if not user:
            raise HTTPException(status_code=401, detail="Invalid credentials")

        if not verify_password(credentials.password, user["password"]):
            raise HTTPException(status_code=401, detail="Invalid credentials")

        if user["is_banned"] and user["role_type"] != "SUPERADMIN":
            raise HTTPException(status_code=403, detail="Account is banned")

        # CTF Access Control
        # Allowed roles for CTF login:
        # - CTF_USER: Direct CTF platform users
        # - SUPERADMIN, ADMIN, INSTRUCTOR: Admins can access CTF for management
        # - STUDENT: Only if they have an active LMS enrollment with a linked CTF course

        allowed_ctf_roles = ["CTF_USER", "SUPERADMIN", "ADMIN", "INSTRUCTOR"]

        if user["role_type"] not in allowed_ctf_roles:
            if user["role_type"] == "STUDENT":
                # Check if student has any LMS enrollment with linked CTF course
                # OR has an active certification exam attempt (cert students get access too)
                has_ctf_access = await conn.fetchval(
                    """
                    SELECT EXISTS (
                        SELECT 1 
                        FROM enrollments e
                        JOIN courses c ON e."courseId" = c.id
                        JOIN ctf_courses cc ON cc."lmsCourseId" = c.id
                        WHERE e."userId"::text = $1 AND e.status = 'ACTIVE'
                    )
                """,
                    str(user["id"]),
                )


                if not has_ctf_access:
                    raise HTTPException(
                        status_code=403,
                        detail="LMS students need to be enrolled in a course with CTF challenges to access this platform. Please enroll through the LMS first.",
                    )
            else:
                raise HTTPException(
                    status_code=403,
                    detail="This account does not have CTF platform access.",
                )

        # Always clear any stale sessions to allow fresh login
        await conn.execute(
            "DELETE FROM ctf_active_sessions WHERE user_id::text = $1", str(user["id"])
        )

        # Map roles to CTF display roles
        role_map = {
            "SUPERADMIN": "superadmin",
            "ADMIN": "admin",
            "INSTRUCTOR": "admin",
            "STUDENT": "student",  # Students with LMS CTF enrollment
            "CTF_USER": "user",
        }

        # Create JWT token
        token = create_token(user["id"])

        # Create session token for tracking
        session_token = generate_session_token()
        await create_session(conn, user["id"], session_token, request)

        return {
            "token": token,
            "session_token": session_token,  # Return for logout purposes
            "user": {
                "id": user["id"],
                "name": user["name"],
                "username": user["name"],  # Alias for frontend compatibility
                "email": user["email"],
                "score": user["score"] or 0,
                "role": role_map.get(user["role_type"], "user"),
                "role_type": user[
                    "role_type"
                ],  # Include actual role type for LMS integration
                "team_id": user.get("team_id"),
                "team_name": user.get("team_name"),
                "avatar_url": user["avatar_url"],
            },
        }


@api_router.post("/auth/force-logout/request")
async def request_force_logout(data: ForceLogoutRequest):
    """Request OTP to force logout existing session"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Verify user exists and password is correct
        user = await conn.fetchrow(
            """
            SELECT u.id, u.name, u.email, u.password
            FROM users u
            WHERE LOWER(u.email) = LOWER($1)
        """,
            data.email,
        )

        if not user:
            raise HTTPException(status_code=401, detail="Invalid credentials")

        if not verify_password(data.password, user["password"]):
            raise HTTPException(status_code=401, detail="Invalid credentials")

        # Check if there's actually an active session
        active_session = await get_active_session(conn, user["id"])
        if not active_session:
            raise HTTPException(
                status_code=400,
                detail="No active session found. You can login directly.",
            )

        # Generate and send OTP
        otp_code = await create_otp(conn, user["id"], user["email"], "force_logout")
        email_sent = await send_otp_email(
            user["email"], otp_code, user["name"] or "User"
        )

        if not email_sent:
            raise HTTPException(
                status_code=500,
                detail="Failed to send verification email. Please try again.",
            )

        return {
            "success": True,
            "message": f"Verification code sent to {user['email'][:3]}***{user['email'].split('@')[0][-1]}@{user['email'].split('@')[1]}",
            "expires_in": OTP_EXPIRY_MINUTES * 60,  # In seconds
        }


@api_router.post("/auth/force-logout/verify")
async def verify_force_logout(data: OTPVerifyRequest, request: Request):
    """Verify OTP and complete force logout + new login"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Verify user and password again (security)
        user = await conn.fetchrow(
            """
            SELECT u.id, u.name, u.email, u.password,
                   u."ctfScore" as score, u.avatar_url,
                   r.type as role_type
            FROM users u
            JOIN "Role" r ON u."roleId" = r.id
            WHERE LOWER(u.email) = LOWER($1)
        """,
            data.email,
        )

        if not user:
            raise HTTPException(status_code=401, detail="Invalid credentials")

        if not verify_password(data.password, user["password"]):
            raise HTTPException(status_code=401, detail="Invalid credentials")

        # Verify OTP
        is_valid = await verify_otp(conn, user["id"], data.otp_code, "force_logout")
        if not is_valid:
            raise HTTPException(
                status_code=400, detail="Invalid or expired verification code"
            )

        # Invalidate all existing sessions
        await invalidate_user_sessions(conn, user["id"])

        # Create new session for this device
        token = create_token(user["id"])
        session_token = generate_session_token()
        await create_session(conn, user["id"], session_token, request)

        # Map roles
        role_map = {
            "SUPERADMIN": "superadmin",
            "ADMIN": "admin",
            "INSTRUCTOR": "admin",
            "STUDENT": "student",
            "CTF_USER": "user",
        }

        logger.info(
            f"Force logout completed for user {user['email']} from {request.client.host}"
        )

        return {
            "success": True,
            "token": token,
            "session_token": session_token,
            "user": {
                "id": user["id"],
                "name": user["name"],
                "username": user["name"],
                "email": user["email"],
                "score": user["score"] or 0,
                "role": role_map.get(user["role_type"], "user"),
                "role_type": user["role_type"],
                "avatar_url": user["avatar_url"],
            },
        }


@api_router.post("/auth/logout")
async def logout(request: Request, current_user: dict = Depends(get_current_user)):
    """Logout and invalidate session"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Get session token from request body or invalidate all user sessions
        try:
            body = await request.json()
            session_token = body.get("session_token")
            if session_token:
                await invalidate_session_by_token(conn, session_token)
            else:
                await invalidate_user_sessions(conn, current_user["id"])
        except:
            # If no body, invalidate all sessions
            await invalidate_user_sessions(conn, current_user["id"])

        return {"success": True, "message": "Logged out successfully"}


# Password Reset Request Model
class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(..., min_length=8)


@api_router.post("/auth/password-reset/request")
async def request_password_reset(data: PasswordResetRequest):
    """Request password reset - sends email with reset link"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Find user by email
        user = await conn.fetchrow(
            """
            SELECT id, name, email FROM users
            WHERE LOWER(email) = LOWER($1)
        """,
            data.email,
        )

        # Always return success to prevent email enumeration attacks
        if not user:
            logger.info(
                f"Password reset requested for non-existent email: {data.email}"
            )
            return {
                "success": True,
                "message": "If an account exists with this email, you will receive reset instructions.",
            }

        # Create reset token
        token = await create_password_reset_token(conn, user["id"], user["email"])

        # Send email
        email_sent = send_password_reset_email(user["email"], user["name"], token)

        if not email_sent:
            raise HTTPException(
                status_code=500,
                detail="Failed to send reset email. Please try again later.",
            )

        logger.info(f"Password reset requested for user {user['email']}")

        return {
            "success": True,
            "message": "If an account exists with this email, you will receive reset instructions.",
        }


@api_router.get("/auth/password-reset/verify")
async def verify_password_reset_token(token: str):
    """Verify if a password reset token is valid"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        result = await verify_reset_token(conn, token)

        if not result:
            raise HTTPException(
                status_code=400,
                detail="Invalid or expired reset link. Please request a new one.",
            )

        return {
            "valid": True,
            "email": result["email"][:3] + "***@" + result["email"].split("@")[1],
        }


@api_router.post("/auth/password-reset/confirm")
async def confirm_password_reset(data: PasswordResetConfirm):
    """Confirm password reset with token and new password"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Verify token
        token_data = await verify_reset_token(conn, data.token)

        if not token_data:
            raise HTTPException(
                status_code=400,
                detail="Invalid or expired reset link. Please request a new one.",
            )

        # Hash new password with Argon2 (LMS format)
        ph = argon2.PasswordHasher()
        hashed_password = ph.hash(data.new_password)

        # Update password
        await conn.execute(
            """
            UPDATE users SET password = $1 WHERE id::text = $2
        """,
            hashed_password,
            token_data["user_id"],
        )

        # Consume token
        await consume_reset_token(conn, data.token)

        # Invalidate all sessions for this user (security)
        await invalidate_user_sessions(conn, token_data["user_id"])

        logger.info(f"Password reset completed for user {token_data['email']}")

        return {
            "success": True,
            "message": "Password has been reset successfully. Please log in with your new password.",
        }


@api_router.get("/auth/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    """Get current user info"""
    return current_user


@api_router.patch("/auth/me")
@api_router.put("/auth/me")
async def update_me(
    data: ProfileUpdate, current_user: dict = Depends(get_current_user)
):
    """Update current user profile (bio, social links)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Build update query
        update_fields = []
        params = []
        idx = 1

        if data.bio is not None:
            update_fields.append(f"bio = ${idx}")
            params.append(data.bio)
            idx += 1

        if data.social_links is not None:
            update_fields.append(f"social_links = ${idx}")
            params.append(json.dumps(data.social_links))
            idx += 1

        if not update_fields:
            return current_user

        params.append(current_user["id"])

        await conn.execute(
            f"""
            UPDATE users 
            SET {", ".join(update_fields)}, "updatedAt" = NOW()
            WHERE id = ${idx}
        """,
            *params,
        )

        # Return updated usage
        return {**current_user, **data.dict(exclude_unset=True)}


@api_router.post("/auth/me/avatar")
async def upload_avatar(
    file: UploadFile = File(...), current_user: dict = Depends(get_current_user)
):
    """Upload user avatar"""
    # Validation: 5MB limit, image only
    if file.size and file.size > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 5MB)")

    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Invalid file type (image only)")

    pool = await Database.get_pool()

    # 1. Fetch current avatar for cleanup
    async with pool.acquire() as conn:
        old_avatar = await conn.fetchval(
            "SELECT avatar_url FROM users WHERE id::text = $1", current_user["id"]
        )

        # Cleanup old local file if it exists
        if old_avatar and (
            "/uploads/avatars/" in old_avatar or "/api/uploads/avatars/" in old_avatar
        ):
            try:
                old_filename = old_avatar.split("/avatars/")[-1]
                old_file_path = ROOT_DIR / "uploads" / "avatars" / old_filename
                if old_file_path.exists():
                    old_file_path.unlink()
                    logger.info(f"Cleaned up old avatar: {old_filename}")
            except Exception as e:
                logger.warning(f"Failed to cleanup old avatar: {e}")

    # 2. Save new file
    ext = file.filename.split(".")[-1]
    filename = f"{current_user['id']}_{int(datetime.now().timestamp())}.{ext}"

    # Ensure directory exists
    AVATARS_DIR = ROOT_DIR / "uploads" / "avatars"
    AVATARS_DIR.mkdir(parents=True, exist_ok=True)

    file_path = AVATARS_DIR / filename

    try:
        contents = await file.read()
        with open(file_path, "wb") as f:
            f.write(contents)

        # URL Construction
        backend_url = os.environ.get("BACKEND_URL", "")
        if backend_url:
            avatar_url = f"{backend_url}/api/uploads/avatars/{filename}"
        else:
            avatar_url = f"/api/uploads/avatars/{filename}"

        # 3. Update database
        async with pool.acquire() as conn:
            await conn.execute(
                "UPDATE users SET avatar_url = $1 WHERE id::text = $2",
                avatar_url,
                current_user["id"],
            )

        return {"avatar_url": avatar_url}

    except Exception as e:
        logger.error(f"Avatar upload failed: {e}")
        raise HTTPException(status_code=500, detail="Failed to save avatar")


@api_router.delete("/auth/me/avatar")
async def reset_avatar(current_user: dict = Depends(get_current_user)):
    """Delete custom avatar and revert to OAuth provider's avatar or LMS avatar"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Try to get user's OAuth avatar or LMS avatar as fallback
        # The `avatar` column is used by LMS, avatar_url by CTF
        try:
            user = await conn.fetchrow(
                """
                SELECT avatar_url, avatar, google_avatar, github_avatar
                FROM users WHERE id::text = $1
            """,
                current_user["id"],
            )
        except Exception:
            # Some columns don't exist, try simpler query
            try:
                user = await conn.fetchrow(
                    """
                    SELECT avatar_url, avatar FROM users WHERE id::text = $1
                """,
                    current_user["id"],
                )
            except Exception:
                user = await conn.fetchrow(
                    """
                    SELECT avatar_url FROM users WHERE id::text = $1
                """,
                    current_user["id"],
                )

        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Delete the custom avatar file if it's a local upload
        current_avatar = user.get("avatar_url") or ""
        if (
            "/uploads/avatars/" in current_avatar
            or "/api/uploads/avatars/" in current_avatar
        ):
            try:
                filename = current_avatar.split("/avatars/")[-1]
                file_path = ROOT_DIR / "uploads" / "avatars" / filename
                if file_path.exists():
                    file_path.unlink()
                    logger.info(f"Deleted avatar file: {filename}")
            except Exception as e:
                logger.warning(f"Failed to delete avatar file: {e}")

        # Determine the new avatar from various sources:
        # Priority: google_avatar > github_avatar > avatar (LMS) > null
        new_avatar = (
            user.get("google_avatar")
            or user.get("github_avatar")
            or user.get("avatar")  # LMS avatar field
            or None
        )

        await conn.execute(
            "UPDATE users SET avatar_url = $1 WHERE id::text = $2",
            new_avatar,
            current_user["id"],
        )

        return {"avatar_url": new_avatar}


# ===========================================
# TEAMS (participant joining + admin management)
# ===========================================


@api_router.get("/teams/me")
async def get_my_team(current_user: dict = Depends(get_current_user)):
    """The current user's team and its members (empty when not in a team)."""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        team = await conn.fetchrow(
            """
            SELECT t.id, t.name, t.code, t."maxMembers"
            FROM ctf_teams t
            JOIN users u ON u."teamId" = t.id
            WHERE u.id::text = $1
            """,
            current_user["id"],
        )
        if not team:
            return {"team": None, "members": []}
        members = await conn.fetch(
            'SELECT id, name, email FROM users WHERE "teamId" = $1 ORDER BY "createdAt"',
            team["id"],
        )
        return {
            "team": {
                "id": team["id"],
                "name": team["name"],
                "code": team["code"],
                "max_members": team["maxMembers"],
            },
            "members": [dict(m) for m in members],
        }


@api_router.post("/teams/join")
async def join_team(
    req: TeamJoinRequest, current_user: dict = Depends(get_current_user)
):
    """Join a team with the code handed out at check-in.

    One team per user and no leaving - an admin moves a user if needed.
    """
    code = (req.code or "").strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="Team code required")

    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            me = await conn.fetchrow(
                'SELECT "teamId" FROM users WHERE id::text = $1 FOR UPDATE',
                current_user["id"],
            )
            if me and me["teamId"]:
                raise HTTPException(status_code=409, detail="You are already in a team")
            # FOR UPDATE serializes concurrent joins to the same team so the
            # capacity check cannot be raced past.
            team = await conn.fetchrow(
                'SELECT id, name, "maxMembers" FROM ctf_teams WHERE code = $1 FOR UPDATE',
                code,
            )
            if not team:
                raise HTTPException(status_code=404, detail="Invalid team code")
            member_count = await conn.fetchval(
                'SELECT COUNT(*) FROM users WHERE "teamId" = $1', team["id"]
            )
            if member_count >= team["maxMembers"]:
                raise HTTPException(status_code=409, detail="This team is full")
            await conn.execute(
                'UPDATE users SET "teamId" = $1, "updatedAt" = NOW() WHERE id::text = $2',
                team["id"],
                current_user["id"],
            )
    return {"success": True, "team": {"id": team["id"], "name": team["name"]}}


# ---- admin team management ----


@api_router.get("/admin/teams")
async def admin_list_teams(admin: dict = Depends(require_admin)):
    """All teams with their members, plus users not in any team."""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        teams = await conn.fetch(
            'SELECT id, name, code, "maxMembers", "createdAt" FROM ctf_teams ORDER BY name'
        )
        members = await conn.fetch(
            'SELECT id, name, email, "teamId" FROM users WHERE "teamId" IS NOT NULL ORDER BY name'
        )
        unassigned = await conn.fetch(
            'SELECT id, name, email FROM users WHERE "teamId" IS NULL AND "isActive" = true ORDER BY name'
        )
    by_team: Dict[str, List[dict]] = {}
    for m in members:
        by_team.setdefault(m["teamId"], []).append(
            {"id": m["id"], "name": m["name"], "email": m["email"]}
        )
    return {
        "teams": [
            {
                "id": t["id"],
                "name": t["name"],
                "code": t["code"],
                "max_members": t["maxMembers"],
                "created_at": t["createdAt"].isoformat() if t["createdAt"] else None,
                "members": by_team.get(t["id"], []),
            }
            for t in teams
        ],
        "unassigned_users": [dict(u) for u in unassigned],
    }


@api_router.post("/admin/teams")
async def admin_create_team(data: TeamCreate, admin: dict = Depends(require_admin)):
    name = (data.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Team name required")
    max_members = max(1, min(int(data.max_members or 4), 20))
    team_id = generate_uuid()
    code = generate_team_code()
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        try:
            await conn.execute(
                """
                INSERT INTO ctf_teams (id, name, code, "maxMembers", "createdAt", "updatedAt")
                VALUES ($1, $2, $3, $4, NOW(), NOW())
                """,
                team_id,
                name,
                code,
                max_members,
            )
        except asyncpg.UniqueViolationError:
            raise HTTPException(
                status_code=409, detail="A team with that name already exists"
            )
        await _record_admin_audit(
            conn, admin["id"], "team.create", "team", team_id, {"name": name}
        )
    return {"id": team_id, "name": name, "code": code, "max_members": max_members}


@api_router.put("/admin/teams/{team_id}")
async def admin_update_team(
    team_id: str, data: TeamUpdate, admin: dict = Depends(require_admin)
):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        team = await conn.fetchrow(
            'SELECT id, name, "maxMembers" FROM ctf_teams WHERE id::text = $1', team_id
        )
        if not team:
            raise HTTPException(status_code=404, detail="Team not found")
        name = (data.name or "").strip() if data.name is not None else team["name"]
        if not name:
            raise HTTPException(status_code=400, detail="Team name required")
        max_members = team["maxMembers"]
        if data.max_members is not None:
            count = await conn.fetchval(
                'SELECT COUNT(*) FROM users WHERE "teamId" = $1', team_id
            )
            max_members = max(1, min(int(data.max_members), 20))
            if max_members < count:
                raise HTTPException(
                    status_code=400,
                    detail=f"Team has {count} member(s); max_members cannot be lower",
                )
        try:
            await conn.execute(
                'UPDATE ctf_teams SET name = $1, "maxMembers" = $2, "updatedAt" = NOW() WHERE id::text = $3',
                name,
                max_members,
                team_id,
            )
        except asyncpg.UniqueViolationError:
            raise HTTPException(
                status_code=409, detail="A team with that name already exists"
            )
        await _record_admin_audit(
            conn, admin["id"], "team.update", "team", team_id,
            {"name": name, "max_members": max_members},
        )
    return {"success": True}


@api_router.delete("/admin/teams/{team_id}")
async def admin_delete_team(team_id: str, admin: dict = Depends(require_admin)):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            team = await conn.fetchrow(
                'SELECT id, name FROM ctf_teams WHERE id::text = $1', team_id
            )
            if not team:
                raise HTTPException(status_code=404, detail="Team not found")
            await conn.execute(
                'UPDATE users SET "teamId" = NULL, "updatedAt" = NOW() WHERE "teamId" = $1',
                team_id,
            )
            await conn.execute('DELETE FROM ctf_teams WHERE id::text = $1', team_id)
            await _record_admin_audit(
                conn, admin["id"], "team.delete", "team", team_id,
                {"name": team["name"]},
            )
    return {"success": True}


@api_router.post("/admin/teams/{team_id}/regenerate-code")
async def admin_regenerate_team_code(
    team_id: str, admin: dict = Depends(require_admin)
):
    code = generate_team_code()
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        res = await conn.execute(
            'UPDATE ctf_teams SET code = $1, "updatedAt" = NOW() WHERE id::text = $2',
            code,
            team_id,
        )
        if res == "UPDATE 0":
            raise HTTPException(status_code=404, detail="Team not found")
        await _record_admin_audit(
            conn, admin["id"], "team.code.regenerate", "team", team_id
        )
    return {"code": code}


@api_router.post("/admin/teams/{team_id}/members")
async def admin_add_team_member(
    team_id: str, data: TeamMemberAssign, admin: dict = Depends(require_admin)
):
    """Assign a user to a team. Admins can move a user between teams."""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            team = await conn.fetchrow(
                'SELECT id, name, "maxMembers" FROM ctf_teams WHERE id::text = $1 FOR UPDATE',
                team_id,
            )
            if not team:
                raise HTTPException(status_code=404, detail="Team not found")
            user = await conn.fetchrow(
                'SELECT id, "teamId" FROM users WHERE id::text = $1', data.user_id
            )
            if not user:
                raise HTTPException(status_code=404, detail="User not found")
            if str(user["teamId"] or "") == team_id:
                return {"success": True, "message": "Already in this team"}
            count = await conn.fetchval(
                'SELECT COUNT(*) FROM users WHERE "teamId" = $1', team_id
            )
            if count >= team["maxMembers"]:
                raise HTTPException(status_code=409, detail="This team is full")
            await conn.execute(
                'UPDATE users SET "teamId" = $1, "updatedAt" = NOW() WHERE id::text = $2',
                team_id,
                data.user_id,
            )
            await _record_admin_audit(
                conn, admin["id"], "team.member.add", "team", team_id,
                {"user_id": data.user_id, "from_team": user["teamId"]},
            )
    return {"success": True}


@api_router.delete("/admin/teams/{team_id}/members/{user_id}")
async def admin_remove_team_member(
    team_id: str, user_id: str, admin: dict = Depends(require_admin)
):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        res = await conn.execute(
            'UPDATE users SET "teamId" = NULL, "updatedAt" = NOW() WHERE id::text = $1 AND "teamId"::text = $2',
            user_id,
            team_id,
        )
        if res == "UPDATE 0":
            raise HTTPException(
                status_code=404, detail="User is not in this team"
            )
        await _record_admin_audit(
            conn, admin["id"], "team.member.remove", "team", team_id,
            {"user_id": user_id},
        )
    return {"success": True}


# ===========================================
# PUBLIC CTF: REGISTRATION
# ===========================================


@api_router.post("/auth/register")
async def register(user_data: UserRegister):
    """Register a new CTF user (public CTF platform)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Check if user exists
        existing = await conn.fetchrow(
            "SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR name = $2",
            user_data.email,
            user_data.username,
        )
        if existing:
            raise HTTPException(status_code=400, detail="User already exists")

        # Get CTF_USER role
        role = await conn.fetchrow("SELECT id FROM \"Role\" WHERE type = 'CTF_USER'")
        if not role:
            # Create CTF_USER role if not exists
            role_id = generate_uuid()
            await conn.execute(
                """
                INSERT INTO "Role" (id, name, type, "createdAt", "updatedAt")
                VALUES ($1, 'CTF User', 'CTF_USER', NOW(), NOW())
            """,
                role_id,
            )
        else:
            role_id = role["id"]

        # Create user
        user_id = generate_uuid()
        await conn.execute(
            """
            INSERT INTO users (
                id, name, email, password, "roleId",
                "isActive", "isVerified", "ctfScore",
                "createdAt", "updatedAt", "passwordChangedAt"
            ) VALUES ($1, $2, $3, $4, $5, true, true, 0, NOW(), NOW(), NOW())
        """,
            user_id,
            user_data.username,
            user_data.email,
            hash_password(user_data.password),
            role_id,
        )

        token = create_token(user_id)

        return {
            "token": token,
            "user": {
                "id": user_id,
                "name": user_data.username,
                "username": user_data.username,  # Alias for frontend
                "email": user_data.email,
                "score": 0,
                "role": "user",
                "team_id": None,
                "team_name": None,
            },
        }



# ===========================================
# PUBLIC CTF: CATEGORIES
# ===========================================


@api_router.get("/categories")
async def get_categories():
    """Get all public CTF categories"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        categories = await conn.fetch("""
            SELECT id, name, description, icon, color, "orderIndex"
            FROM ctf_categories
            WHERE "isActive" = true
            ORDER BY "orderIndex"
        """)
        return [dict(c) for c in categories]


# ===========================================
# PUBLIC CTF: CHALLENGES
# ===========================================


@api_router.get("/challenges")
async def get_challenges(
    category_id: Optional[str] = None,
    user: Optional[dict] = Depends(get_current_user_optional),
):
    """Get all public CTF challenges with solve status in one query"""
    user_id = user["id"] if user else None
    pool = await Database.get_pool()

    query = """
        SELECT 
            c.id, c."categoryId", c.title, c.description, c.difficulty, 
            c.points, c."dockerImage", c.hints, c.questions, c.solves, c."isPublished", c.tags, c."hasDocker",
            c."allowAttackbox", c."isCodingChallenge", c.language,
            EXISTS(
                SELECT 1 FROM ctf_public_progress p 
                WHERE p."challengeId" = c.id AND p."userId" = $1 AND p.solved = true
            ) as is_solved
        FROM ctf_public_challenges c
        WHERE c."isPublished" = true
    """

    async with pool.acquire() as conn:
        if category_id:
            query += ' AND c."categoryId" = $2 ORDER BY c.points'
            challenges = await conn.fetch(query, user_id, category_id)
        else:
            query += " ORDER BY c.points"
            challenges = await conn.fetch(query, user_id)

        result = []
        for ch in challenges:
            # Parse hints (include text since hints are free)
            hints = []
            if ch.get("hints"):
                hint_data = (
                    json.loads(ch["hints"])
                    if isinstance(ch["hints"], str)
                    else ch["hints"]
                )
                hints = [{"text": h.get("text", ""), "cost": 0} for h in hint_data]

            # Parse questions (remove flags from response)
            questions = []
            if ch.get("questions"):
                q_data = (
                    json.loads(ch["questions"])
                    if isinstance(ch["questions"], str)
                    else ch["questions"]
                )
                questions = [
                    {"question": q.get("question"), "points": q.get("points", 25)}
                    for q in q_data
                ]

            # Calculate total points (base + questions)
            question_points = sum(q.get("points", 25) for q in questions)
            total_points = (ch["points"] or 0) + question_points

            # Parse tags
            tags = []
            if ch.get("tags"):
                tags = (
                    json.loads(ch["tags"])
                    if isinstance(ch["tags"], str)
                    else ch["tags"]
                )

            result.append(
                {
                    "id": ch["id"],
                    "category_id": ch["categoryId"],
                    "title": ch["title"],
                    "description": ch["description"],
                    "difficulty": ch["difficulty"].lower()
                    if ch["difficulty"]
                    else "medium",
                    "points": ch["points"] or 0,
                    "total_points": total_points,  # Base + questions
                    "is_solved": ch["is_solved"],
                    "docker_image": ch["dockerImage"],
                    "has_docker": ch.get("hasDocker", False),
                    "allow_attackbox": ch.get("allowAttackbox", True),
                    "is_coding_challenge": bool(ch.get("isCodingChallenge", False)),
                    "language": ch.get("language") or "c",
                    "hints": hints,
                    "questions": questions,
                    "tags": tags,
                    "solves": ch["solves"],
                }
            )
        return result


@api_router.get("/challenges/{challenge_id}")
async def get_challenge(
    challenge_id: str, current_user: dict = Depends(get_current_user)
):
    """Get challenge details with user progress"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        challenge = await conn.fetchrow(
            """
            SELECT id, "categoryId", title, description, difficulty,
                   points, "dockerImage", hints, questions, solves, flag, tags,
                   "hasDocker", "challengePackId", "isMultiContainer", author,
                   "allowAttackbox",
                   "isCodingChallenge", language, "starterCode", "testCases", "timeLimitMs", "memoryLimitMb"
            FROM ctf_public_challenges
            WHERE (id::text = $1 OR slug = $1) AND "isPublished" = true
        """,
            challenge_id,
        )

        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        # Use the actual UUID for subsequent queries
        challenge_id = str(challenge["id"])

        # Get user progress
        progress = await conn.fetchrow(
            """
            SELECT solved, "hintsUsed", "solvedQuestions", "scoreEarned"
            FROM ctf_public_progress
            WHERE "userId"::text = $1 AND "challengeId" = $2
        """,
            current_user["id"],
            challenge_id,
        )

        # Parse hints (always include text since hints are free)
        hints_data = (
            json.loads(challenge["hints"])
            if isinstance(challenge["hints"], str)
            else (challenge["hints"] or [])
        )
        hints_used = (
            list(progress["hintsUsed"]) if progress else []
        )  # Keep for user_progress
        hints = []
        for i, h in enumerate(hints_data):
            hints.append({"index": i, "text": h.get("text", ""), "cost": 0})

        # Parse questions
        questions_data = (
            json.loads(challenge["questions"])
            if isinstance(challenge["questions"], str)
            else (challenge["questions"] or [])
        )
        solved_questions = list(progress["solvedQuestions"]) if progress else []
        questions = [
            {
                "question": q.get("question"),
                "points": q.get("points", 25),
                "solved": i in solved_questions,
            }
            for i, q in enumerate(questions_data)
        ]

        # Parse test cases for student view (mask hidden tests)
        raw_tests = challenge.get("testCases") or []
        if isinstance(raw_tests, str):
            raw_tests = json.loads(raw_tests)
        student_tests = []
        for i, tc in enumerate(raw_tests or []):
            is_hidden = bool(tc.get("is_hidden", False))
            student_tests.append({
                "id": tc.get("id", i + 1),
                "is_hidden": is_hidden,
                "points": tc.get("points", 10),
                "input": "[Hidden Test Case]" if is_hidden else tc.get("input", ""),
                "expected": "[Hidden]" if is_hidden else tc.get("expected", ""),
            })

        # Check if challenge has a main flag (not empty/null)
        has_main_flag = bool(challenge["flag"] and challenge["flag"].strip())

        # Parse tags
        tags = []
        if challenge.get("tags"):
            tags = (
                json.loads(challenge["tags"])
                if isinstance(challenge["tags"], str)
                else challenge["tags"]
            )

        return {
            "id": challenge["id"],
            "category_id": challenge["categoryId"],
            "title": challenge["title"],
            "description": challenge["description"],
            "author": challenge.get("author"),  # Challenge author/builder
            "difficulty": challenge["difficulty"].lower()
            if challenge["difficulty"]
            else "medium",
            "points": challenge["points"],
            "docker_image": challenge["dockerImage"],
            "has_docker": challenge.get("hasDocker", False),
            "allow_attackbox": challenge.get("allowAttackbox", True),
            "challenge_pack_id": challenge.get("challengePackId"),
            "is_multi_container": challenge.get("isMultiContainer", False),
            "hints": hints,
            "questions": questions,
            "tags": tags,
            "solves": challenge["solves"],
            "has_main_flag": has_main_flag,
            "is_coding_challenge": bool(challenge.get("isCodingChallenge", False)),
            "language": challenge.get("language") or "c",
            "starter_code": challenge.get("starterCode") or "",
            "test_cases": student_tests,
            "time_limit_ms": challenge.get("timeLimitMs") or 2000,
            "memory_limit_mb": challenge.get("memoryLimitMb") or 128,
            "user_progress": {
                "solved": progress["solved"] if progress else False,
                "hints_used": hints_used,
                "solved_questions": solved_questions,
                "score_earned": progress["scoreEarned"] if progress else 0,
            },
        }


# ===========================================
# PUBLIC CTF: FLAG SUBMISSION
# ===========================================


@api_router.post("/submit")
async def submit_flag(
    submission: FlagSubmit, current_user: dict = Depends(get_current_user)
):
    """Submit a flag for a public CTF challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if await _is_event_frozen(conn):
            raise HTTPException(status_code=403, detail="Event is frozen; submissions are closed")
        # Get challenge (slug support)
        challenge = await conn.fetchrow(
            """
            SELECT id, flag, points, hints 
            FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            submission.challenge_id,
        )

        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        # Use canonical UUID
        challenge_id = str(challenge["id"])

        # Get current progress
        progress = await conn.fetchrow(
            """
            SELECT id, solved, "hintsUsed", "scoreEarned"
            FROM ctf_public_progress
            WHERE "userId"::text = $1 AND "challengeId" = $2
        """,
            current_user["id"],
            challenge_id,
        )

        # Already solved?
        if progress and progress["solved"]:
            return {"correct": True, "message": "Already solved", "points": 0}

        # Check flag
        if submission.flag.strip() != challenge["flag"].strip():
            return {"correct": False, "message": "Incorrect flag", "points": 0}

        # Calculate points (deduct hint costs)
        hints = (
            json.loads(challenge["hints"])
            if isinstance(challenge["hints"], str)
            else (challenge["hints"] or [])
        )
        hints_used = list(progress["hintsUsed"]) if progress else []
        hint_cost = sum(hints[i].get("cost", 0) for i in hints_used if i < len(hints))
        points_earned = max(challenge["points"] - hint_cost, 0)

        # Update or create progress
        if progress:
            await conn.execute(
                """
                UPDATE ctf_public_progress SET
                    solved = true, "scoreEarned" = $1, "solvedAt" = NOW(), "updatedAt" = NOW()
                WHERE id::text = $2
            """,
                points_earned,
                progress["id"],
            )
        else:
            await conn.execute(
                """
                INSERT INTO ctf_public_progress (
                    id, "userId", "challengeId", solved, "hintsUsed", 
                    "solvedQuestions", "scoreEarned", "solvedAt", "createdAt", "updatedAt"
                ) VALUES ($1, $2, $3, true, '{}', '{}', $4, NOW(), NOW(), NOW())
            """,
                generate_uuid(),
                current_user["id"],
                submission.challenge_id,
                points_earned,
            )

        # Update user score
        await conn.execute(
            """
            UPDATE users SET "ctfScore" = "ctfScore" + $1, "updatedAt" = NOW()
            WHERE id::text = $2
        """,
            points_earned,
            current_user["id"],
        )

        # Update solve count
        await conn.execute(
            """
            UPDATE ctf_public_challenges SET solves = solves + 1, "updatedAt" = NOW()
            WHERE id::text = $1
        """,
            challenge_id,
        )

        return {"correct": True, "message": "Correct flag!", "points": points_earned}


@api_router.post("/submit-question")
async def submit_question(
    submission: QuestionSubmit, current_user: dict = Depends(get_current_user)
):
    """Submit a question answer for multi-question challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if await _is_event_frozen(conn):
            raise HTTPException(status_code=403, detail="Event is frozen; submissions are closed")
        # Get challenge (slug support)
        challenge = await conn.fetchrow(
            """
            SELECT id, questions, points 
            FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            submission.challenge_id,
        )

        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        challenge_id = str(challenge["id"])
        questions = (
            json.loads(challenge["questions"])
            if isinstance(challenge["questions"], str)
            else (challenge["questions"] or [])
        )
        if submission.question_index >= len(questions):
            raise HTTPException(status_code=400, detail="Invalid question index")

        question = questions[submission.question_index]

        # Get or create progress
        progress = await conn.fetchrow(
            """
            SELECT id, "solvedQuestions", "scoreEarned"
            FROM ctf_public_progress
            WHERE "userId"::text = $1 AND "challengeId" = $2
        """,
            current_user["id"],
            challenge_id,
        )

        solved_questions = list(progress["solvedQuestions"]) if progress else []

        # Already solved?
        if submission.question_index in solved_questions:
            return {"correct": True, "message": "Already solved", "points": 0}

        # Check answer
        if submission.flag.strip() != question.get("flag", "").strip():
            return {"correct": False, "message": "Incorrect answer", "points": 0}

        points_earned = question.get("points", 25)
        solved_questions.append(submission.question_index)
        total_earned = (progress["scoreEarned"] if progress else 0) + points_earned

        # Challenge is only complete when ALL questions are answered
        all_questions_solved = len(solved_questions) >= len(questions)
        is_first_solve = len(solved_questions) == 1

        if progress:
            if all_questions_solved:
                # All questions solved - mark challenge as complete
                await conn.execute(
                    """
                    UPDATE ctf_public_progress SET
                        solved = true, "solvedQuestions" = $1, "scoreEarned" = $2, 
                        "solvedAt" = NOW(), "updatedAt" = NOW()
                    WHERE id::text = $3
                """,
                    solved_questions,
                    total_earned,
                    progress["id"],
                )
            else:
                # Not all questions solved yet - just update score and questions
                await conn.execute(
                    """
                    UPDATE ctf_public_progress SET
                        "solvedQuestions" = $1, "scoreEarned" = $2, "updatedAt" = NOW()
                    WHERE id::text = $3
                """,
                    solved_questions,
                    total_earned,
                    progress["id"],
                )
        else:
            # New progress record - only mark solved if all questions answered (unlikely on first)
            await conn.execute(
                """
                INSERT INTO ctf_public_progress (
                    id, "userId", "challengeId", solved, "hintsUsed",
                    "solvedQuestions", "scoreEarned", "solvedAt", "createdAt", "updatedAt"
                ) VALUES ($1, $2, $3, $4, '{}', $5, $6, CASE WHEN $4 THEN NOW() ELSE NULL END, NOW(), NOW())
            """,
                generate_uuid(),
                current_user["id"],
                challenge_id,
                all_questions_solved,
                solved_questions,
                total_earned,
            )

        # Update user score
        await conn.execute(
            """
            UPDATE users SET "ctfScore" = "ctfScore" + $1, "updatedAt" = NOW()
            WHERE id::text = $2
        """,
            points_earned,
            current_user["id"],
        )

        # Update solve count only when ALL questions are solved (challenge complete)
        if all_questions_solved and (not progress or not progress.get("solved", False)):
            await conn.execute(
                """
                UPDATE ctf_public_challenges SET solves = solves + 1, "updatedAt" = NOW()
                WHERE id::text = $1
            """,
                challenge_id,
            )

        # Auto-destroy Nexus instance on challenge completion
        if all_questions_solved:
            asyncio.create_task(
                _auto_destroy_nexus_session(str(current_user["id"]), challenge_id)
            )

        return {
            "correct": True,
            "message": "Correct!",
            "points": points_earned,
            "challenge_complete": all_questions_solved,
        }


# ===========================================
async def get_or_recover_session(user_id: str, challenge_id: str, challenge_slug: str = "") -> Optional[str]:
    """Find active session ID from memory or Nexus Engine"""
    if user_id in nexus_sessions:
        for cid, sid in nexus_sessions[user_id].items():
            if (
                cid == challenge_id
                or (challenge_slug and challenge_slug in cid)
                or cid.startswith(challenge_id[:8])
            ):
                return sid

    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions",
                headers=_get_nexus_headers(),
                timeout=5.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                for sess in data.get("sessions", []):
                    if sess.get("user_id") == user_id and sess.get("status") == "running":
                        sid = sess.get("session_id")
                        cid = sess.get("challenge_id", "")
                        if user_id not in nexus_sessions:
                            nexus_sessions[user_id] = {}
                        nexus_sessions[user_id][cid] = sid
                        if (
                            cid == challenge_id
                            or (challenge_slug and challenge_slug in cid)
                            or cid.startswith(challenge_id[:8])
                        ):
                            return sid
    except Exception as e:
        logger.warning(f"Could not recover session from Nexus: {e}")
    return None




@api_router.post("/challenges/{challenge_id}/coding-run")
async def coding_run(
    challenge_id: str,
    req: CodingRunRequest,
    current_user: dict = Depends(get_current_user),
):
    """Run code against the visible sample cases.

    Judge0 only. This used to exec in the student's pod when one was warm, but
    that made Run a second, differently-behaving executor: same samples, two
    verdict sources, and a pod is not something a coding challenge needs. The
    pod stays available as a terminal/workspace for hybrid challenges; it is
    not part of the Run path.
    """
    user_id = str(current_user["id"])

    # Run is interactive and easy to repeat (editors re-run unchanged code),
    # while Submit is authoritative. One in-flight run per user keeps a spammy
    # client from starving the judge workers that Submit needs.
    if user_id in _run_inflight:
        raise HTTPException(
            status_code=429,
            detail="A run is already in progress. Wait for it to finish.",
        )

    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if await _is_event_frozen(conn):
            raise HTTPException(status_code=403, detail="Event is frozen; submissions are closed")
        challenge = await conn.fetchrow(
            """
            SELECT id, title, slug, "dockerImage" as docker_image, language, "testCases" as test_cases
            FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            challenge_id,
        )
        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

    test_cases_data = challenge.get("test_cases") or []
    if isinstance(test_cases_data, str):
        test_cases_data = json.loads(test_cases_data)

    visible_tests = [t for t in test_cases_data if not t.get("is_hidden", False)]
    if not visible_tests and req.stdin is not None:
        visible_tests = [{"id": 1, "input": req.stdin, "expected": "", "points": 10, "is_hidden": False}]

    time_limit = challenge.get("time_limit_ms") or 2000
    lang = _validate_coding_language(req.language or challenge.get("language") or "c")

    cache_key = _run_cache_key(req.source_code, lang, req.stdin, visible_tests, time_limit)
    cached = _run_cache_get(cache_key)
    if cached is not None:
        return {**cached, "cached": True}

    _run_inflight.add(user_id)
    try:
        async with get_judge_semaphore():
            res = await JudgeService.evaluate_submission(
                source_code=req.source_code,
                language=lang,
                test_cases=visible_tests,
                time_limit_ms=time_limit,
            )
        payload = {
            "stdout": res["test_cases"][0]["stdout"] if res.get("test_cases") else "",
            "stderr": res.get("compile_error") or "",
            "success": res.get("all_passed", False),
            "pending": res.get("pending", False),
            "mode": "judge_run",
            "results": res,
        }
        # Do not cache a pending result: the judge was down or slow, and the
        # next attempt should actually reach it.
        if not res.get("pending"):
            _run_cache_put(cache_key, payload)
        return payload
    finally:
        _run_inflight.discard(user_id)


@api_router.post("/challenges/{challenge_id}/coding-submit")
async def coding_submit(
    challenge_id: str,
    req: CodingSubmitRequest,
    current_user: dict = Depends(get_current_user),
):
    """Authoritatively evaluate submission via Judge0, score, and release flag upon 100% pass"""
    user_id = str(current_user["id"])
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if await _is_event_frozen(conn):
            raise HTTPException(status_code=403, detail="Event is frozen; submissions are closed")
        challenge = await conn.fetchrow(
            """
            SELECT id, title, slug, points, flag, language, "testCases" as test_cases,
                   "timeLimitMs" as time_limit_ms, "memoryLimitMb" as memory_limit_mb
            FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            challenge_id,
        )
        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        real_challenge_id = str(challenge["id"])
        test_cases_data = challenge.get("test_cases") or []
        if isinstance(test_cases_data, str):
            test_cases_data = json.loads(test_cases_data)

        time_limit = challenge.get("time_limit_ms") or 2000
        mem_limit = challenge.get("memory_limit_mb") or 128
        lang = _validate_coding_language(req.language or challenge.get("language") or "c")

        # 1. Authoritative evaluation. Judge0 only.
        #
        # The student has a shell in their own Nexus pod, so anything executed
        # there is theirs to observe: `ps aux` shows the exec command line with
        # the hidden input base64-encoded, and a shadowed gcc/python3/base64 on
        # PATH can fabricate whatever output they like. Pod exec is therefore
        # limited to coding_run(), which only ever sees non-hidden cases.
        async with get_judge_semaphore():
            eval_result = await JudgeService.evaluate_submission(
                source_code=req.source_code,
                language=lang,
                test_cases=test_cases_data,
                time_limit_ms=time_limit,
                memory_limit_mb=mem_limit,
            )

        if eval_result.get("pending"):
            # No verdict: the grader was unreachable or too slow. Recording
            # this as a failure would turn a queue spike into a mass false
            # negative, so refuse the submission instead of scoring it.
            logger.warning(
                f"Grading pending for user {user_id} on {real_challenge_id}: "
                f"{eval_result.get('error')}"
            )
            raise HTTPException(
                status_code=503,
                detail=(
                    "The grader is busy right now, so this submission was not "
                    "recorded. Please try again in a few seconds."
                ),
                headers={"Retry-After": "5"},
            )

        sub_id = generate_uuid()
        total_score = eval_result["score"]
        max_score = eval_result["max_score"]
        all_passed = eval_result["all_passed"]
        sub_status = eval_result["status"]

        # 2. Record submission in coding_submissions
        await conn.execute(
            """
            INSERT INTO coding_submissions (
                id, user_id, challenge_id, source_code, language,
                status, score, max_score, test_results, created_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
        """,
            sub_id,
            user_id,
            real_challenge_id,
            req.source_code,
            req.language,
            sub_status,
            total_score,
            max_score,
            json.dumps(eval_result["test_cases"]),
        )

        # 3. If all tests pass, mark challenge solved in ctf_public_progress
        flag_revealed = None
        if all_passed and max_score > 0:
            flag_revealed = challenge.get("flag")
            await conn.execute(
                """
                INSERT INTO ctf_public_progress (
                    id, "userId", "challengeId", solved, "scoreEarned", "solvedAt", "createdAt", "updatedAt"
                ) VALUES ($1, $2, $3, true, $4, NOW(), NOW(), NOW())
                ON CONFLICT ("userId", "challengeId") DO UPDATE SET
                    solved = true,
                    "scoreEarned" = GREATEST(ctf_public_progress."scoreEarned", $4),
                    "solvedAt" = COALESCE(ctf_public_progress."solvedAt", NOW()),
                    "updatedAt" = NOW()
            """,
                generate_uuid(),
                user_id,
                real_challenge_id,
                challenge["points"],
            )

            # Update solves count
            await conn.execute(
                """
                UPDATE ctf_public_challenges
                SET solves = solves + 1
                WHERE id = $1
            """,
                real_challenge_id,
            )

            # Auto-destroy active Nexus session
            asyncio.create_task(_auto_destroy_nexus_session(user_id, real_challenge_id))

        return {
            "submission_id": sub_id,
            "status": sub_status,
            "score": total_score,
            "max_score": max_score,
            "all_passed": all_passed,
            "flag": flag_revealed,
            "compile_error": eval_result.get("compile_error"),
            "total_runtime_ms": eval_result.get("total_runtime_ms", 0),
            "max_memory_kb": eval_result.get("max_memory_kb", 0),
            "test_cases": eval_result.get("test_cases", []),
        }


@api_router.get("/challenges/{challenge_id}/coding-submissions")
async def get_coding_submissions(
    challenge_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Retrieve user's past coding submissions for this challenge"""
    user_id = str(current_user["id"])
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        challenge = await conn.fetchrow(
            """
            SELECT id FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            challenge_id,
        )
        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        subs = await conn.fetch(
            """
            SELECT id, status, score, max_score, test_results, language, created_at
            FROM coding_submissions
            WHERE user_id::text = $1 AND challenge_id::text = $2
            ORDER BY created_at DESC
            LIMIT 20
        """,
            user_id,
            str(challenge["id"]),
        )
        return [
            {
                "id": str(s["id"]),
                "status": s["status"],
                "score": s["score"],
                "max_score": s["max_score"],
                "language": s["language"],
                "test_results": json.loads(s["test_results"]) if isinstance(s["test_results"], str) else s["test_results"],
                "created_at": s["created_at"].isoformat() if s["created_at"] else None,
            }
            for s in subs
        ]


async def _auto_destroy_nexus_session(user_id: str, challenge_id: str) -> None:
    """
    Background task: terminate the Nexus session for a user/challenge pair
    when all questions are solved. Fire-and-forget - errors are logged, not raised.
    """
    session_id = None

    # 1. Check in-memory cache first
    if user_id in nexus_sessions and challenge_id in nexus_sessions[user_id]:
        session_id = nexus_sessions[user_id][challenge_id]
        logger.info(
            f"[AUTO-DESTROY] Found session {session_id} in cache for user {user_id}"
        )

    # 2. Fall back to DB if not in cache
    if not session_id:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    SELECT session_id FROM nexus_usage
                    WHERE user_id = $1 AND challenge_id = $2 AND status = 'running'
                    ORDER BY started_at DESC LIMIT 1
                """,
                    user_id,
                    challenge_id,
                )
                if row:
                    session_id = row["session_id"]
                    logger.info(
                        f"[AUTO-DESTROY] Found session {session_id} in DB for user {user_id}"
                    )
        except Exception as e:
            logger.error(f"[AUTO-DESTROY] DB lookup failed for user {user_id}: {e}")

    if not session_id:
        logger.info(
            f"[AUTO-DESTROY] No active session found for user {user_id}, challenge {challenge_id} - skipping"
        )
        return

    # 3. Terminate the session via Nexus Engine
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.delete(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}",
                headers=_get_nexus_headers(),
                timeout=30.0,
            )
            if resp.status_code in [200, 404]:
                logger.info(
                    f"[AUTO-DESTROY] Session {session_id} terminated (status={resp.status_code})"
                )
            else:
                logger.warning(
                    f"[AUTO-DESTROY] Unexpected status {resp.status_code} for session {session_id}: {resp.text}"
                )
    except Exception as e:
        logger.error(
            f"[AUTO-DESTROY] Failed to call Nexus for session {session_id}: {e}"
        )
        return  # Don't clean up cache/DB if Nexus call failed

    # 4. Update nexus_usage to 'completed'
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                UPDATE nexus_usage SET
                    ended_at = NOW(),
                    status = 'completed',
                    pod_seconds = GREATEST(60, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER),
                    estimated_cost = GREATEST(0.0001, (EXTRACT(EPOCH FROM (NOW() - started_at)) / 3600.0) * 0.045)
                WHERE session_id = $1 AND status = 'running'
            """,
                session_id,
            )
            logger.info(
                f"[AUTO-DESTROY] nexus_usage marked 'completed' for session {session_id}"
            )
    except Exception as e:
        logger.warning(
            f"[AUTO-DESTROY] Failed to update nexus_usage for session {session_id}: {e}"
        )

    # 5. Remove from in-memory cache
    if user_id in nexus_sessions and challenge_id in nexus_sessions.get(user_id, {}):
        del nexus_sessions[user_id][challenge_id]
        logger.info(
            f"[AUTO-DESTROY] Removed session {session_id} from nexus_sessions cache"
        )


# ===========================================
# PUBLIC CTF: HINTS
# ===========================================


@api_router.post("/hints")
async def unlock_hint(
    hint_request: HintRequest, current_user: dict = Depends(get_current_user)
):
    """Unlock a hint for a public challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if await _is_event_frozen(conn):
            raise HTTPException(status_code=403, detail="Event is frozen; submissions are closed")
        # Get challenge (slug support)
        challenge = await conn.fetchrow(
            """
            SELECT id, hints 
            FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            hint_request.challenge_id,
        )

        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        challenge_id = str(challenge["id"])
        hints = (
            json.loads(challenge["hints"])
            if isinstance(challenge["hints"], str)
            else (challenge["hints"] or [])
        )
        if hint_request.hint_index >= len(hints):
            raise HTTPException(status_code=404, detail="Hint not found")

        hint = hints[hint_request.hint_index]

        # Get or create progress
        progress = await conn.fetchrow(
            """
            SELECT id, "hintsUsed" FROM ctf_public_progress
            WHERE "userId"::text = $1 AND "challengeId" = $2
        """,
            current_user["id"],
            challenge_id,
        )

        hints_used = list(progress["hintsUsed"]) if progress else []

        # Already unlocked?
        if hint_request.hint_index in hints_used:
            return {"hint": hint, "already_unlocked": True, "cost": 0}

        hints_used.append(hint_request.hint_index)

        if progress:
            await conn.execute(
                """
                UPDATE ctf_public_progress SET "hintsUsed" = $1, "updatedAt" = NOW()
                WHERE id::text = $2
            """,
                hints_used,
                progress["id"],
            )
        else:
            await conn.execute(
                """
                INSERT INTO ctf_public_progress (
                    id, "userId", "challengeId", solved, "hintsUsed",
                    "solvedQuestions", "scoreEarned", "createdAt", "updatedAt"
                ) VALUES ($1, $2, $3, false, $4, '{}', 0, NOW(), NOW())
            """,
                generate_uuid(),
                current_user["id"],
                hint_request.challenge_id,
                hints_used,
            )

        return {"hint": hint, "already_unlocked": False, "cost": hint.get("cost", 0)}


# ===========================================
# PUBLIC CTF: LEADERBOARD
# ===========================================


@api_router.get("/leaderboard")
async def get_leaderboard(limit: int = 100, period: str = "all"):
    """
    Get global CTF leaderboard.

    Args:
        limit: Maximum number of users to return
        period: Time period filter - "all" (default), "week", "month"
    """
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if period == "all":
            # All-time leaderboard from ctfScore
            users = await conn.fetch(
                """
                SELECT u.id, u.name, u.email, u."ctfScore" as score, u.avatar_url
                FROM users u
                WHERE u."ctfScore" > 0
                ORDER BY u."ctfScore" DESC
                LIMIT $1
            """,
                limit,
            )
        else:
            # Time-filtered leaderboard - calculate from submissions
            if period == "week":
                interval = "7 days"
            else:  # month
                interval = "30 days"

            users = await conn.fetch(
                f"""
                SELECT 
                    u.id, 
                    u.name, 
                    u.email, 
                    u.avatar_url,
                    COALESCE(SUM(cp."scoreEarned"), 0) as score
                FROM users u
                LEFT JOIN ctf_public_progress cp ON u.id = cp."userId" 
                    AND cp."solvedAt" >= NOW() - INTERVAL '{interval}'
                    AND cp.solved = true
                GROUP BY u.id, u.name, u.email, u.avatar_url
                HAVING COALESCE(SUM(cp."scoreEarned"), 0) > 0
                ORDER BY score DESC
                LIMIT $1
            """,
                limit,
            )

        return [
            {
                "rank": i + 1,
                "id": u["id"],
                "username": u["name"] or u["email"].split("@")[0],
                "score": int(u["score"] or 0),
                "avatar_url": u.get("avatar_url"),
            }
            for i, u in enumerate(users)
        ]


# ===========================================
# PUBLIC CTF: TEAM LEADERBOARD
# ===========================================


async def _leaderboard_frozen_at(conn) -> Optional[str]:
    """The scoreboard freeze timestamp, or None when the board is live."""
    val = await conn.fetchval(
        "SELECT value FROM admin_settings WHERE key = 'leaderboard_frozen_at' LIMIT 1"
    )
    return val or None


def _freeze_timestamp(frozen_at: Optional[str]) -> Optional[datetime]:
    """Parse the stored freeze timestamp into a naive UTC datetime."""
    if not frozen_at:
        return None
    try:
        ts = datetime.fromisoformat(frozen_at)
    except ValueError:
        return None
    if ts.tzinfo is not None:
        ts = ts.astimezone(timezone.utc).replace(tzinfo=None)
    return ts


@api_router.get("/leaderboard/teams")
async def get_team_leaderboard(limit: int = 100):
    """Team ranking: sum of member scores, expandable member breakdown.

    When the scoreboard is frozen (admin toggle), only solves before the
    freeze timestamp count, so the public board cannot be used to copy
    last-minute flags.
    """
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        frozen_at = await _leaderboard_frozen_at(conn)
        freeze_ts = _freeze_timestamp(frozen_at)

        rows = await conn.fetch(
            """
            SELECT t.id AS team_id, t.name AS team_name,
                   u.id AS user_id, u.name AS user_name, u.email,
                   COALESCE(SUM(p."scoreEarned") FILTER (WHERE p.solved), 0) AS score,
                   COUNT(p.id) FILTER (WHERE p.solved) AS solved,
                   MAX(p."solvedAt") FILTER (WHERE p.solved) AS last_solve
            FROM ctf_teams t
            JOIN users u ON u."teamId" = t.id
            LEFT JOIN ctf_public_progress p ON p."userId" = u.id
                AND ($1::timestamp IS NULL OR p."solvedAt" <= $1::timestamp)
            GROUP BY t.id, t.name, u.id, u.name, u.email
            """,
            freeze_ts,
        )

    by_team: Dict[str, dict] = {}
    for r in rows:
        team = by_team.setdefault(
            r["team_id"],
            {
                "id": r["team_id"],
                "name": r["team_name"],
                "score": 0,
                "solved": 0,
                "last_solve": None,
                "members": [],
            },
        )
        team["score"] += int(r["score"] or 0)
        team["solved"] += int(r["solved"] or 0)
        last = r["last_solve"]
        if last and (team["last_solve"] is None or last > team["last_solve"]):
            team["last_solve"] = last
        team["members"].append(
            {
                "id": r["user_id"],
                "name": r["user_name"] or (r["email"] or "").split("@")[0],
                "score": int(r["score"] or 0),
                "solved": int(r["solved"] or 0),
            }
        )

    teams = sorted(
        by_team.values(),
        key=lambda t: (
            -t["score"],
            t["last_solve"] or datetime.max,
            t["name"].lower(),
        ),
    )[:limit]

    return {
        "frozen": bool(frozen_at),
        "frozen_at": frozen_at,
        "teams": [
            {
                "rank": i + 1,
                **t,
                "last_solve": t["last_solve"].isoformat() if t["last_solve"] else None,
                "members": sorted(t["members"], key=lambda m: -m["score"]),
            }
            for i, t in enumerate(teams)
        ],
    }


@api_router.get("/leaderboard/stats")
async def get_leaderboard_stats():
    """Headline numbers for the scoreboard tiles.

    Solve-based numbers respect the scoreboard freeze like the ranking does;
    team membership is structural and stays live. Active pod count is not
    exposed here: it comes from the engine's admin API, not participant data.
    """
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        frozen_at = await _leaderboard_frozen_at(conn)
        freeze_ts = _freeze_timestamp(frozen_at)

        active_teams = await conn.fetchval(
            """
            SELECT COUNT(*) FROM ctf_teams t
            WHERE EXISTS (SELECT 1 FROM users u WHERE u."teamId" = t.id)
            """
        )
        totals = await conn.fetchrow(
            """
            SELECT COUNT(*) AS total_solves,
                   COUNT(DISTINCT p."challengeId") AS first_bloods
            FROM ctf_public_progress p
            WHERE p.solved
              AND ($1::timestamp IS NULL OR p."solvedAt" <= $1::timestamp)
            """,
            freeze_ts,
        )
        by_category = await conn.fetch(
            """
            SELECT c.name AS category, COUNT(p.id) AS solves
            FROM ctf_public_progress p
            JOIN ctf_public_challenges ch ON ch.id = p."challengeId"
            JOIN ctf_categories c ON c.id = ch."categoryId"
            WHERE p.solved
              AND ($1::timestamp IS NULL OR p."solvedAt" <= $1::timestamp)
            GROUP BY c.name
            ORDER BY solves DESC, c.name
            """,
            freeze_ts,
        )

    return {
        "frozen": bool(frozen_at),
        "frozen_at": frozen_at,
        "active_teams": int(active_teams or 0),
        "total_solves": int(totals["total_solves"] or 0),
        "first_bloods": int(totals["first_bloods"] or 0),
        "category_solves": [
            {"category": r["category"], "solves": int(r["solves"])} for r in by_category
        ],
    }


@api_router.get("/admin/leaderboard/freeze")
async def admin_get_leaderboard_freeze(admin: dict = Depends(require_admin)):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        frozen_at = await _leaderboard_frozen_at(conn)
    return {"frozen": bool(frozen_at), "frozen_at": frozen_at}


@api_router.post("/admin/leaderboard/freeze")
async def admin_set_leaderboard_freeze(
    body: dict = Body(...), admin: dict = Depends(require_admin)
):
    """Freeze or unfreeze the public scoreboard (display only)."""
    frozen = bool(body.get("frozen", True))
    value = datetime.now(timezone.utc).isoformat() if frozen else ""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        existing = await conn.fetchrow(
            "SELECT id FROM admin_settings WHERE key = 'leaderboard_frozen_at'"
        )
        if existing:
            await conn.execute(
                "UPDATE admin_settings SET value = $1, updated_at = NOW() WHERE key = 'leaderboard_frozen_at'",
                value,
            )
        else:
            await conn.execute(
                "INSERT INTO admin_settings (id, key, value) VALUES ($1, 'leaderboard_frozen_at', $2)",
                str(uuid.uuid4()),
                value,
            )
        await _record_admin_audit(
            conn, admin["id"], "leaderboard.freeze", "leaderboard", "global",
            {"frozen": frozen, "frozen_at": value or None},
        )
    return {"frozen": frozen, "frozen_at": value or None}


# ===========================================
# PUBLIC CTF: USER STATS
# ===========================================


@api_router.get("/me/stats")
@api_router.get("/stats/me")  # Alias for frontend compatibility
async def get_my_stats(current_user: dict = Depends(get_current_user)):
    """Get current user's CTF statistics with optimized aggregation"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Get general stats in one query
        basic_stats = await conn.fetchrow(
            """
            SELECT 
                (SELECT COUNT(*) FROM ctf_public_progress WHERE "userId"::text = $1 AND solved = true) as solved_count,
                (SELECT COALESCE(SUM("scoreEarned"), 0) FROM ctf_public_progress WHERE "userId"::text = $1) as total_points,
                (SELECT COUNT(*) + 1 FROM users WHERE "ctfScore" > (SELECT "ctfScore" FROM users WHERE id::text = $1)) as rank,
                (SELECT COUNT(*) FROM ctf_public_challenges WHERE "isPublished" = true) as total_challenges
        """,
            current_user["id"],
        )

        # Get category breakdown with totals in one query (Eliminates N+1)
        categories = await conn.fetch(
            """
            SELECT 
                c.name, 
                COUNT(p.id) as solved_count,
                (SELECT COUNT(*) FROM ctf_public_challenges WHERE "categoryId" = c.id AND "isPublished" = true) as total_count
            FROM ctf_categories c
            LEFT JOIN ctf_public_challenges ch ON c.id = ch."categoryId"
            LEFT JOIN ctf_public_progress p ON ch.id = p."challengeId" 
                AND p."userId" = $1 AND p.solved = true
            WHERE c."isActive" = true
            GROUP BY c.id, c.name
        """,
            current_user["id"],
        )

        category_stats = [
            {
                "category": cat["name"],
                "solved": cat["solved_count"],
                "total": cat["total_count"],
            }
            for cat in categories
        ]

        # Get activity data for the past year (365 days)
        activity = await conn.fetch(
            """
            SELECT 
                DATE("solvedAt") as date,
                COUNT(*) as count
            FROM ctf_public_progress
            WHERE "userId"::text = $1 
                AND solved = true 
                AND "solvedAt" >= NOW() - INTERVAL '365 days'
            GROUP BY DATE("solvedAt")
            ORDER BY date
        """,
            current_user["id"],
        )

        # Format activity for calendar
        activity_data = {}
        for row in activity:
            if row["date"]:
                activity_data[row["date"].strftime("%Y-%m-%d")] = row["count"]

        return {
            "solved": basic_stats["solved_count"] or 0,
            "points": basic_stats["total_points"] or 0,
            "rank": basic_stats["rank"] or 0,
            "total_challenges": basic_stats["total_challenges"] or 0,
            "categories": category_stats,
            "challenges_solved": basic_stats["solved_count"] or 0,
            "total_points": basic_stats["total_points"] or 0,
            "total_score": basic_stats["total_points"] or 0,
            "category_stats": category_stats,
            "activity": activity_data,  # Add activity calendar data
        }


# ===========================================
# PUBLIC USER PROFILE
# ===========================================


@api_router.get("/profile/{user_id}")
async def get_public_profile(user_id: str):
    """
    Get public profile of a user.
    Returns limited info: username, avatar, score, achievements, activity calendar.
    Does NOT return email or private data.
    """
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Get user basic info
        user = await conn.fetchrow(
            """
            SELECT id, name, "ctfScore" as score, avatar_url, bio, social_links, "createdAt" as created_at
            FROM users WHERE id::text = $1
        """,
            user_id,
        )

        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Get rank
        rank_result = await conn.fetchrow(
            """
            SELECT COUNT(*) + 1 as rank FROM users WHERE "ctfScore" > $1
        """,
            user["score"] or 0,
        )

        # Get challenge stats
        stats = await conn.fetchrow(
            """
            SELECT 
                COUNT(*) FILTER (WHERE solved = true) as challenges_solved,
                COALESCE(SUM("scoreEarned"), 0) as total_points
            FROM ctf_public_progress WHERE "userId"::text = $1
        """,
            user_id,
        )

        # Get category breakdown
        categories = await conn.fetch(
            """
            SELECT 
                c.name as category,
                COUNT(p.id) FILTER (WHERE p.solved = true) as solved,
                (SELECT COUNT(*) FROM ctf_public_challenges WHERE "categoryId" = c.id AND "isPublished" = true) as total
            FROM ctf_categories c
            LEFT JOIN ctf_public_challenges ch ON c.id = ch."categoryId"
            LEFT JOIN ctf_public_progress p ON ch.id = p."challengeId" AND p."userId" = $1
            WHERE c."isActive" = true
            GROUP BY c.id, c.name
        """,
            user_id,
        )

        # Get activity data for the past year (365 days)
        # Count challenges solved per day
        activity = await conn.fetch(
            """
            SELECT 
                DATE("solvedAt") as date,
                COUNT(*) as count
            FROM ctf_public_progress
            WHERE "userId"::text = $1 
                AND solved = true 
                AND "solvedAt" >= NOW() - INTERVAL '365 days'
            GROUP BY DATE("solvedAt")
            ORDER BY date
        """,
            user_id,
        )

        # Format activity for calendar
        activity_data = {}
        for row in activity:
            if row["date"]:
                activity_data[row["date"].strftime("%Y-%m-%d")] = row["count"]

        # Parse social links
        social_links = {}
        if user.get("social_links"):
            try:
                social_links = (
                    json.loads(user["social_links"])
                    if isinstance(user["social_links"], str)
                    else user["social_links"]
                )
            except:
                pass

        # Calculate achievements
        total_challenges = await conn.fetchval(
            'SELECT COUNT(*) FROM ctf_public_challenges WHERE "isPublished" = true'
        )
        challenges_solved = stats["challenges_solved"] or 0
        score = user["score"] or 0
        completion = (
            (challenges_solved / total_challenges * 100) if total_challenges > 0 else 0
        )

        achievements = []
        if challenges_solved > 0:
            achievements.append(
                {
                    "name": "First Blood",
                    "description": "Solved first challenge",
                    "earned": True,
                }
            )
        else:
            achievements.append(
                {
                    "name": "First Blood",
                    "description": "Solve your first challenge",
                    "earned": False,
                }
            )

        if score >= 100:
            achievements.append(
                {
                    "name": "Getting Started",
                    "description": "Earned 100 points",
                    "earned": True,
                }
            )
        else:
            achievements.append(
                {
                    "name": "Getting Started",
                    "description": "Earn 100 points",
                    "earned": False,
                }
            )

        if completion >= 50:
            achievements.append(
                {
                    "name": "Halfway There",
                    "description": "Completed 50% of challenges",
                    "earned": True,
                }
            )
        else:
            achievements.append(
                {
                    "name": "Halfway There",
                    "description": "Complete 50% of challenges",
                    "earned": False,
                }
            )

        if completion == 100:
            achievements.append(
                {
                    "name": "Master Hacker",
                    "description": "Completed all challenges",
                    "earned": True,
                }
            )
        else:
            achievements.append(
                {
                    "name": "Master Hacker",
                    "description": "Complete all challenges",
                    "earned": False,
                }
            )

        return {
            "id": user["id"],
            "username": user["name"] or "Anonymous",
            "avatar_url": user.get("avatar_url"),
            "bio": user.get("bio") or "",
            "social_links": social_links,
            "score": score,
            "rank": rank_result["rank"],
            "member_since": user["created_at"].strftime("%B %Y")
            if user["created_at"]
            else None,
            "challenges_solved": challenges_solved,
            "completion_percentage": round(completion, 1),
            "category_stats": [
                {
                    "category": cat["category"],
                    "solved": cat["solved"],
                    "total": cat["total"],
                }
                for cat in categories
            ],
            "achievements": achievements,
            "activity": activity_data,  # Date -> count mapping for calendar
        }


# ===========================================
# PUBLIC CTF: ADMIN - CATEGORIES
# ===========================================


@api_router.get("/admin/public-categories")
async def admin_get_categories(admin: dict = Depends(require_admin)):
    """Get all categories (admin)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        categories = await conn.fetch(
            'SELECT * FROM ctf_categories ORDER BY "orderIndex"'
        )
        return [dict(c) for c in categories]


@api_router.post("/admin/public-categories")
async def admin_create_category(
    data: CategoryCreate, admin: dict = Depends(require_admin)
):
    """Create a new category"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        category_id = generate_uuid()
        await conn.execute(
            """
            INSERT INTO ctf_categories (id, name, description, icon, color, "createdAt", "updatedAt")
            VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
        """,
            category_id,
            data.name,
            data.description,
            data.icon,
            data.color,
        )
        return {"id": category_id}


@api_router.delete("/admin/public-categories/{category_id}")
async def admin_delete_category(category_id: str, admin: dict = Depends(require_admin)):
    """Delete a category"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            "DELETE FROM ctf_categories WHERE id::text = $1", category_id
        )
        return {"success": True}


@api_router.put("/admin/public-categories/{category_id}")
async def admin_update_category(
    category_id: str, data: CategoryCreate, admin: dict = Depends(require_admin)
):
    """Update a category"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            """
            UPDATE ctf_categories
            SET name=$2, description=$3, icon=$4, color=$5, "updatedAt"=NOW()
            WHERE id::text = $1
        """,
            category_id,
            data.name,
            data.description,
            data.icon,
            data.color,
        )
        return {"success": True}


# ===========================================
# PUBLIC CTF: ADMIN - CHALLENGES
# ===========================================


@api_router.get("/admin/public-challenges")
async def admin_get_public_challenges(
    category_id: Optional[str] = None, admin: dict = Depends(require_admin)
):
    """Get all public challenges (admin, includes flags)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if category_id:
            challenges = await conn.fetch(
                'SELECT * FROM ctf_public_challenges WHERE "categoryId" = $1 ORDER BY points',
                category_id,
            )
        else:
            challenges = await conn.fetch(
                "SELECT * FROM ctf_public_challenges ORDER BY points"
            )
        return [dict(c) for c in challenges]


@api_router.post("/admin/public-challenges")
async def admin_create_public_challenge(
    data: PublicChallengeCreate, admin: dict = Depends(require_admin)
):
    """Create a new public challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Check for duplicate title to prevent double-click issues
        existing = await conn.fetchrow(
            """
            SELECT id FROM ctf_public_challenges WHERE lower(title) = lower($1)
        """,
            data.title,
        )
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"A challenge with the title '{data.title}' already exists",
            )

        challenge_id = generate_uuid()

        hints = [{"text": h.text, "cost": h.cost} for h in data.hints]
        questions = [
            {"question": q.question, "flag": q.flag, "points": q.points}
            for q in data.questions
        ]

        await conn.execute(
            """
            INSERT INTO ctf_public_challenges (
                id, "categoryId", title, slug, description, difficulty, points,
                flag, "dockerImage", "dockerCommand", hints, questions,
                "isPublished", solves, "createdAt", "updatedAt"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 0, NOW(), NOW())
        """,
            challenge_id,
            data.category_id,
            data.title,
            slugify(data.title),
            data.description,
            data.difficulty,
            data.points,
            data.flag,
            data.docker_image,
            None,  # dockerCommand is deprecated
            json.dumps(hints),
            json.dumps(questions),
            data.is_published,
        )

        return {"id": challenge_id}


@api_router.delete("/admin/public-challenges/{challenge_id}")
async def admin_delete_public_challenge(
    challenge_id: str, admin: dict = Depends(require_admin)
):
    """Delete a public challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            "DELETE FROM ctf_public_challenges WHERE id::text = $1", challenge_id
        )
        return {"success": True}


# ===========================================
# ADMIN: CERTIFICATION EXAMS

# ===========================================
# ADMIN: CHALLENGES (frontend uses /admin/challenges)
# ===========================================


@api_router.get("/admin/challenges")
async def admin_get_all_challenges(admin: dict = Depends(require_admin)):
    """Get all challenges (admin view with FLAGS)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        challenges = await conn.fetch("""
            SELECT * FROM ctf_public_challenges ORDER BY points
        """)

        result = []
        for c in challenges:
            # Convert camelCase DB fields to snake_case for frontend
            hints = c["hints"]
            if isinstance(hints, str):
                hints = json.loads(hints)
            questions = c["questions"]
            if isinstance(questions, str):
                questions = json.loads(questions)
            tags = c.get("tags") or []
            if isinstance(tags, str):
                tags = json.loads(tags)
            ports = c.get("ports") or []
            if isinstance(ports, str):
                ports = json.loads(ports)

            # Calculate total points (base + questions)
            question_points = sum(q.get("points", 25) for q in (questions or []))
            total_points = c["points"] + question_points

            test_cases = c.get("testCases") or []
            if isinstance(test_cases, str):
                test_cases = json.loads(test_cases)

            result.append(
                {
                    "id": c["id"],
                    "category_id": c["categoryId"],
                    "title": c["title"],
                    "description": c["description"],
                    "author": c.get("author"),  # Challenge author/builder
                    "difficulty": c["difficulty"].lower()
                    if c["difficulty"]
                    else "medium",
                    "points": c["points"],
                    "total_points": total_points,  # Base + question points
                    "flag": c["flag"],
                    "docker_image": c["dockerImage"],
                    "hints": hints or [],
                    "questions": questions or [],
                    "tags": tags or [],
                    "ports": ports or [],
                    "is_published": c["isPublished"],
                    "solves": c["solves"],
                    # Multi-container pack support
                    "has_docker": c.get("hasDocker", bool(c["dockerImage"])),
                    "allow_attackbox": c.get("allowAttackbox", True),
                    "challenge_pack_id": c.get("challengePackId"),
                    "is_multi_container": c.get("isMultiContainer", False),
                    # Coding Arena support
                    "is_coding_challenge": bool(c.get("isCodingChallenge", False)),
                    "language": c.get("language") or "c",
                    "starter_code": c.get("starterCode") or "",
                    "test_cases": test_cases or [],
                    "time_limit_ms": c.get("timeLimitMs") or 2000,
                    "memory_limit_mb": c.get("memoryLimitMb") or 128,
                }
            )

        return result


@api_router.post("/admin/challenges")
async def admin_create_challenge(
    data: PublicChallengeCreate, admin: dict = Depends(require_admin)
):
    """Create a new challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        challenge_id = generate_uuid()

        hints = [{"text": h.text, "cost": h.cost} for h in data.hints]
        questions = [
            {"question": q.question, "flag": q.flag, "points": q.points}
            for q in data.questions
        ]
        tags = data.tags if data.tags else []
        ports = data.ports if data.ports else []
        test_cases = data.test_cases if data.test_cases else []
        starter_code = data.starter_code if data.starter_code else ""
        language = data.language if data.language else "c"
        is_coding_challenge = bool(data.is_coding_challenge)
        time_limit_ms = data.time_limit_ms or 2000
        memory_limit_mb = data.memory_limit_mb or 128

        # Determine if this has a docker/lab environment
        has_docker = bool(
            data.docker_image or data.challenge_pack_id or data.has_docker
        )

        await conn.execute(
            """
            INSERT INTO ctf_public_challenges (
                id, "categoryId", title, description, difficulty, points,
                flag, author, "dockerImage", "dockerCommand", hints, questions,
                tags, ports, "isPublished", solves, "createdAt", "updatedAt",
                "hasDocker", "challengePackId", "isMultiContainer",
                "isCodingChallenge", language, "starterCode", "testCases", "timeLimitMs", "memoryLimitMb",
                "allowAttackbox"
            ) VALUES ($1, $2, $3, $4, $5::"CtfDifficulty", $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 0, NOW(), NOW(), $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
        """,
            challenge_id,
            data.category_id,
            data.title,
            data.description,
            data.difficulty.upper(),
            data.points,
            data.flag,
            data.author,
            data.docker_image,
            None,  # dockerCommand deprecated
            json.dumps(hints),
            json.dumps(questions),
            json.dumps(tags),
            json.dumps(ports),
            data.is_published,
            has_docker,
            data.challenge_pack_id,
            data.is_multi_container,
            is_coding_challenge,
            language,
            starter_code,
            json.dumps(test_cases),
            time_limit_ms,
            memory_limit_mb,
            data.allow_attackbox,
        )

        return {"id": challenge_id}


@api_router.put("/admin/challenges/{challenge_id}")
async def admin_update_challenge(
    challenge_id: str, data: PublicChallengeCreate, admin: dict = Depends(require_admin)
):
    """Update a challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        hints = [{"text": h.text, "cost": h.cost} for h in data.hints]
        questions = [
            {"question": q.question, "flag": q.flag, "points": q.points}
            for q in data.questions
        ]
        tags = data.tags if data.tags else []
        ports = data.ports if data.ports else []
        test_cases = data.test_cases if data.test_cases else []
        starter_code = data.starter_code if data.starter_code else ""
        language = data.language if data.language else "c"
        is_coding_challenge = bool(data.is_coding_challenge)
        time_limit_ms = data.time_limit_ms or 2000
        memory_limit_mb = data.memory_limit_mb or 128

        # Determine if this has a docker/lab environment
        has_docker = bool(
            data.docker_image or data.challenge_pack_id or data.has_docker
        )

        await conn.execute(
            """
            UPDATE ctf_public_challenges SET
                "categoryId" = $1, title = $2, description = $3, difficulty = $4::"CtfDifficulty",
                points = $5, flag = $6, author = $7, "dockerImage" = $8, "dockerCommand" = $9,
                hints = $10, questions = $11, tags = $12, ports = $13, "isPublished" = $14,
                "hasDocker" = $15, "challengePackId" = $16, "isMultiContainer" = $17,
                "isCodingChallenge" = $18, language = $19, "starterCode" = $20, "testCases" = $21,
                "timeLimitMs" = $22, "memoryLimitMb" = $23, "allowAttackbox" = $24,
                "updatedAt" = NOW()
            WHERE id::text = $25
        """,
            data.category_id,
            data.title,
            data.description,
            data.difficulty.upper(),
            data.points,
            data.flag,
            data.author,
            data.docker_image,
            None,  # dockerCommand deprecated
            json.dumps(hints),
            json.dumps(questions),
            json.dumps(tags),
            json.dumps(ports),
            data.is_published,
            has_docker,
            data.challenge_pack_id,
            data.is_multi_container,
            is_coding_challenge,
            language,
            starter_code,
            json.dumps(test_cases),
            time_limit_ms,
            memory_limit_mb,
            data.allow_attackbox,
            challenge_id,
        )

        return {"success": True}


@api_router.delete("/admin/challenges/{challenge_id}")
async def admin_delete_challenge(
    challenge_id: str, admin: dict = Depends(require_admin)
):
    """Delete a challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            "DELETE FROM ctf_public_challenges WHERE id::text = $1", challenge_id
        )
        return {"success": True}


# ===========================================
# DOCKERFILE & DOCKER COMPOSE PORT ANALYSIS
# ===========================================


def parse_expose_from_dockerfile(dockerfile_content: str) -> List[int]:
    """Parse EXPOSE statements from a Dockerfile"""
    import re

    ports = []
    # Match EXPOSE 22 80 443 or EXPOSE 22/tcp 80/udp patterns
    expose_pattern = r"EXPOSE\s+([\d\s/tcp/udp]+)"
    for match in re.finditer(expose_pattern, dockerfile_content, re.IGNORECASE):
        port_str = match.group(1)
        # Extract just the port numbers
        for port_match in re.findall(r"(\d+)", port_str):
            port = int(port_match)
            if 1 <= port <= 65535 and port not in ports:
                ports.append(port)
    return ports


def parse_ports_from_docker_compose(compose_content: str) -> List[int]:
    """
    Parse ports from a docker-compose.yml file.
    Handles various port formats:
      - "80"
      - "80:80"
      - "12222:22"
      - "$PORT:80"
      - "8080-8090:8080-8090"
    Returns the INTERNAL port (right side of mapping) for K8s exposure.
    """
    import re
    import yaml

    ports = []

    try:
        # Parse YAML
        compose_data = yaml.safe_load(compose_content)
        if not compose_data:
            return ports

        # Get services (support both docker-compose v2 and v3)
        services = compose_data.get("services", {})

        for service_name, service_config in services.items():
            if not isinstance(service_config, dict):
                continue

            # Get ports for this service
            service_ports = service_config.get("ports", [])

            for port_spec in service_ports:
                if isinstance(port_spec, int):
                    # Simple port number
                    if 1 <= port_spec <= 65535 and port_spec not in ports:
                        ports.append(port_spec)
                elif isinstance(port_spec, str):
                    # Port mapping string like "8080:80" or "80"
                    # Remove any protocol suffix like /tcp or /udp
                    port_str = port_spec.split("/")[0]

                    # Handle variable substitution like $PORT:80
                    port_str = re.sub(r"\$\{?[A-Za-z_][A-Za-z0-9_]*\}?", "0", port_str)

                    if ":" in port_str:
                        # Host:Container format - we want the container port (internal)
                        parts = port_str.split(":")
                        try:
                            # Get the internal port (last part)
                            internal = parts[-1]
                            # Handle range like 8080-8090
                            if "-" in internal:
                                range_parts = internal.split("-")
                                start_port = int(range_parts[0])
                                end_port = int(range_parts[1])
                                for p in range(
                                    start_port, min(end_port + 1, start_port + 10)
                                ):  # Limit range
                                    if 1 <= p <= 65535 and p not in ports:
                                        ports.append(p)
                            else:
                                port = int(internal)
                                if 1 <= port <= 65535 and port not in ports:
                                    ports.append(port)
                        except (ValueError, IndexError):
                            pass
                    else:
                        # Single port
                        try:
                            if "-" in port_str:
                                range_parts = port_str.split("-")
                                start_port = int(range_parts[0])
                                if 1 <= start_port <= 65535 and start_port not in ports:
                                    ports.append(start_port)
                            else:
                                port = int(port_str)
                                if 1 <= port <= 65535 and port not in ports:
                                    ports.append(port)
                        except ValueError:
                            pass

            # Also check for 'expose' directive (internal ports)
            exposed_ports = service_config.get("expose", [])
            for port_spec in exposed_ports:
                try:
                    port = int(str(port_spec).split("/")[0])
                    if 1 <= port <= 65535 and port not in ports:
                        ports.append(port)
                except ValueError:
                    pass

    except yaml.YAMLError as e:
        logger.warning(f"Failed to parse docker-compose.yml: {e}")
    except Exception as e:
        logger.warning(f"Error parsing compose ports: {e}")

    return ports


def detect_all_ports_from_zip(zip_file_contents: dict) -> tuple[List[int], dict]:
    """
    Comprehensive port detection from a ZIP containing Docker files.

    Args:
        zip_file_contents: Dict with keys like 'dockerfile_content',
                          'docker_compose_content', 'dockerfiles' (list of contents)

    Returns:
        Tuple of (merged_ports, detection_info)
    """
    all_ports = []
    detection_info = {"sources": [], "details": {}}

    # 1. Parse main Dockerfile
    if zip_file_contents.get("dockerfile_content"):
        dockerfile_ports = parse_expose_from_dockerfile(
            zip_file_contents["dockerfile_content"]
        )
        if dockerfile_ports:
            for p in dockerfile_ports:
                if p not in all_ports:
                    all_ports.append(p)
            detection_info["sources"].append("Dockerfile")
            detection_info["details"]["dockerfile"] = dockerfile_ports

    # 2. Parse docker-compose.yml
    if zip_file_contents.get("docker_compose_content"):
        compose_ports = parse_ports_from_docker_compose(
            zip_file_contents["docker_compose_content"]
        )
        if compose_ports:
            for p in compose_ports:
                if p not in all_ports:
                    all_ports.append(p)
            detection_info["sources"].append("docker-compose.yml")
            detection_info["details"]["docker_compose"] = compose_ports

    # 3. Parse additional Dockerfiles (for multi-service compose with Dockerfile builds)
    additional_dockerfiles = zip_file_contents.get("additional_dockerfiles", {})
    for path, content in additional_dockerfiles.items():
        df_ports = parse_expose_from_dockerfile(content)
        if df_ports:
            for p in df_ports:
                if p not in all_ports:
                    all_ports.append(p)
            source_name = f"Dockerfile ({path})"
            detection_info["sources"].append(source_name)
            detection_info["details"][path] = df_ports

    # Sort ports for consistent display
    all_ports.sort()

    return all_ports, detection_info


@api_router.post("/admin/analyze-ports")
async def analyze_dockerfile_ports(
    dockerfile_content: Optional[str] = None,
    image_url: Optional[str] = None,
    admin: dict = Depends(require_admin),
):
    """
    Analyze a Dockerfile or image to extract EXPOSE ports.
    Returns list of detected ports for admin to select from.
    """
    ports = []
    source = "none"

    # Method 1: Parse Dockerfile content if provided
    if dockerfile_content:
        ports = parse_expose_from_dockerfile(dockerfile_content)
        source = "dockerfile"

    # Method 2: Try common port defaults if no ports found
    if not ports and image_url:
        # Common port presets based on image name
        image_lower = image_url.lower() if image_url else ""
        if "nginx" in image_lower or "apache" in image_lower or "httpd" in image_lower:
            ports = [80, 443]
        elif "ssh" in image_lower or "ubuntu" in image_lower or "debian" in image_lower:
            ports = [22]
        elif "node" in image_lower or "express" in image_lower:
            ports = [3000]
        elif (
            "python" in image_lower or "flask" in image_lower or "django" in image_lower
        ):
            ports = [8000]
        elif "mysql" in image_lower or "mariadb" in image_lower:
            ports = [3306]
        elif "postgres" in image_lower:
            ports = [5432]
        elif "redis" in image_lower:
            ports = [6379]
        elif "mongo" in image_lower:
            ports = [27017]
        source = "image_heuristic" if ports else "none"

    # Fallback: Common CTF ports
    if not ports:
        ports = [22, 80, 443, 3000, 8080]
        source = "defaults"

    return {
        "ports": ports,
        "source": source,
        "common_ports": {
            22: "SSH",
            80: "HTTP",
            443: "HTTPS",
            3000: "Node.js/React",
            3306: "MySQL",
            5432: "PostgreSQL",
            6379: "Redis",
            8000: "Python/Django",
            8080: "Alt HTTP",
            8443: "Alt HTTPS",
            27017: "MongoDB",
        },
    }


# ===========================================
# ZIP FILE PREVIEW
# ===========================================


@api_router.post("/admin/preview-zip")
async def preview_zip_contents(
    file: UploadFile = File(...), admin: dict = Depends(require_admin)
):
    """
    Preview the contents of a ZIP file.
    - Shows only ROOT level files/folders
    - Scans all subdirectories for Dockerfiles (for docker-compose builds)
    - Combines ports from docker-compose.yml AND all Dockerfiles
    """
    import io
    import yaml

    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="File must be a ZIP archive")

    try:
        # Read file into memory
        content = await file.read()

        # Check size (max 100MB for preview)
        if len(content) > 100 * 1024 * 1024:
            raise HTTPException(
                status_code=400, detail="ZIP file too large (max 100MB)"
            )

        # Parse ZIP
        zip_buffer = io.BytesIO(content)
        with zipfile.ZipFile(zip_buffer, "r") as zf:
            # Collect all file info
            all_files = []
            root_files = []  # Only root-level files/folders
            dockerfile_content = None  # Root Dockerfile
            docker_compose_content = None
            additional_dockerfiles = {}  # Subdirectory Dockerfiles: {path: content}

            # Determine if ZIP has a wrapper folder (common when zipping a folder)
            all_names = [info.filename for info in zf.infolist()]
            wrapper_prefix = ""
            if all_names:
                # Check if all files share a common top-level folder
                first_parts = [n.split("/")[0] for n in all_names if "/" in n]
                if first_parts and len(set(first_parts)) == 1:
                    # All files are in a single folder - treat its contents as root
                    wrapper_prefix = first_parts[0] + "/"

            for info in zf.infolist():
                # Skip Mac OS metadata
                if "__MACOSX" in info.filename or info.filename.startswith("."):
                    continue

                # Normalize path (remove wrapper folder if present)
                normalized_name = info.filename
                if wrapper_prefix and normalized_name.startswith(wrapper_prefix):
                    normalized_name = normalized_name[len(wrapper_prefix) :]

                if not normalized_name:
                    continue

                file_entry = {
                    "name": normalized_name,
                    "original_path": info.filename,
                    "size": info.file_size,
                    "compressed_size": info.compress_size,
                    "is_dir": info.is_dir(),
                }
                all_files.append(file_entry)

                # Check if this is a root-level item
                # Root level means no '/' in the normalized name (or only trailing '/')
                path_parts = normalized_name.rstrip("/").split("/")
                if len(path_parts) == 1:
                    root_files.append(file_entry)

                # Check for ROOT Dockerfile
                if normalized_name.lower() in ["dockerfile", "dockerfile/"]:
                    try:
                        dockerfile_content = zf.read(info.filename).decode("utf-8")
                    except:
                        pass

                # Check for ANY Dockerfile in subdirectories (for docker-compose builds)
                basename = normalized_name.rstrip("/").split("/")[-1].lower()
                if basename == "dockerfile" and normalized_name.lower() not in [
                    "dockerfile",
                    "dockerfile/",
                ]:
                    try:
                        df_content = zf.read(info.filename).decode("utf-8")
                        # Store with the directory path for reference
                        dir_path = "/".join(normalized_name.split("/")[:-1])
                        additional_dockerfiles[dir_path] = df_content
                    except:
                        pass

                # Check for docker-compose.yml (at root or one level deep)
                if (
                    normalized_name.lower()
                    in ["docker-compose.yml", "docker-compose.yaml"]
                    or normalized_name.lower().endswith("/docker-compose.yml")
                    or normalized_name.lower().endswith("/docker-compose.yaml")
                ):
                    try:
                        docker_compose_content = zf.read(info.filename).decode("utf-8")
                    except:
                        pass

            # ==========================================
            # COMPREHENSIVE PORT DETECTION
            # ==========================================
            zip_contents = {
                "dockerfile_content": dockerfile_content,
                "docker_compose_content": docker_compose_content,
                "additional_dockerfiles": additional_dockerfiles,
            }

            detected_ports, port_detection_info = detect_all_ports_from_zip(
                zip_contents
            )

            return {
                "filename": file.filename,
                "total_files": len(all_files),
                "total_size": sum(f["size"] for f in all_files),
                "files": root_files,  # Only show root-level files!
                "all_files_count": len(all_files),
                "has_dockerfile": dockerfile_content is not None,
                "has_docker_compose": docker_compose_content is not None,
                "dockerfile_content": dockerfile_content,
                "docker_compose_content": docker_compose_content,
                "additional_dockerfiles": list(
                    additional_dockerfiles.keys()
                ),  # Show paths where extra Dockerfiles found
                "detected_ports": detected_ports,
                "port_detection_info": port_detection_info,  # Details on where ports came from
                "has_wrapper_folder": bool(wrapper_prefix),
                "wrapper_folder": wrapper_prefix.rstrip("/")
                if wrapper_prefix
                else None,
            }

    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="Invalid ZIP file")
    except Exception as e:
        logger.error(f"Error previewing ZIP: {e}")
        raise HTTPException(status_code=500, detail="Failed to preview ZIP file")


# ===========================================
# CHALLENGE ARTIFACTS API
# ===========================================


@api_router.get("/challenges/{challenge_id}/artifacts")
async def get_challenge_artifacts(challenge_id: str):
    """List all artifacts for a challenge"""
    # Wait, did I already add the table creation? Yes, in the first multi_replace that succeeded partially.
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT a.id, a.filename, a.file_size, a.mime_type, a.created_at 
            FROM ctf_challenge_artifacts a
            JOIN ctf_public_challenges c ON a.challenge_id::text = c.id::text
            WHERE c.id::text = $1
            ORDER BY a.created_at DESC
        """,
            challenge_id,
        )

        return [dict(r) for r in rows]


def _artifact_file_path(challenge_id: str, storage_name: str) -> Path:
    """Resolve per-challenge artifact path under uploads/artifacts/<challenge_id>/."""
    if not challenge_id or "/" in challenge_id or "\\" in challenge_id or ".." in challenge_id:
        raise HTTPException(status_code=400, detail="Invalid challenge_id for artifact storage")
    target_dir = ROOT_DIR / "uploads" / "artifacts" / challenge_id
    target_dir.mkdir(parents=True, exist_ok=True)
    return target_dir / storage_name


@api_router.post("/admin/challenges/{challenge_id}/artifacts")
async def upload_challenge_artifact(
    challenge_id: str,
    file: UploadFile = File(...),
    admin: dict = Depends(require_admin),
):
    """Upload an artifact for a challenge"""
    import mimetypes
    import time

    # 300MB Limit: 300 * 1024 * 1024 bytes
    MAX_SIZE = 300 * 1024 * 1024

    # Pre-check size if possible (some clients don't send content-length)
    # So we'll check during read

    # Keep the original filename on disk: uploads/artifacts/<challenge>/ is
    # bind-mounted into participant pods, so the on-disk name is what they
    # see. A legacy uuid prefix is stripped by the startup migration, and a
    # re-upload of the same name replaces the previous file (below).
    original_filename = os.path.basename(file.filename or "")
    clean_filename = "".join(
        c for c in original_filename if c.isalnum() or c in "._- "
    ).strip().lstrip(".")
    if not clean_filename:
        clean_filename = "artifact_" + str(uuid.uuid4())[:8]

    artifact_id = uuid.uuid4()
    storage_name = clean_filename
    file_path = _artifact_file_path(challenge_id, storage_name)

    try:
        # Check size by reading chunk by chunk or fully
        content = await file.read()
        file_size = len(content)

        if file_size > MAX_SIZE:
            raise HTTPException(
                status_code=413, detail="File too large. Maximum size is 300MB."
            )

        with open(file_path, "wb") as f:
            f.write(content)

        mime_type, _ = mimetypes.guess_type(clean_filename)

        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Replace semantics: same challenge + filename overwrites.
            await conn.execute(
                "DELETE FROM ctf_challenge_artifacts WHERE challenge_id = $1 AND filename = $2",
                challenge_id,
                clean_filename,
            )
            await conn.execute(
                """
                INSERT INTO ctf_challenge_artifacts (id, challenge_id, filename, file_path, file_size, mime_type)
                VALUES ($1, $2, $3, $4, $5, $6)
            """,
                artifact_id,
                challenge_id,
                clean_filename,
                str(file_path),
                file_size,
                mime_type,
            )

        return {"id": str(artifact_id), "filename": clean_filename, "size": file_size}
    except Exception as e:
        logger.error(f"Artifact upload failed: {e}")
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@api_router.delete("/admin/artifacts/{artifact_id}")
async def delete_challenge_artifact(
    artifact_id: str, admin: dict = Depends(require_admin)
):
    """Delete an artifact"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT file_path FROM ctf_challenge_artifacts WHERE id::text = $1",
            str(uuid.UUID(artifact_id)),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Artifact not found")

        file_path = Path(row["file_path"])
        if file_path.exists():
            file_path.unlink()

        await conn.execute(
            "DELETE FROM ctf_challenge_artifacts WHERE id::text = $1",
            str(uuid.UUID(artifact_id)),
        )
        return {"success": True}


@api_router.get("/artifacts/download/{artifact_id}")
async def download_artifact(artifact_id: str):
    """Download an artifact"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT file_path, filename, mime_type FROM ctf_challenge_artifacts WHERE id::text = $1",
            str(uuid.UUID(artifact_id)),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Artifact not found")

        file_path = Path(row["file_path"])
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="File missing on server")

        return FileResponse(
            path=file_path,
            filename=row["filename"],
            media_type=row["mime_type"] or "application/octet-stream",
        )


@api_router.post("/admin/challenges/{challenge_id}/artifacts/from-github")
async def import_artifact_from_github(
    challenge_id: str,
    repo: str = Form(...),  # e.g., "owner/repo"
    path: str = Form(...),  # e.g., "challenges/web/files/flag.txt"
    branch: str = Form("main"),  # e.g., "main" or "master"
    admin: dict = Depends(require_admin),
):
    """Import an artifact from a GitHub repository"""
    import mimetypes

    # Get GitHub token from admin_settings or env
    github_token = os.environ.get("GITHUB_TOKEN", "")
    if not github_token:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'github_token'"
                )
                if row:
                    github_token = row["value"]
        except:
            pass

    if not github_token:
        raise HTTPException(
            status_code=400,
            detail="GitHub token not configured. Connect GitHub in Image Registry first.",
        )

    # Construct raw GitHub URL
    raw_url = f"https://raw.githubusercontent.com/{repo}/{branch}/{path}"

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                raw_url,
                headers={
                    "Authorization": f"Bearer {github_token}",
                    "Accept": "application/vnd.github.v3.raw",
                },
                timeout=60.0,
                follow_redirects=True,
            )

            if resp.status_code == 404:
                raise HTTPException(
                    status_code=404, detail=f"File not found: {path} in {repo}/{branch}"
                )
            elif resp.status_code != 200:
                raise HTTPException(
                    status_code=resp.status_code,
                    detail=f"GitHub error: {resp.status_code}",
                )

            content = resp.content
            file_size = len(content)

            # 300MB limit
            if file_size > 300 * 1024 * 1024:
                raise HTTPException(
                    status_code=413, detail="File too large. Maximum size is 300MB."
                )

            # Extract filename from path
            filename = path.split("/")[-1]
            clean_filename = "".join(
                c for c in filename if c.isalnum() or c in "._- "
            ).strip()
            if not clean_filename:
                clean_filename = "artifact_" + str(uuid.uuid4())[:8]

            artifact_id = uuid.uuid4()
            storage_name = f"{artifact_id}_{clean_filename}"
            file_path = _artifact_file_path(challenge_id, storage_name)

            # Ensure directory exists
            file_path.parent.mkdir(parents=True, exist_ok=True)

            with open(file_path, "wb") as f:
                f.write(content)

            mime_type, _ = mimetypes.guess_type(clean_filename)

            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO ctf_challenge_artifacts (id, challenge_id, filename, file_path, file_size, mime_type)
                    VALUES ($1, $2, $3, $4, $5, $6)
                """,
                    artifact_id,
                    challenge_id,
                    clean_filename,
                    str(file_path),
                    file_size,
                    mime_type,
                )

            logger.info(
                f"Imported artifact from GitHub: {repo}/{path} -> {clean_filename}"
            )

            return {
                "success": True,
                "id": str(artifact_id),
                "filename": clean_filename,
                "size": file_size,
                "source": f"github:{repo}/{path}",
            }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"GitHub artifact import failed: {e}")
        raise HTTPException(status_code=500, detail=f"Import failed: {str(e)}")


@api_router.post("/admin/zip-info")
async def get_zip_info(
    file: UploadFile = File(...), admin: dict = Depends(require_admin)
):
    """Extract file list from a ZIP for preview"""
    import zipfile
    import io

    if not file.filename.endswith(".zip"):
        raise HTTPException(
            status_code=400, detail="Only ZIP files are supported for preview"
        )

    try:
        content = await file.read()
        with zipfile.ZipFile(io.BytesIO(content)) as z:
            # Get list of files, ignore hidden/mac files
            files = [
                info.filename
                for info in z.infolist()
                if not info.filename.startswith("__MACOSX")
                and not info.filename.split("/")[-1].startswith(".")
            ]
            return {"files": files, "count": len(files)}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid ZIP file: {str(e)}")


# ===========================================
# ADMIN: DOCKER CHALLENGE UPLOAD
# ===========================================

DOCKER_BUILDS_DIR = Path("/tmp/nexus-docker-builds")
DOCKER_BUILDS_DIR.mkdir(exist_ok=True)


@api_router.get("/admin/docker-images")
async def list_docker_images(admin: dict = Depends(require_admin)):
    """
    List available Docker images from Registry/GHCR and challenge database.
    Returns images that can be used for challenges.
    Only shows database images if they still exist in registry.
    """
    images = []
    ghcr_images = set()  # Track registry images for validation
    db_images = []  # Store DB images to validate later

    # 1. Get images from existing challenges (already built/uploaded)
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("""
                SELECT DISTINCT "dockerImage" as image, title, "createdAt"
                FROM ctf_public_challenges 
                WHERE "dockerImage" IS NOT NULL 
                AND "dockerImage" != ''
                AND "dockerImage" NOT LIKE 'pending-%'
                AND "dockerImage" NOT LIKE 'local-only:%'
                ORDER BY "createdAt" DESC
                LIMIT 50
            """)
            for row in rows:
                db_images.append(
                    {
                        "image": row["image"],
                        "source": "database",
                        "label": f"Used in: {row['title'][:30]}...",
                        "created_at": row["createdAt"].isoformat()
                        if row["createdAt"]
                        else None,
                    }
                )
    except Exception as e:
        logger.error(f"Failed to fetch images from DB: {e}")

    # 2. Get images from local build metadata table
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Ensure table exists
            await conn.execute("""
                CREATE TABLE IF NOT EXISTS docker_image_metadata (
                    id SERIAL PRIMARY KEY,
                    image_url TEXT UNIQUE NOT NULL,
                    image_name TEXT,
                    ports JSONB DEFAULT '[]',
                    dockerfile_content TEXT,
                    created_at TIMESTAMP DEFAULT NOW(),
                    updated_at TIMESTAMP DEFAULT NOW()
                )
            """)
            meta_rows = await conn.fetch("""
                SELECT image_url, image_name, created_at
                FROM docker_image_metadata
                ORDER BY created_at DESC
                LIMIT 100
            """)
            for row in meta_rows:
                img_url = row["image_url"]
                if not any(img["image"].lower() == img_url.lower() for img in images):
                    images.append(
                        {
                            "image": img_url,
                            "source": "registry",
                            "label": row["image_name"] or img_url.split("/")[-1].split(":")[0],
                            "created_at": row["created_at"].isoformat() if row["created_at"] else None,
                        }
                    )
                    # Automatically track metadata images as existing
                    ghcr_images.add(img_url.lower())
    except Exception as e:
        logger.error(f"Failed to fetch images from metadata: {e}")

    # 3. Try to fetch from GHCR API or Local Registry catalog
    ghcr_username = os.environ.get("GHCR_USERNAME", "")
    ghcr_token = os.environ.get("GHCR_TOKEN", "")

    # Also try to get from database if not in env
    if not ghcr_username or not ghcr_token:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                username_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_username'"
                )
                token_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_token'"
                )
                if username_row:
                    ghcr_username = username_row["value"]
                if token_row:
                    ghcr_token = token_row["value"]
        except Exception as e:
            logger.warning(f"Could not fetch Registry settings from DB: {e}")

    is_local_registry = False
    if ghcr_username and (":" in ghcr_username or "localhost" in ghcr_username or "127.0.0.1" in ghcr_username):
        is_local_registry = True

    ghcr_api_success = False  # Track if we successfully queried API

    if is_local_registry:
        logger.info(f"Querying local registry catalog: {ghcr_username}")
        try:
            async with httpx.AsyncClient() as client:
                resp = await client.get(f"http://{ghcr_username}/v2/_catalog", timeout=5.0)
                if resp.status_code == 200:
                    ghcr_api_success = True
                    catalog = resp.json()
                    repositories = catalog.get("repositories", [])
                    for repo in repositories:
                        # Get tags for repo
                        tags_resp = await client.get(f"http://{ghcr_username}/v2/{repo}/tags/list", timeout=5.0)
                        if tags_resp.status_code == 200:
                            tags_data = tags_resp.json()
                            for tag in tags_data.get("tags", []):
                                image_url = f"{ghcr_username}/{repo}:{tag}"
                                ghcr_images.add(image_url.lower())
                                if not any(img["image"].lower() == image_url.lower() for img in images):
                                    images.append(
                                        {
                                            "image": image_url,
                                            "source": "registry",
                                            "label": repo,
                                            "created_at": None,
                                        }
                                    )
        except Exception as e:
            logger.warning(f"Failed to fetch catalog from local registry: {e}")
    elif ghcr_token and ghcr_username:
        logger.info(f"Fetching GHCR images for user: {ghcr_username}")
        try:
            async with httpx.AsyncClient() as client:
                resp = await client.get(
                    "https://api.github.com/user/packages?package_type=container",
                    headers={
                        "Authorization": f"Bearer {ghcr_token}",
                        "Accept": "application/vnd.github+json",
                    },
                    timeout=10.0,
                )

                logger.info(f"GHCR API response status: {resp.status_code}")

                if resp.status_code == 200:
                    ghcr_api_success = True  # API call succeeded!
                    packages = resp.json()
                    logger.info(f"Found {len(packages)} GHCR packages")

                    for pkg in packages:
                        owner = pkg.get("owner", {}).get("login", ghcr_username)
                        image_url = (
                            f"ghcr.io/{owner.lower()}/{pkg['name'].lower()}:latest"
                        )

                        # Track this image as existing in GHCR
                        ghcr_images.add(image_url.lower())

                        # Add to images list if not duplicate
                        if not any(img["image"].lower() == image_url.lower() for img in images):
                            images.append(
                                {
                                    "image": image_url,
                                    "source": "ghcr",
                                    "label": pkg["name"],
                                    "created_at": pkg.get("created_at"),
                                }
                            )
                else:
                    logger.warning(
                        f"GHCR API returned: {resp.status_code} - {resp.text[:200]}"
                    )
        except Exception as e:
            logger.error(f"Failed to fetch from GHCR API: {e}")
    else:
        logger.info(
            f"Registry not configured - token: {bool(ghcr_token)}, username: {bool(ghcr_username)}"
        )

    # 4. Handle database/registry matching and validation
    for db_img in db_images:
        image_lower = db_img["image"].lower()
        if image_lower in ghcr_images:
            for img in images:
                if img["image"].lower() == image_lower:
                    img["in_use"] = True
                    img["used_by"] = db_img["label"]
                    break
        elif not ghcr_api_success:
            db_img["warning"] = "Cannot verify - Registry not connected"
            if not any(img["image"].lower() == image_lower for img in images):
                images.append(db_img)
        else:
            db_img["warning"] = "Deleted from Registry - Orphaned"
            db_img["is_orphaned"] = True
            if not any(img["image"].lower() == image_lower for img in images):
                images.append(db_img)

    logger.info(
        f"Returning {len(images)} total images (API success: {ghcr_api_success})"
    )

    # 4. Also fetch Challenge Packs (multi-container bundles)
    packs = []
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            pack_rows = await conn.fetch("""
                SELECT id, pack_name, display_name, images, combined_ports, created_at
                FROM challenge_packs
                ORDER BY created_at DESC
                LIMIT 50
            """)
            for row in pack_rows:
                packs.append(
                    {
                        "id": str(row["id"]),
                        "pack_name": row["pack_name"],
                        "display_name": row["display_name"],
                        "images": row["images"]
                        if isinstance(row["images"], list)
                        else json.loads(row["images"]),
                        "combined_ports": row["combined_ports"]
                        if isinstance(row["combined_ports"], list)
                        else json.loads(row["combined_ports"]),
                        "is_multi_container": True,
                        "created_at": row["created_at"].isoformat()
                        if row["created_at"]
                        else None,
                    }
                )
    except Exception as e:
        logger.warning(f"Could not fetch challenge packs: {e}")

    return {
        "images": images,
        "packs": packs,
        "ghcr_connected": ghcr_api_success,
        "ghcr_username": ghcr_username,
    }


# =============================================================================
# GHCR Settings API
# =============================================================================


@api_router.get("/admin/settings/ghcr")
async def get_ghcr_settings(admin: dict = Depends(require_admin)):
    """Get GHCR or local registry configuration"""
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Try to get settings from database
            username_row = await conn.fetchrow(
                "SELECT value FROM admin_settings WHERE key = 'ghcr_username'"
            )
            token_row = await conn.fetchrow(
                "SELECT value FROM admin_settings WHERE key = 'ghcr_token'"
            )

            username = (
                username_row["value"]
                if username_row
                else os.environ.get("GHCR_USERNAME", "")
            )
            has_token = bool(token_row) or bool(os.environ.get("GHCR_TOKEN"))
            is_local = bool(username and (":" in username or "localhost" in username or "127.0.0.1" in username))

            connected = has_token
            if is_local:
                try:
                    async with httpx.AsyncClient() as client:
                        resp = await client.get(f"http://{username}/v2/", timeout=3.0)
                        connected = (resp.status_code == 200)
                except Exception:
                    connected = False

            return {
                "username": username,
                "token": "***" if has_token else "",  # Don't expose token
                "connected": connected,
                "is_local": is_local,
            }
    except Exception as e:
        # Table might not exist yet, fall back to env vars
        username = os.environ.get("GHCR_USERNAME", "")
        has_token = bool(os.environ.get("GHCR_TOKEN"))
        is_local = bool(username and (":" in username or "localhost" in username or "127.0.0.1" in username))
        connected = has_token
        if is_local:
            try:
                async with httpx.AsyncClient() as client:
                    resp = await client.get(f"http://{username}/v2/", timeout=3.0)
                    connected = (resp.status_code == 200)
            except Exception:
                connected = False
        return {
            "username": username,
            "token": "***" if has_token else "",
            "connected": connected,
            "is_local": is_local,
        }


class GHCRConfig(BaseModel):
    username: str
    token: str = ""


@api_router.post("/admin/settings/ghcr")
async def save_ghcr_settings(config: GHCRConfig, admin: dict = Depends(require_admin)):
    """Save GHCR configuration to database"""
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Ensure admin_settings table exists
            await conn.execute("""
                CREATE TABLE IF NOT EXISTS admin_settings (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    key TEXT UNIQUE NOT NULL,
                    value TEXT NOT NULL,
                    encrypted BOOLEAN DEFAULT false,
                    created_at TIMESTAMP DEFAULT NOW(),
                    updated_at TIMESTAMP DEFAULT NOW()
                )
            """)

            # Upsert username
            await conn.execute(
                """
                INSERT INTO admin_settings (key, value, updated_at)
                VALUES ('ghcr_username', $1, NOW())
                ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()
            """,
                config.username,
            )

            is_local = bool(config.username and (":" in config.username or "localhost" in config.username or "127.0.0.1" in config.username))

            # Upsert token (only if not masked)
            if config.token and config.token != "***":
                await conn.execute(
                    """
                    INSERT INTO admin_settings (key, value, encrypted, updated_at)
                    VALUES ('ghcr_token', $1, true, NOW())
                    ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()
                """,
                    config.token,
                )
            elif is_local and not config.token:
                await conn.execute("DELETE FROM admin_settings WHERE key = 'ghcr_token'")

            # Also update environment for current process
            os.environ["GHCR_USERNAME"] = config.username
            if config.token and config.token != "***":
                os.environ["GHCR_TOKEN"] = config.token
            elif is_local and not config.token:
                os.environ.pop("GHCR_TOKEN", None)

            return {"success": True, "message": "Registry settings saved"}
    except Exception as e:
        logger.error(f"Failed to save Registry settings: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@api_router.post("/admin/settings/ghcr/test")
async def test_ghcr_connection(
    config: GHCRConfig, admin: dict = Depends(require_admin)
):
    """Test GHCR or local registry connection with provided credentials"""
    is_local = bool(config.username and (":" in config.username or "localhost" in config.username or "127.0.0.1" in config.username))
    try:
        async with httpx.AsyncClient() as client:
            if is_local:
                resp = await client.get(f"http://{config.username}/v2/", timeout=5.0)
                if resp.status_code == 200:
                    return {
                        "success": True,
                        "message": f"Connection successful! Local registry at {config.username} is active.",
                    }
                else:
                    return {"success": False, "error": f"Local registry returned HTTP {resp.status_code}"}
            else:
                # Test by listing packages on GitHub
                resp = await client.get(
                    f"https://api.github.com/users/{config.username}/packages?package_type=container",
                    headers={
                        "Authorization": f"Bearer {config.token}",
                        "Accept": "application/vnd.github+json",
                    },
                    timeout=10.0,
                )

                if resp.status_code == 200:
                    packages = resp.json()
                    return {
                        "success": True,
                        "message": f"Connection successful! Found {len(packages)} packages.",
                    }
                elif resp.status_code == 401:
                    return {
                        "success": False,
                        "error": "Invalid token - authentication failed",
                    }
                elif resp.status_code == 404:
                    return {"success": False, "error": "User not found"}
                else:
                    return {"success": False, "error": f"API error: {resp.status_code}"}
    except Exception as e:
        return {"success": False, "error": str(e)}


# =============================================================================
# GitHub Admin API - Browse repos and build from folders
# =============================================================================


@api_router.get("/admin/github/status")
async def admin_github_status(admin: dict = Depends(require_admin)):
    """Check if admin has GitHub connected via GHCR token"""
    # Use GHCR token to check GitHub access
    ghcr_token = os.environ.get("GHCR_TOKEN", "")
    ghcr_username = os.environ.get("GHCR_USERNAME", "")

    # Also try to get from database
    if not ghcr_token or not ghcr_username:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                username_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_username'"
                )
                token_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_token'"
                )
                if username_row:
                    ghcr_username = username_row["value"]
                if token_row:
                    ghcr_token = token_row["value"]
        except:
            pass

    if not ghcr_token:
        return {"connected": False, "username": None}

    # Verify token works with GitHub API
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                "https://api.github.com/user",
                headers={
                    "Authorization": f"Bearer {ghcr_token}",
                    "Accept": "application/vnd.github+json",
                },
                timeout=10.0,
            )
            if resp.status_code == 200:
                user_data = resp.json()
                return {
                    "connected": True,
                    "username": user_data.get("login", ghcr_username),
                }
    except:
        pass

    return {"connected": bool(ghcr_token), "username": ghcr_username}


@api_router.get("/admin/github/repos")
async def admin_github_repos(admin: dict = Depends(require_admin)):
    """List admin's GitHub repositories"""
    ghcr_token = await get_ghcr_token()

    if not ghcr_token:
        raise HTTPException(
            status_code=400, detail="GitHub not connected. Configure GHCR first."
        )

    try:
        async with httpx.AsyncClient() as client:
            # Get all repos the user has access to
            resp = await client.get(
                "https://api.github.com/user/repos",
                params={
                    "sort": "updated",
                    "direction": "desc",
                    "per_page": 50,
                    "type": "all",  # Include private repos
                },
                headers={
                    "Authorization": f"Bearer {ghcr_token}",
                    "Accept": "application/vnd.github+json",
                },
                timeout=15.0,
            )

            if resp.status_code != 200:
                raise HTTPException(
                    status_code=resp.status_code, detail="Failed to fetch repos"
                )

            repos = resp.json()
            return {
                "repos": [
                    {
                        "name": r["name"],
                        "full_name": r["full_name"],
                        "html_url": r["html_url"],
                        "description": r.get("description"),
                        "private": r["private"],
                        "updated_at": r.get("updated_at"),
                    }
                    for r in repos
                ]
            }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@api_router.get("/admin/github/repo-contents")
async def admin_github_repo_contents(
    repo: str, path: str = "", admin: dict = Depends(require_admin)
):
    """Browse folder contents of a GitHub repository"""
    ghcr_token = await get_ghcr_token()

    if not ghcr_token:
        raise HTTPException(status_code=400, detail="GitHub not connected")

    try:
        async with httpx.AsyncClient() as client:
            url = f"https://api.github.com/repos/{repo}/contents/{path}"
            resp = await client.get(
                url,
                headers={
                    "Authorization": f"Bearer {ghcr_token}",
                    "Accept": "application/vnd.github+json",
                },
                timeout=15.0,
            )

            if resp.status_code == 404:
                raise HTTPException(
                    status_code=404, detail="Repository or path not found"
                )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=resp.status_code, detail="Failed to fetch contents"
                )

            contents = resp.json()

            # Handle single file response
            if isinstance(contents, dict):
                contents = [contents]

            # Format for frontend - show directories first, then files
            formatted = []
            for item in contents:
                formatted.append(
                    {
                        "name": item["name"],
                        "path": item["path"],
                        "type": item["type"],  # 'dir' or 'file'
                        "size": item.get("size", 0),
                    }
                )

            # Sort: directories first, then files
            formatted.sort(key=lambda x: (x["type"] != "dir", x["name"].lower()))

            return {"contents": formatted, "path": path}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@api_router.get("/admin/github/preview-folder")
async def admin_github_preview_folder(
    repo: str, path: str, admin: dict = Depends(require_admin)
):
    """Preview a folder to see if it has Dockerfile or docker-compose.yml"""
    ghcr_token = await get_ghcr_token()

    if not ghcr_token:
        raise HTTPException(status_code=400, detail="GitHub not connected")

    try:
        async with httpx.AsyncClient() as client:
            url = f"https://api.github.com/repos/{repo}/contents/{path}"
            resp = await client.get(
                url,
                headers={
                    "Authorization": f"Bearer {ghcr_token}",
                    "Accept": "application/vnd.github+json",
                },
                timeout=15.0,
            )

            if resp.status_code != 200:
                raise HTTPException(
                    status_code=resp.status_code, detail="Failed to fetch folder"
                )

            contents = resp.json()
            if isinstance(contents, dict):
                contents = [contents]

            # Check for Dockerfile and docker-compose.yml
            files = [item["name"] for item in contents]
            has_dockerfile = "Dockerfile" in files or "dockerfile" in files
            has_compose = any(
                f.lower()
                in [
                    "docker-compose.yml",
                    "docker-compose.yaml",
                    "compose.yml",
                    "compose.yaml",
                ]
                for f in files
            )

            # Get subdirectories (potential multi-service setup)
            subdirs = [item["name"] for item in contents if item["type"] == "dir"]

            return {
                "has_dockerfile": has_dockerfile,
                "has_compose": has_compose,
                "files": files,
                "subdirectories": subdirs,
                "can_build": has_dockerfile or has_compose,
            }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


async def get_ghcr_token():
    """Helper to get GHCR token from env or database"""
    token = os.environ.get("GHCR_TOKEN", "")
    if token:
        return token

    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT value FROM admin_settings WHERE key = 'ghcr_token'"
            )
            if row:
                return row["value"]
    except:
        pass
    return None


@api_router.post("/admin/images/build-from-github")
async def build_image_from_github(data: dict, admin: dict = Depends(require_admin)):
    """Clone a GitHub folder and build Docker image from it"""
    import re  # Required for sanitizing image names
    import yaml  # Required for parsing docker-compose.yml

    repo = data.get("repo")  # e.g., 'username/repo-name'
    path = data.get("path", "")  # folder path in repo
    image_name = data.get("image_name", "")

    if not repo or not image_name:
        raise HTTPException(
            status_code=400, detail="Repository and image name required"
        )

    ghcr_token = await get_ghcr_token()
    ghcr_username = os.environ.get("GHCR_USERNAME", "")

    # Get username from database if not in env
    if not ghcr_username:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_username'"
                )
                if row:
                    ghcr_username = row["value"]
        except:
            pass

    if not ghcr_token or not ghcr_username:
        raise HTTPException(status_code=400, detail="GHCR not configured")

    # Clean image name
    clean_name = re.sub(r"[^a-z0-9-]", "-", image_name.lower().strip())[:50]
    if not clean_name:
        raise HTTPException(status_code=400, detail="Invalid image name")

    # Create build directory
    build_dir = Path(f"/tmp/github-builds/{clean_name}-{uuid.uuid4().hex[:8]}")
    build_dir.mkdir(parents=True, exist_ok=True)

    try:
        # Clone the repository using git sparse checkout for efficiency
        clone_url = f"https://x-access-token:{ghcr_token}@github.com/{repo}.git"

        # Clone with depth 1 for speed
        clone_process = await asyncio.create_subprocess_exec(
            "git",
            "clone",
            "--depth",
            "1",
            clone_url,
            str(build_dir),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(
            clone_process.communicate(), timeout=120
        )

        if clone_process.returncode != 0:
            logger.error(f"Git clone failed: {stderr.decode()}")
            raise HTTPException(status_code=500, detail="Failed to clone repository")

        # Navigate to the specific folder
        context_dir = build_dir / path if path else build_dir

        if not context_dir.exists():
            raise HTTPException(
                status_code=404, detail=f"Path '{path}' not found in repository"
            )

        # Check what build files we have
        has_docker_compose = (
            (context_dir / "docker-compose.yml").exists()
            or (context_dir / "docker-compose.yaml").exists()
            or (context_dir / "compose.yml").exists()
            or (context_dir / "compose.yaml").exists()
        )
        has_dockerfile = (context_dir / "Dockerfile").exists()

        if not has_dockerfile and not has_docker_compose:
            raise HTTPException(
                status_code=400,
                detail="No Dockerfile or docker-compose.yml found in folder",
            )

        # Login to GHCR
        login_process = await asyncio.create_subprocess_exec(
            "docker",
            "login",
            "ghcr.io",
            "-u",
            ghcr_username,
            "--password-stdin",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await login_process.communicate(input=ghcr_token.encode())

        if has_docker_compose:
            # Build multi-container pack - similar to ZIP build
            # Read compose file
            compose_file = None
            for cf in [
                "docker-compose.yml",
                "docker-compose.yaml",
                "compose.yml",
                "compose.yaml",
            ]:
                if (context_dir / cf).exists():
                    compose_file = context_dir / cf
                    break

            compose_content = compose_file.read_text()
            compose_data = yaml.safe_load(compose_content)
            services = compose_data.get("services", {})

            built_images = []
            all_ports = []

            for service_name, service_config in services.items():
                service_build = service_config.get("build")
                service_image = service_config.get("image")

                if service_build:
                    # Build this service
                    if isinstance(service_build, str):
                        build_context = context_dir / service_build
                    else:
                        build_context = context_dir / service_build.get("context", ".")

                    service_image_name = f"ghcr.io/{ghcr_username.lower()}/{clean_name}-{service_name}:latest"

                    # Build
                    build_process = await asyncio.create_subprocess_exec(
                        "docker",
                        "build",
                        "-t",
                        service_image_name,
                        str(build_context),
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.PIPE,
                    )
                    stdout, stderr = await asyncio.wait_for(
                        build_process.communicate(), timeout=600
                    )

                    if build_process.returncode != 0:
                        logger.error(
                            f"Build failed for {service_name}: {stderr.decode()}"
                        )
                        continue

                    # Push
                    push_process = await asyncio.create_subprocess_exec(
                        "docker",
                        "push",
                        service_image_name,
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.PIPE,
                    )
                    await asyncio.wait_for(push_process.communicate(), timeout=300)

                    # Get ports
                    service_ports = []
                    for port_spec in service_config.get("ports", []):
                        try:
                            if isinstance(port_spec, int):
                                service_ports.append(port_spec)
                            elif isinstance(port_spec, str):
                                parts = port_spec.split(":")
                                container_port = int(parts[-1].split("/")[0])
                                service_ports.append(container_port)
                        except:
                            pass

                    built_images.append(
                        {
                            "name": service_name,
                            "image": service_image_name,
                            "ports": service_ports,
                        }
                    )
                    all_ports.extend(service_ports)

            if not built_images:
                raise HTTPException(
                    status_code=500, detail="No services could be built"
                )

            # Store as challenge pack
            try:
                pool = await Database.get_pool()
                async with pool.acquire() as conn:
                    await conn.execute("""
                        CREATE TABLE IF NOT EXISTS challenge_packs (
                            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                            pack_name TEXT UNIQUE NOT NULL,
                            display_name TEXT NOT NULL,
                            images JSONB NOT NULL,
                            combined_ports JSONB NOT NULL,
                            compose_content TEXT,
                            is_multi_container BOOLEAN DEFAULT TRUE,
                            created_at TIMESTAMP DEFAULT NOW(),
                            updated_at TIMESTAMP DEFAULT NOW()
                        )
                    """)

                    pack_id = uuid.uuid4()
                    await conn.execute(
                        """
                        INSERT INTO challenge_packs (id, pack_name, display_name, images, combined_ports, compose_content)
                        VALUES ($1, $2, $3, $4, $5, $6)
                        ON CONFLICT (pack_name) DO UPDATE SET
                            images = EXCLUDED.images,
                            combined_ports = EXCLUDED.combined_ports,
                            compose_content = EXCLUDED.compose_content,
                            updated_at = NOW()
                    """,
                        pack_id,
                        clean_name,
                        image_name,
                        json.dumps(built_images),
                        json.dumps(list(set(all_ports))),
                        compose_content,
                    )
            except Exception as db_err:
                logger.warning(f"Could not store pack: {db_err}")

            return {
                "status": "success",
                "type": "pack",
                "pack_name": clean_name,
                "images": built_images,
                "ports": list(set(all_ports)),
                "message": f"Built {len(built_images)} service(s)",
            }

        else:
            # Single Dockerfile build
            image_url = f"ghcr.io/{ghcr_username.lower()}/{clean_name}:latest"

            # Build
            build_process = await asyncio.create_subprocess_exec(
                "docker",
                "build",
                "-t",
                image_url,
                str(context_dir),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await asyncio.wait_for(
                build_process.communicate(), timeout=600
            )

            if build_process.returncode != 0:
                raise HTTPException(
                    status_code=500, detail=f"Build failed: {stderr.decode()[:500]}"
                )

            # Push
            push_process = await asyncio.create_subprocess_exec(
                "docker",
                "push",
                image_url,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            await asyncio.wait_for(push_process.communicate(), timeout=300)

            # Detect ports from Dockerfile
            ports = []
            dockerfile_path = context_dir / "Dockerfile"
            if dockerfile_path.exists():
                dockerfile_content = dockerfile_path.read_text()
                expose_matches = re.findall(r"EXPOSE\s+(\d+)", dockerfile_content)
                ports = [int(p) for p in expose_matches]

            # Store in metadata
            try:
                pool = await Database.get_pool()
                async with pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO docker_image_metadata (image_uri, ports, created_at)
                        VALUES ($1, $2, NOW())
                        ON CONFLICT (image_uri) DO UPDATE SET ports = $2
                    """,
                        image_url,
                        json.dumps(ports),
                    )
            except:
                pass

            return {
                "status": "success",
                "type": "image",
                "image_url": image_url,
                "ports": ports,
                "message": f"Built and pushed {image_url}",
            }

    except HTTPException:
        raise
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Build timed out")
    except Exception as e:
        logger.error(f"GitHub build failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        # Cleanup
        shutil.rmtree(build_dir, ignore_errors=True)


# =============================================================================
# Image Build API - Build and push Docker images
# =============================================================================


def cleanup_old_builds():
    """Remove build directories older than 1 hour"""
    builds_dir = Path("/tmp/image-builds")
    if not builds_dir.exists():
        return

    import time

    one_hour_ago = time.time() - 3600

    for build_dir in builds_dir.iterdir():
        if build_dir.is_dir():
            try:
                # Check modification time
                if build_dir.stat().st_mtime < one_hour_ago:
                    shutil.rmtree(build_dir, ignore_errors=True)
                    logger.info(f"Cleaned up old build: {build_dir}")
            except Exception as e:
                logger.warning(f"Failed to clean up {build_dir}: {e}")


@api_router.post("/admin/images/build")
async def build_docker_image(
    file: UploadFile = File(...),
    image_name: str = Form(...),
    admin: dict = Depends(require_admin),
):
    """
    Build Docker image(s) from uploaded ZIP and push to Registry/GHCR.

    Supports:
    - Single Dockerfile: Builds one image
    - Docker Compose: Builds ALL service images as a "Challenge Pack"
    """
    import yaml

    # Clean up old builds first
    cleanup_old_builds()

    # Get GHCR/Registry credentials
    ghcr_username = os.environ.get("GHCR_USERNAME")
    ghcr_token = os.environ.get("GHCR_TOKEN")

    # Try to get from database if not in env
    if not ghcr_username or not ghcr_token:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                username_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_username'"
                )
                token_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_token'"
                )
                if username_row:
                    ghcr_username = username_row["value"]
                if token_row:
                    ghcr_token = token_row["value"]
        except Exception as e:
            logger.warning(f"Could not fetch Registry settings from DB: {e}")

    is_local_registry = False
    registry_host = "ghcr.io"
    if ghcr_username and (":" in ghcr_username or "localhost" in ghcr_username or "127.0.0.1" in ghcr_username):
        is_local_registry = True
        registry_host = ghcr_username

    if not is_local_registry:
        if not ghcr_username or not ghcr_token:
            raise HTTPException(
                status_code=400,
                detail="GHCR not configured. Go to Image Registry settings.",
            )
    else:
        if not ghcr_username:
            raise HTTPException(
                status_code=400,
                detail="Registry host not configured. Go to Image Registry settings.",
            )

    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="File must be a ZIP archive")

    # Clean image name (will be used as pack name for compose)
    clean_name = image_name.lower().replace(" ", "-").replace("_", "-")
    clean_name = "".join(c for c in clean_name if c.isalnum() or c == "-")

    # Create temp directory
    build_dir = Path(f"/tmp/image-builds/{clean_name}-{uuid.uuid4().hex[:8]}")
    build_dir.mkdir(parents=True, exist_ok=True)

    try:
        # Save uploaded file
        zip_path = build_dir / "upload.zip"
        with open(zip_path, "wb") as f:
            content = await file.read()
            f.write(content)

        # Extract ZIP
        import zipfile

        with zipfile.ZipFile(zip_path, "r") as zip_ref:
            zip_ref.extractall(build_dir / "extracted")

        extracted_dir = build_dir / "extracted"

        # Handle wrapper folder (common when zipping a folder)
        subdirs = [
            d
            for d in extracted_dir.iterdir()
            if d.is_dir() and not d.name.startswith(".") and d.name != "__MACOSX"
        ]
        if (
            len(subdirs) == 1
            and not (extracted_dir / "Dockerfile").exists()
            and not (extracted_dir / "docker-compose.yml").exists()
        ):
            # ZIP contains a single folder - use it as root
            extracted_dir = subdirs[0]

        # Check for docker-compose.yml
        compose_path = None
        for compose_name in ["docker-compose.yml", "docker-compose.yaml"]:
            if (extracted_dir / compose_name).exists():
                compose_path = extracted_dir / compose_name
                break

        if not docker_client:
            raise HTTPException(
                status_code=500, detail="Docker not available on server"
            )

        if not is_local_registry:
            # Login to GHCR first
            docker_client.login(
                username=ghcr_username, password=ghcr_token, registry="ghcr.io"
            )
            logger.info("Logged in to GHCR")
        else:
            logger.info(f"Using local registry: {registry_host} (skipping login)")

        # =====================================
        # DOCKER COMPOSE BUILD (Multi-Container)
        # =====================================
        if compose_path:
            logger.info(f"Docker Compose detected: {compose_path}")

            with open(compose_path, "r") as f:
                compose_content = f.read()
                compose_data = yaml.safe_load(compose_content)

            services = compose_data.get("services", {})
            if not services:
                raise HTTPException(
                    status_code=400, detail="No services found in docker-compose.yml"
                )

            built_images = []
            all_ports = []

            for service_name, service_config in services.items():
                if not isinstance(service_config, dict):
                    continue

                # Determine build context
                build_config = service_config.get("build", None)
                service_image = service_config.get("image", None)

                if build_config:
                    # Service has a build context
                    if isinstance(build_config, str):
                        build_context = extracted_dir / build_config
                        dockerfile_name = "Dockerfile"
                    elif isinstance(build_config, dict):
                        build_context = extracted_dir / build_config.get("context", ".")
                        dockerfile_name = build_config.get("dockerfile", "Dockerfile")
                    else:
                        continue

                    # Check Dockerfile exists
                    dockerfile_path = build_context / dockerfile_name
                    if not dockerfile_path.exists():
                        logger.warning(
                            f"Dockerfile not found for service {service_name}: {dockerfile_path}"
                        )
                        continue

                    # Parse ports from Dockerfile
                    service_ports = []
                    try:
                        with open(dockerfile_path, "r") as df:
                            service_ports = parse_expose_from_dockerfile(df.read())
                    except:
                        pass

                    # Also get ports from compose service definition
                    compose_ports = service_config.get("ports", [])
                    for port_spec in compose_ports:
                        try:
                            if isinstance(port_spec, int):
                                if port_spec not in service_ports:
                                    service_ports.append(port_spec)
                            elif isinstance(port_spec, str):
                                # Parse "host:container" format
                                parts = port_spec.split(":")
                                container_port = int(parts[-1].split("/")[0])
                                if container_port not in service_ports:
                                    service_ports.append(container_port)
                        except:
                            pass

                    # Build image for this service
                    if is_local_registry:
                        service_image_name = f"{registry_host}/{clean_name}-{service_name}:latest"
                    else:
                        service_image_name = f"ghcr.io/{ghcr_username.lower()}/{clean_name}-{service_name}:latest"

                    logger.info(
                        f"Building service '{service_name}': {service_image_name}"
                    )

                    try:
                        image, build_logs = docker_client.images.build(
                            path=str(build_context),
                            dockerfile=dockerfile_name,
                            tag=service_image_name,
                            rm=True,
                        )

                        # Push to registry
                        logger.info(f"Pushing {service_image_name}")
                        docker_client.images.push(service_image_name)

                        # Make public (only for GHCR)
                        if not is_local_registry:
                            try:
                                async with httpx.AsyncClient() as client:
                                    pkg_name = f"{clean_name}-{service_name}"
                                    await client.patch(
                                        f"https://api.github.com/user/packages/container/{pkg_name}",
                                        headers={
                                            "Authorization": f"Bearer {ghcr_token}",
                                            "Accept": "application/vnd.github+json",
                                            "X-GitHub-Api-Version": "2022-11-28",
                                        },
                                        json={"visibility": "public"},
                                        timeout=10.0,
                                    )
                            except:
                                pass

                        built_images.append(
                            {
                                "name": service_name,  # Changed from 'service' to 'name'
                                "image": service_image_name,
                                "ports": service_ports,
                            }
                        )

                        for p in service_ports:
                            if p not in all_ports:
                                all_ports.append(p)

                        logger.info(
                            f"Built and pushed {service_name} with ports {service_ports}"
                        )

                    except Exception as build_err:
                        logger.error(
                            f"Failed to build service {service_name}: {build_err}"
                        )
                        # Continue with other services

                elif service_image:
                    # Service uses a pre-built image
                    service_ports = []
                    compose_ports = service_config.get("ports", [])
                    for port_spec in compose_ports:
                        try:
                            if isinstance(port_spec, int):
                                service_ports.append(port_spec)
                            elif isinstance(port_spec, str):
                                parts = port_spec.split(":")
                                container_port = int(parts[-1].split("/")[0])
                                if container_port not in service_ports:
                                    service_ports.append(container_port)
                        except:
                            pass

                    built_images.append(
                        {
                            "name": service_name,  # Changed from 'service' to 'name'
                            "image": service_image,
                            "ports": service_ports,
                            "prebuild": True,
                        }
                    )

                    for p in service_ports:
                        if p not in all_ports:
                            all_ports.append(p)

            if not built_images:
                raise HTTPException(
                    status_code=400,
                    detail="No services could be built from docker-compose.yml",
                )

            # Store as Challenge Pack in database
            try:
                pool = await Database.get_pool()
                async with pool.acquire() as conn:
                    # Create challenge_packs table if not exists
                    await conn.execute("""
                        CREATE TABLE IF NOT EXISTS challenge_packs (
                            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                            pack_name TEXT UNIQUE NOT NULL,
                            display_name TEXT NOT NULL,
                            images JSONB NOT NULL,
                            combined_ports JSONB NOT NULL,
                            compose_content TEXT,
                            is_multi_container BOOLEAN DEFAULT TRUE,
                            created_at TIMESTAMP DEFAULT NOW(),
                            updated_at TIMESTAMP DEFAULT NOW()
                        )
                    """)

                    pack_id = uuid.uuid4()
                    await conn.execute(
                        """
                        INSERT INTO challenge_packs (id, pack_name, display_name, images, combined_ports, compose_content)
                        VALUES ($1, $2, $3, $4, $5, $6)
                        ON CONFLICT (pack_name) DO UPDATE SET
                            images = EXCLUDED.images,
                            combined_ports = EXCLUDED.combined_ports,
                            compose_content = EXCLUDED.compose_content,
                            updated_at = NOW()
                    """,
                        pack_id,
                        clean_name,
                        image_name,
                        json.dumps(built_images),
                        json.dumps(all_ports),
                        compose_content,
                    )

                    logger.info(
                        f"Stored challenge pack '{clean_name}' with {len(built_images)} images"
                    )
            except Exception as db_error:
                logger.warning(f"Could not store challenge pack: {db_error}")

            # Clean up
            shutil.rmtree(build_dir, ignore_errors=True)

            return {
                "status": "success",
                "type": "pack",
                "pack_name": clean_name,
                "images": built_images,
                "ports": all_ports,
                "message": f'Challenge Pack "{clean_name}" built with {len(built_images)} container(s)!',
            }

        # =====================================
        # SINGLE DOCKERFILE BUILD
        # =====================================
        else:
            # Find Dockerfile
            dockerfile_path = None

            if (extracted_dir / "Dockerfile").exists():
                dockerfile_path = extracted_dir / "Dockerfile"
            else:
                # Check one level deep
                for subdir in extracted_dir.iterdir():
                    if subdir.is_dir() and (subdir / "Dockerfile").exists():
                        dockerfile_path = subdir / "Dockerfile"
                        extracted_dir = subdir
                        break

            if not dockerfile_path:
                raise HTTPException(
                    status_code=400,
                    detail="No Dockerfile or docker-compose.yml found in ZIP",
                )

            # Parse Dockerfile for EXPOSE ports
            detected_ports = []
            dockerfile_content = ""
            try:
                with open(dockerfile_path, "r") as df:
                    dockerfile_content = df.read()
                    detected_ports = parse_expose_from_dockerfile(dockerfile_content)
            except Exception as e:
                logger.warning(f"Could not parse Dockerfile for ports: {e}")

            if is_local_registry:
                full_image_name = f"{registry_host}/{clean_name}:latest"
            else:
                full_image_name = f"ghcr.io/{ghcr_username.lower()}/{clean_name}:latest"

            logger.info(f"Building single image: {full_image_name}")

            try:
                image, build_logs = docker_client.images.build(
                    path=str(extracted_dir), tag=full_image_name, rm=True
                )
                logger.info(f"Image built successfully: {full_image_name}")

                # Push to registry
                logger.info(f"Pushing image to registry: {full_image_name}")
                docker_client.images.push(full_image_name)

                # Make public (only for GHCR)
                if not is_local_registry:
                    try:
                        async with httpx.AsyncClient() as client:
                            await client.patch(
                                f"https://api.github.com/user/packages/container/{clean_name}",
                                headers={
                                    "Authorization": f"Bearer {ghcr_token}",
                                    "Accept": "application/vnd.github+json",
                                    "X-GitHub-Api-Version": "2022-11-28",
                                },
                                json={"visibility": "public"},
                                timeout=10.0,
                            )
                    except:
                        pass

                # Store image metadata
                try:
                    pool = await Database.get_pool()
                    async with pool.acquire() as conn:
                        await conn.execute("""
                            CREATE TABLE IF NOT EXISTS docker_image_metadata (
                                id SERIAL PRIMARY KEY,
                                image_url TEXT UNIQUE NOT NULL,
                                image_name TEXT,
                                ports JSONB DEFAULT '[]',
                                dockerfile_content TEXT,
                                created_at TIMESTAMP DEFAULT NOW(),
                                updated_at TIMESTAMP DEFAULT NOW()
                            )
                        """)

                        await conn.execute(
                            """
                            INSERT INTO docker_image_metadata (image_url, image_name, ports, dockerfile_content)
                            VALUES ($1, $2, $3, $4)
                            ON CONFLICT (image_url) DO UPDATE SET
                                ports = EXCLUDED.ports,
                                dockerfile_content = EXCLUDED.dockerfile_content,
                                updated_at = NOW()
                        """,
                            full_image_name,
                            clean_name,
                            json.dumps(detected_ports),
                            dockerfile_content,
                        )
                except Exception as db_error:
                    logger.warning(f"Could not store image metadata: {db_error}")

                # Clean up
                shutil.rmtree(build_dir, ignore_errors=True)

                return {
                    "status": "success",
                    "type": "single",
                    "image": full_image_name,
                    "ports": detected_ports,
                    "message": f"Image {clean_name} built and pushed to registry!",
                }

            except Exception as build_error:
                logger.error(f"Docker build/push failed: {build_error}")
                shutil.rmtree(build_dir, ignore_errors=True)
                raise HTTPException(
                    status_code=500, detail=f"Build failed: {str(build_error)}"
                )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Image build error: {e}")
        shutil.rmtree(build_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=str(e))


@api_router.delete("/admin/images/{image_name:path}")
async def delete_docker_image(image_name: str, admin: dict = Depends(require_admin)):
    """Remove an image reference from the database (does not delete from GHCR)"""
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Remove from docker_image_metadata table
            await conn.execute(
                """
                DELETE FROM docker_image_metadata WHERE image_url ILIKE $1
            """,
                f"%{image_name}%",
            )

            # Count challenges still using this image
            count = await conn.fetchval(
                """
                SELECT COUNT(*) FROM ctf_public_challenges 
                WHERE "dockerImage" ILIKE $1
            """,
                f"%{image_name}%",
            )

            return {
                "success": True,
                "message": f"Image reference removed from metadata.",
                "challenges_affected": count,
                "note": "To delete from GHCR, visit: https://github.com/settings/packages",
            }
    except Exception as e:
        logger.error(f"Failed to delete image reference: {e}")
        return {"success": False, "message": str(e)}


@api_router.post("/admin/images/cleanup-orphans")
async def cleanup_orphaned_images(admin: dict = Depends(require_admin)):
    """Remove all orphaned image references from database that no longer exist in GHCR"""
    cleaned = []

    # Get GHCR credentials
    ghcr_username = os.environ.get("GHCR_USERNAME", "")
    ghcr_token = os.environ.get("GHCR_TOKEN", "")

    if not ghcr_username or not ghcr_token:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                username_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_username'"
                )
                token_row = await conn.fetchrow(
                    "SELECT value FROM admin_settings WHERE key = 'ghcr_token'"
                )
                if username_row:
                    ghcr_username = username_row["value"]
                if token_row:
                    ghcr_token = token_row["value"]
        except:
            pass

    if not ghcr_token or not ghcr_username:
        return {
            "success": False,
            "message": "GHCR not configured. Cannot determine orphaned images.",
        }

    # Get GHCR images
    ghcr_images = set()
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                "https://api.github.com/user/packages?package_type=container",
                headers={
                    "Authorization": f"Bearer {ghcr_token}",
                    "Accept": "application/vnd.github+json",
                },
                timeout=10.0,
            )
            if resp.status_code == 200:
                for pkg in resp.json():
                    owner = pkg.get("owner", {}).get("login", ghcr_username)
                    image_url = f"ghcr.io/{owner.lower()}/{pkg['name'].lower()}:latest"
                    ghcr_images.add(image_url.lower())
            else:
                return {
                    "success": False,
                    "message": f"GHCR API error: {resp.status_code}",
                }
    except Exception as e:
        return {"success": False, "message": f"Failed to fetch GHCR images: {e}"}

    # Get database images and clean orphans
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Get all DB images
            rows = await conn.fetch("""
                SELECT DISTINCT "dockerImage" as docker_image FROM ctf_public_challenges 
                WHERE "dockerImage" IS NOT NULL AND "dockerImage" != ''
            """)

            for row in rows:
                img = row["docker_image"].lower()
                if img not in ghcr_images:
                    # This is an orphan - clear it from challenges
                    await conn.execute(
                        """
                        UPDATE ctf_public_challenges 
                        SET "dockerImage" = NULL, "hasDocker" = FALSE
                        WHERE LOWER("dockerImage") = $1
                    """,
                        img,
                    )
                    cleaned.append(row["docker_image"])

            # Also clean metadata table
            await conn.execute(
                """
                DELETE FROM docker_image_metadata 
                WHERE LOWER(image_url) NOT IN (SELECT unnest($1::text[]))
            """,
                list(ghcr_images) if ghcr_images else [""],
            )

    except Exception as e:
        logger.error(f"Cleanup error: {e}")
        return {"success": False, "message": str(e)}

    return {
        "success": True,
        "cleaned_count": len(cleaned),
        "cleaned_images": cleaned,
        "ghcr_image_count": len(ghcr_images),
    }


@api_router.delete("/admin/challenge-packs/{pack_id}")
async def delete_challenge_pack(pack_id: str, admin: dict = Depends(require_admin)):
    """Delete a challenge pack by ID"""
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Check if pack exists
            pack = await conn.fetchrow(
                "SELECT id, pack_name, display_name FROM challenge_packs WHERE id::text = $1",
                pack_id,
            )
            if not pack:
                raise HTTPException(status_code=404, detail="Challenge pack not found")

            # Delete the pack
            await conn.execute(
                "DELETE FROM challenge_packs WHERE id::text = $1", pack_id
            )

            logger.info(
                f"Challenge pack '{pack['display_name']}' ({pack_id}) deleted by admin {admin.get('email')}"
            )

            return {
                "success": True,
                "message": f"Challenge pack '{pack['display_name']}' deleted",
                "pack_name": pack["pack_name"],
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to delete challenge pack: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@api_router.post("/admin/images/metadata")
async def get_image_metadata(
    image_url: str = Form(...), admin: dict = Depends(require_admin)
):
    """Get stored metadata for a Docker image, including detected ports"""
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Ensure table exists
            await conn.execute("""
                CREATE TABLE IF NOT EXISTS docker_image_metadata (
                    id SERIAL PRIMARY KEY,
                    image_url TEXT UNIQUE NOT NULL,
                    image_name TEXT,
                    ports JSONB DEFAULT '[]',
                    dockerfile_content TEXT,
                    created_at TIMESTAMP DEFAULT NOW(),
                    updated_at TIMESTAMP DEFAULT NOW()
                )
            """)

            row = await conn.fetchrow(
                """
                SELECT image_url, image_name, ports, dockerfile_content
                FROM docker_image_metadata
                WHERE image_url = $1
            """,
                image_url,
            )

            if row:
                ports = row["ports"]
                if isinstance(ports, str):
                    ports = json.loads(ports)
                return {
                    "found": True,
                    "image_url": row["image_url"],
                    "image_name": row["image_name"],
                    "ports": ports or [],
                    "dockerfile_content": row["dockerfile_content"],
                }
            else:
                return {
                    "found": False,
                    "image_url": image_url,
                    "ports": [],
                    "message": "No metadata found for this image. Ports need to be set manually.",
                }
    except Exception as e:
        logger.error(f"Error fetching image metadata: {e}")
        return {"found": False, "image_url": image_url, "ports": [], "message": str(e)}


@api_router.post("/admin/challenges/upload")
async def admin_create_challenge_with_docker(
    file: UploadFile = File(...),
    challenge_data: str = Form(...),
    admin: dict = Depends(require_admin),
):
    """
    Create a new challenge with Docker files (ZIP upload).
    The ZIP must contain a Dockerfile at the root.
    """
    # Parse challenge data from JSON string
    try:
        data = json.loads(challenge_data)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid challenge data JSON")

    # Validate file type
    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="File must be a ZIP archive")

    challenge_id = generate_uuid()
    build_dir = DOCKER_BUILDS_DIR / challenge_id

    try:
        # Save and extract ZIP
        build_dir.mkdir(parents=True, exist_ok=True)
        zip_path = build_dir / "challenge.zip"

        with open(zip_path, "wb") as f:
            content = await file.read()
            f.write(content)

        # Extract ZIP
        with zipfile.ZipFile(zip_path, "r") as zip_ref:
            zip_ref.extractall(build_dir / "src")

        # Check for Dockerfile at root
        dockerfile_path = build_dir / "src" / "Dockerfile"
        if not dockerfile_path.exists():
            # Check if it's in a subdirectory (single folder in zip)
            src_contents = list((build_dir / "src").iterdir())
            if len(src_contents) == 1 and src_contents[0].is_dir():
                dockerfile_path = src_contents[0] / "Dockerfile"

        if not dockerfile_path.exists():
            shutil.rmtree(build_dir)
            raise HTTPException(
                status_code=400, detail="Dockerfile not found at root of ZIP"
            )

        # Build Docker image if docker client is available
        docker_image = None
        if docker_client:
            try:
                # Use GitHub Container Registry (GHCR) for image storage
                # Images are stored at: ghcr.io/<owner>/ctf-challenges/{short-id}
                ghcr_username = os.environ.get("GHCR_USERNAME", "rlabz")
                ghcr_token = os.environ.get(
                    "GHCR_TOKEN"
                )  # GitHub PAT with packages:write

                short_id = challenge_id[:8].lower()
                
                # Use local registry if no GHCR token is set
                if not ghcr_token or ghcr_username == "":
                    image_name = f"localhost:5000/ctf-challenges/{short_id}:latest"
                else:
                    image_name = f"ghcr.io/{ghcr_username}/ctf-challenges/{short_id}:latest"

                logger.info(f"Building Docker image: {image_name}")

                # Build from dockerfile directory
                dockerfile_dir = dockerfile_path.parent
                image, build_logs = docker_client.images.build(
                    path=str(dockerfile_dir), tag=image_name, rm=True
                )
                logger.info(f"Docker image built successfully: {image_name}")

                # Push to GHCR or local registry
                if ghcr_token and ghcr_username:
                    try:
                        # Login to GHCR
                        docker_client.login(
                            username=ghcr_username,
                            password=ghcr_token,
                            registry="ghcr.io",
                        )
                        # Push the image
                        logger.info(f"Pushing image to GHCR: {image_name}")
                        push_logs = docker_client.images.push(image_name)
                        logger.info(f"Image pushed successfully to GHCR")
                        docker_image = image_name
                    except Exception as push_error:
                        logger.error(f"Failed to push to GHCR: {push_error}")
                        docker_image = f"local-only:{image_name}"
                else:
                    try:
                        # Push to local registry
                        logger.info(f"Pushing image to local registry: {image_name}")
                        push_logs = docker_client.images.push(image_name)
                        logger.info(f"Image pushed successfully to local registry")
                        docker_image = image_name
                    except Exception as push_error:
                        logger.error(f"Failed to push to local registry: {push_error}")
                        docker_image = f"local-only:{image_name}"

            except Exception as e:
                logger.error(f"Docker build failed: {e}")
                # Store path for manual build later
                docker_image = f"pending-build:{challenge_id}"
        else:
            # Docker not available, store for later build
            docker_image = f"pending-build:{challenge_id}"
            logger.warning("Docker not available, challenge stored for manual build")

        # Save challenge to database
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            hints = data.get("hints", [])
            questions = data.get("questions", [])

            await conn.execute(
                """
                INSERT INTO ctf_public_challenges (
                    id, "categoryId", title, description, difficulty, points,
                    flag, "dockerImage", "dockerCommand", hints, questions,
                    "isPublished", solves, "createdAt", "updatedAt"
                ) VALUES ($1, $2, $3, $4, $5::"CtfDifficulty", $6, $7, $8, $9, $10, $11, $12, 0, NOW(), NOW())
            """,
                challenge_id,
                data.get("category_id"),
                data.get("title"),
                data.get("description"),
                data.get("difficulty", "medium").upper(),
                data.get("points", 100),
                data.get("flag", ""),
                docker_image,
                None,  # dockerCommand deprecated
                json.dumps(hints),
                json.dumps(questions),
                data.get("is_published", True),
            )

        return {
            "id": challenge_id,
            "docker_image": docker_image,
            "build_status": "success"
            if docker_image and not docker_image.startswith("pending")
            else "pending",
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Challenge upload failed: {e}")
        if build_dir.exists():
            shutil.rmtree(build_dir)
        raise HTTPException(
            status_code=500, detail=f"Failed to process upload: {str(e)}"
        )


@api_router.put("/admin/challenges/{challenge_id}/upload")
async def admin_update_challenge_with_docker(
    challenge_id: str,
    file: UploadFile = File(...),
    challenge_data: str = Form(...),
    admin: dict = Depends(require_admin),
):
    """
    Update an existing challenge with new Docker files (ZIP upload).
    """
    # Parse challenge data from JSON string
    try:
        data = json.loads(challenge_data)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid challenge data JSON")

    # Validate file type
    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="File must be a ZIP archive")

    build_dir = DOCKER_BUILDS_DIR / challenge_id

    try:
        # Clean up old build dir
        if build_dir.exists():
            shutil.rmtree(build_dir)

        # Save and extract ZIP
        build_dir.mkdir(parents=True, exist_ok=True)
        zip_path = build_dir / "challenge.zip"

        with open(zip_path, "wb") as f:
            content = await file.read()
            f.write(content)

        # Extract ZIP
        with zipfile.ZipFile(zip_path, "r") as zip_ref:
            zip_ref.extractall(build_dir / "src")

        # Check for Dockerfile
        dockerfile_path = build_dir / "src" / "Dockerfile"
        if not dockerfile_path.exists():
            src_contents = list((build_dir / "src").iterdir())
            if len(src_contents) == 1 and src_contents[0].is_dir():
                dockerfile_path = src_contents[0] / "Dockerfile"

        if not dockerfile_path.exists():
            shutil.rmtree(build_dir)
            raise HTTPException(
                status_code=400, detail="Dockerfile not found at root of ZIP"
            )

        # Build Docker image
        docker_image = None
        if docker_client:
            try:
                # Use GitHub Container Registry (GHCR)
                ghcr_username = os.environ.get("GHCR_USERNAME", "rlabz")
                ghcr_token = os.environ.get("GHCR_TOKEN")

                short_id = challenge_id[:8].lower()
                image_name = f"ghcr.io/{ghcr_username}/ctf-challenges/{short_id}:latest"

                dockerfile_dir = dockerfile_path.parent
                image, _ = docker_client.images.build(
                    path=str(dockerfile_dir), tag=image_name, rm=True
                )
                logger.info(f"Docker image built: {image_name}")

                # Push to GHCR
                if ghcr_token:
                    try:
                        docker_client.login(
                            username=ghcr_username,
                            password=ghcr_token,
                            registry="ghcr.io",
                        )
                        docker_client.images.push(image_name)
                        docker_image = image_name
                        logger.info(f"Image pushed to GHCR: {image_name}")
                    except Exception as push_error:
                        logger.error(f"GHCR push failed: {push_error}")
                        docker_image = f"local-only:{image_name}"
                else:
                    docker_image = f"local-only:{image_name}"
            except Exception as e:
                logger.error(f"Docker build failed: {e}")
                docker_image = f"pending-build:{challenge_id}"
        else:
            docker_image = f"pending-build:{challenge_id}"

        # Update challenge in database
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            hints = data.get("hints", [])
            questions = data.get("questions", [])

            await conn.execute(
                """
                UPDATE ctf_public_challenges SET
                    "categoryId" = $1, title = $2, description = $3, difficulty = $4::"CtfDifficulty",
                    points = $5, flag = $6, "dockerImage" = $7, "dockerCommand" = $8,
                    hints = $9, questions = $10, "isPublished" = $11, "updatedAt" = NOW()
                WHERE id::text = $12
            """,
                data.get("category_id"),
                data.get("title"),
                data.get("description"),
                data.get("difficulty", "medium").upper(),
                data.get("points", 100),
                data.get("flag", ""),
                docker_image,
                None,  # dockerCommand deprecated
                json.dumps(hints),
                json.dumps(questions),
                data.get("is_published", True),
                challenge_id,
            )

        return {
            "id": challenge_id,
            "docker_image": docker_image,
            "build_status": "success"
            if docker_image and not docker_image.startswith("pending")
            else "pending",
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Challenge update failed: {e}")
        if build_dir.exists():
            shutil.rmtree(build_dir)
        raise HTTPException(
            status_code=500, detail=f"Failed to process upload: {str(e)}"
        )


# ===========================================
# ADMIN: DASHBOARD
# ===========================================


@api_router.get("/admin/dashboard")
async def admin_dashboard(admin: dict = Depends(require_admin)):
    """Get admin dashboard statistics"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        stats = {}

        # Basic counts
        stats["total_users"] = await conn.fetchval("SELECT COUNT(*) FROM users")
        stats["total_challenges"] = await conn.fetchval(
            'SELECT COUNT(*) FROM ctf_public_challenges WHERE "isPublished" = true'
        )

        # Optional tables (may not exist in stripped test environment)
        for tbl, key in [("ctf_courses", "total_courses"), ("ctf_modules", "total_modules"), ("ctf_enrollments", "total_enrollments"), ("ctf_progress", "completed_challenges")]:
            try:
                stats[key] = await conn.fetchval(f"SELECT COUNT(*) FROM {tbl}")
            except Exception:
                stats[key] = 0

        # Categories count (from public challenges)
        stats["total_categories"] = (
            await conn.fetchval(
                'SELECT COUNT(DISTINCT "categoryId") FROM ctf_public_challenges WHERE "isPublished" = true'
            )
            or 0
        )

        # Submissions stats (from public challenge progress)
        stats["total_submissions"] = (
            await conn.fetchval("SELECT COUNT(*) FROM ctf_public_progress") or 0
        )
        stats["correct_submissions"] = (
            await conn.fetchval(
                "SELECT COUNT(*) FROM ctf_public_progress WHERE solved = true"
            )
            or 0
        )

        # Top users by score (leaderboard style)
        top_users = await conn.fetch("""
            SELECT u.id, u.name as username, u.email, u."ctfScore" as score
            FROM users u
            WHERE u."ctfScore" > 0
            ORDER BY u."ctfScore" DESC
            LIMIT 5
        """)
        stats["top_users"] = [dict(u) for u in top_users]

        # Recent solves (from public challenge progress)
        recent_solves = await conn.fetch("""
            SELECT p.id, p."solvedAt" as solved_at, p."scoreEarned" as score_earned,
                   u.name as username, c.title as challenge_title
            FROM ctf_public_progress p
            JOIN users u ON p."userId" = u.id
            JOIN ctf_public_challenges c ON p."challengeId" = c.id
            WHERE p.solved = true
            ORDER BY p."solvedAt" DESC NULLS LAST
            LIMIT 5
        """)
        stats["recent_solves"] = [dict(r) for r in recent_solves]

        # Recent enrollments
        try:
            recent_enrollments = await conn.fetch("""
                SELECT e."enrolledAt", u.name, u.email, c.title as course
                FROM ctf_enrollments e
                JOIN users u ON e."userId" = u.id
                JOIN ctf_courses cc ON e."ctfCourseId" = cc.id
                JOIN courses c ON cc."lmsCourseId" = c.id
                ORDER BY e."enrolledAt" DESC
                LIMIT 5
            """)
            stats["recent_enrollments"] = [dict(r) for r in recent_enrollments]
        except Exception:
            stats["recent_enrollments"] = []

        # Active containers from Nexus Engine
        try:
            nexus_url = os.getenv("NEXUS_ENGINE_URL", "http://localhost:8081")
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    f"{nexus_url}/api/v1/admin/stats",
                    headers=_get_nexus_headers(),
                )
                if resp.status_code == 200:
                    nexus_stats = resp.json()
                    stats["active_containers"] = nexus_stats.get("active_sessions", 0)
                else:
                    stats["active_containers"] = 0
        except Exception:
            stats["active_containers"] = 0

        return stats


# ===========================================
# ADMIN: CHALLENGE MANAGEMENT
# ===========================================


@api_router.get("/admin/challenges")
async def admin_get_challenges(
    module_id: Optional[str] = None, admin: dict = Depends(require_admin)
):
    """Get all challenges (with flags for admin)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if module_id:
            challenges = await conn.fetch(
                """
                SELECT * FROM ctf_challenges WHERE "ctfModuleId" = $1
                ORDER BY "orderIndex", "topicNumber"
            """,
                module_id,
            )
        else:
            challenges = await conn.fetch("""
                SELECT * FROM ctf_challenges ORDER BY "ctfModuleId", "orderIndex"
            """)
        return [dict(c) for c in challenges]


@api_router.post("/admin/challenges")
async def admin_create_challenge(
    data: StudentChallengeCreate, admin: dict = Depends(require_admin)
):
    """Create a new challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        challenge_id = generate_uuid()

        # Prepare flags and hints as JSON
        flags = [
            {"flag": f.flag, "points": f.points, "description": f.description}
            for f in data.flags
        ]

        await conn.execute(
            """
            INSERT INTO ctf_challenges (
                id, "ctfModuleId", title, "shortDescription", context,
                "topicNumber", "topicName", "isCapstone", difficulty,
                "dockerImage", "dockerCompose", flags, hints, points,
                "orderIndex", "isPublished", "solveCount", "createdAt", "updatedAt"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'MEDIUM', $9, $10, $11, $12, $13, $14, true, 0, NOW(), NOW())
        """,
            challenge_id,
            data.module_id,
            data.title,
            data.short_description,
            data.context,
            data.topic_number,
            data.topic_name,
            data.is_capstone,
            data.docker_image,
            data.docker_compose,
            json.dumps(flags),
            json.dumps(data.hints),
            data.points,
            data.order,
        )

        return {"id": challenge_id}


@api_router.put("/admin/challenges/{challenge_id}")
async def admin_update_challenge(
    challenge_id: str, data: dict, admin: dict = Depends(require_admin)
):
    """Update a challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Build update query dynamically
        updates = []
        values = []

        field_mapping = {
            "title": "title",
            "short_description": '"shortDescription"',
            "context": "context",
            "topic_number": '"topicNumber"',
            "topic_name": '"topicName"',
            "is_capstone": '"isCapstone"',
            "docker_image": '"dockerImage"',
            "docker_compose": '"dockerCompose"',
            "points": "points",
            "order": '"orderIndex"',
        }

        idx = 1
        for key, column in field_mapping.items():
            if key in data:
                updates.append(f"{column} = ${idx}")
                values.append(data[key])
                idx += 1

        if "flags" in data:
            updates.append(f"flags = ${idx}")
            values.append(json.dumps(data["flags"]))
            idx += 1

        if "hints" in data:
            updates.append(f"hints = ${idx}")
            values.append(json.dumps(data["hints"]))
            idx += 1

        if updates:
            updates.append('"updatedAt" = NOW()')
            values.append(challenge_id)

            await conn.execute(
                f"UPDATE ctf_challenges SET {', '.join(updates)} WHERE id = ${idx}",
                *values,
            )

        return {"success": True}


@api_router.delete("/admin/challenges/{challenge_id}")
async def admin_delete_challenge(
    challenge_id: str, admin: dict = Depends(require_admin)
):
    """Delete a challenge"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            "DELETE FROM ctf_challenges WHERE id::text = $1", challenge_id
        )
        return {"success": True}


# ===========================================
# NEXUS ENGINE INTEGRATION
# (Container orchestration for CTF challenges)
# ===========================================

NEXUS_ENGINE_URL = os.environ.get("NEXUS_ENGINE_URL", "http://127.0.0.1:8081")
NEXUS_API_KEY = os.environ.get("NEXUS_API_KEY", "")


def _get_nexus_headers(user_id: str = None) -> dict:
    headers = {}
    if NEXUS_API_KEY:
        headers["Authorization"] = f"Bearer {NEXUS_API_KEY}"
    if user_id:
        headers["X-User-ID"] = user_id
    return headers


def _nexus_client() -> httpx.AsyncClient:
    """Return an httpx.AsyncClient pre-configured with the Nexus API key.
    Use this instead of httpx.AsyncClient() for ALL Nexus Engine calls so
    the Authorization header is always injected, even in call-sites that
    don't explicitly call _get_nexus_headers().
    """
    default_headers = {}
    if NEXUS_API_KEY:
        default_headers["Authorization"] = f"Bearer {NEXUS_API_KEY}"
    return httpx.AsyncClient(headers=default_headers, timeout=30.0)


# Nexus session storage (user_id -> session_id mapping)
nexus_sessions: Dict[str, Dict[str, str]] = {}  # {user_id: {challenge_id: session_id}}
# Active attackbox sessions (browser pods), user_id -> session_id. Not the
# source of truth: the engine is, and this is just a fast lookup.
attackbox_sessions: Dict[str, str] = {}

# Rate limiting: track last start request per user
nexus_start_cooldowns: Dict[str, datetime] = {}  # {user_id: last_start_timestamp}
NEXUS_START_COOLDOWN_SECONDS = 45  # Minimum seconds between start requests


# ===========================================
# NEXUS TERMINAL PROXY
# ===========================================
# The engine requires the API key on every route, including the WebSocket
# handshake, and a browser cannot set headers on a WebSocket. The key must never
# reach the browser, so this proxy is the only way in.
#
# It also enforces ownership. The engine attaches anyone who presents a valid
# session id, so without this check a leaked id is a shell in someone else's
# environment. Ownership is read from the engine, not from the in-process
# `nexus_sessions` cache, which is empty after a restart.
NEXUS_WS_UNAUTHORIZED = 4401
NEXUS_WS_FORBIDDEN = 4403
NEXUS_WS_NOT_FOUND = 4404
NEXUS_WS_UPSTREAM = 4502


def _engine_ws_url(session_id: str) -> str:
    base = NEXUS_ENGINE_URL.rstrip("/")
    if base.startswith("https://"):
        base = "wss://" + base[len("https://"):]
    elif base.startswith("http://"):
        base = "ws://" + base[len("http://"):]
    return f"{base}/api/v1/sessions/{session_id}/terminal"


async def _open_engine_terminal(session_id: str):
    """Connect to the engine's PTY WebSocket as the trusted server."""
    import websockets

    headers = {"Authorization": f"Bearer {NEXUS_API_KEY}"} if NEXUS_API_KEY else {}
    kwargs = {"open_timeout": 10, "ping_interval": 20, "max_size": None}
    url = _engine_ws_url(session_id)
    try:
        # websockets < 14
        return await websockets.connect(url, extra_headers=headers, **kwargs)
    except TypeError:
        # websockets >= 14 renamed the argument
        return await websockets.connect(url, additional_headers=headers, **kwargs)


async def _nexus_session_owner(session_id: str):
    """Return (http_status, user_id_or_None) for a session, asking the engine."""
    async with _nexus_client() as client:
        res = await client.get(f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}")
    if res.status_code != 200:
        return res.status_code, None
    return 200, (res.json() or {}).get("user_id")


@api_router.websocket("/nexus/sessions/{session_id}/terminal")
async def nexus_terminal_proxy(
    websocket: WebSocket, session_id: str, token: str = Query("")
):
    """Authenticated, ownership-checked WebSocket PTY proxy to nexus-engine."""
    # Accept first so the client gets a close code and reason instead of the
    # opaque 403 Starlette sends for a rejected handshake.
    await websocket.accept()

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("user_id")
    except Exception:
        await websocket.close(code=NEXUS_WS_UNAUTHORIZED, reason="invalid token")
        return
    if not user_id:
        await websocket.close(code=NEXUS_WS_UNAUTHORIZED, reason="invalid token")
        return

    try:
        engine_status, owner = await _nexus_session_owner(session_id)
    except httpx.HTTPError as e:
        logger.warning(f"[NEXUS-WS] engine unreachable for {session_id}: {e}")
        await websocket.close(code=NEXUS_WS_UPSTREAM, reason="engine unreachable")
        return

    if engine_status == 404:
        await websocket.close(code=NEXUS_WS_NOT_FOUND, reason="session not found")
        return
    if engine_status != 200:
        logger.warning(
            f"[NEXUS-WS] engine returned {engine_status} for session {session_id}"
        )
        await websocket.close(code=NEXUS_WS_UPSTREAM, reason="engine error")
        return
    if owner != user_id:
        logger.warning(
            f"[NEXUS-WS] user {user_id} attempted to attach to session "
            f"{session_id} owned by {owner}"
        )
        await websocket.close(code=NEXUS_WS_FORBIDDEN, reason="not your session")
        return

    try:
        upstream = await _open_engine_terminal(session_id)
    except Exception as e:
        logger.warning(f"[NEXUS-WS] cannot open engine terminal {session_id}: {e}")
        await websocket.close(code=NEXUS_WS_UPSTREAM, reason="terminal unavailable")
        return

    async def client_to_engine():
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                return
            if message.get("text") is not None:
                await upstream.send(message["text"])
            elif message.get("bytes") is not None:
                await upstream.send(message["bytes"])

    async def engine_to_client():
        async for message in upstream:
            if isinstance(message, bytes):
                await websocket.send_bytes(message)
            else:
                await websocket.send_text(message)

    tasks = [
        asyncio.create_task(client_to_engine()),
        asyncio.create_task(engine_to_client()),
    ]
    try:
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        for task in done:
            if task.cancelled():
                continue
            exc = task.exception()
            if isinstance(exc, WebSocketDisconnect):
                logger.info(f"[NEXUS-WS] client left session {session_id}")
            elif exc is not None:
                logger.info(f"[NEXUS-WS] session {session_id} ended: {exc!r}")
    finally:
        await upstream.close()
        try:
            await websocket.close()
        except Exception:
            pass


class NexusSessionRequest(BaseModel):
    challenge_id: str


# ===========================================
# ATTACKBOX (BROWSER ENV PODS)
# ===========================================


class AttackboxStartRequest(BaseModel):
    # Optional: mount the challenge's files into /artifacts. The engine
    # resolves this to its own artefact root; arbitrary caller-supplied paths
    # are not accepted (D-009).
    artifact_challenge_id: Optional[str] = None


async def _active_attackbox_session(user_id: str) -> Optional[Dict[str, Any]]:
    """Return the user's running env session, or None."""
    try:
        async with _nexus_client() as client:
            res = await client.get(f"{NEXUS_ENGINE_URL}/api/v1/sessions", timeout=15.0)
    except httpx.HTTPError as e:
        logger.warning(f"[ATTACKBOX] engine unreachable for list: {e}")
        return None
    if res.status_code != 200:
        return None
    for s in (res.json() or {}).get("sessions", []):
        if (
            s.get("user_id") == user_id
            and s.get("role") == "env"
            and s.get("status") == "running"
        ):
            return s
    return None


@api_router.post("/attackbox/start")
async def start_attackbox(
    request: Optional[AttackboxStartRequest] = None,
    current_user: dict = Depends(get_current_user),
):
    """Start (or return the existing) BrowserAttackBox for the current user."""
    user_id = str(current_user["id"])

    # Per-challenge opt-out: an organiser can hide the AttackBox on a challenge
    # so students cannot farm pods out of curiosity. Checked before the
    # "already running" shortcut so a disabled challenge never surfaces one.
    if request is not None and request.artifact_challenge_id:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            allowed = await conn.fetchval(
                'SELECT "allowAttackbox" FROM ctf_public_challenges WHERE id::text = $1 OR slug = $1',
                request.artifact_challenge_id,
            )
        if allowed is False:
            raise HTTPException(
                status_code=403, detail="AttackBox is disabled for this challenge"
            )

    existing = await _active_attackbox_session(user_id)
    if existing:
        attackbox_sessions[user_id] = existing["session_id"]
        return {
            "success": True,
            "session_id": existing["session_id"],
            "status": existing.get("status"),
            "expires_at": existing.get("expires_at"),
            "already_running": True,
        }

    body: Dict[str, Any] = {"user_id": user_id}
    if request is not None and request.artifact_challenge_id:
        body["artifact_challenge_id"] = request.artifact_challenge_id

    try:
        async with _nexus_client() as client:
            spawn = await client.post(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/env",
                json=body,
                timeout=180.0,
            )
            # The engine refuses a missing artefact directory. A box without
            # the mount is still useful (terminal + workspace), so retry
            # without it instead of failing the whole start.
            if (
                spawn.status_code == 400
                and body.get("artifact_challenge_id")
                and "ARTIFACTS_NOT_FOUND" in spawn.text
            ):
                logger.warning(
                    f"[ATTACKBOX] artefacts unavailable for challenge "
                    f"{body['artifact_challenge_id']}; starting without the mount"
                )
                body.pop("artifact_challenge_id", None)
                spawn = await client.post(
                    f"{NEXUS_ENGINE_URL}/api/v1/sessions/env",
                    json=body,
                    timeout=180.0,
                )
    except httpx.HTTPError as e:
        logger.warning(f"[ATTACKBOX] engine unreachable to spawn: {e}")
        raise HTTPException(status_code=503, detail=f"Failed to start the attackbox: {e}")

    if spawn.status_code != 201:
        raise HTTPException(
            status_code=503,
            detail=f"Nexus error: {spawn.json().get('error', spawn.text)}",
        )

    data = spawn.json()
    attackbox_sessions[user_id] = data["session_id"]
    logger.info(f"[ATTACKBOX] started session {data['session_id']} for user {user_id}")
    return {
        "success": True,
        "session_id": data["session_id"],
        "status": data.get("status"),
        "expires_at": data.get("expires_at"),
        "artifacts_mounted": data.get("artifacts_mounted", False),
    }


@api_router.delete("/attackbox/sessions/{session_id}")
async def stop_attackbox(
    session_id: str, current_user: dict = Depends(get_current_user)
):
    """Stop the current user's BrowserAttackBox. Not a boss: ownership is
    checked against the engine, because the web app cache is empty after a
    restart."""
    user_id = str(current_user["id"])

    try:
        async with _nexus_client() as client:
            res = await client.get(f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}", timeout=15.0)
    except httpx.HTTPError as e:
        raise HTTPException(status_code=503, detail=f"Failed to stop the attackbox: {e}")

    if res.status_code == 200:
        sess = res.json()
        if sess.get("user_id") != user_id:
            raise HTTPException(status_code=404, detail="attackbox not found")
        async with _nexus_client() as client:
            await client.delete(f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}", timeout=30.0)
    elif res.status_code == 404:
        raise HTTPException(status_code=404, detail="attackbox not found")

    attackbox_sessions.pop(user_id, None)
    return {"success": True, "session_id": session_id}


class AttackboxExtendRequest(BaseModel):
    duration_minutes: int = 30


# Extension rules for an AttackBox. Extending is for "I am still working and
# about to be cut off", not for keeping a pod alive indefinitely, so it only
# opens in the last 20 minutes and never past the engine's 240-minute cap.
ATTACKBOX_EXTEND_WINDOW_MINUTES = 20
ATTACKBOX_MAX_LIFETIME_MINUTES = 240


def _parse_ts(value: Optional[str]) -> Optional[datetime]:
    """Parse the engine's RFC3339 timestamps, including nanosecond fractions."""
    if not value:
        return None
    v = value.replace("Z", "+00:00")
    # fromisoformat accepts at most 6 fractional digits. Count the fraction
    # only up to the first non-digit: the timezone offset also contains digits.
    if "." in v:
        head, rest = v.split(".", 1)
        i = 0
        while i < len(rest) and rest[i].isdigit():
            i += 1
        v = f"{head}.{rest[:i][:6]}{rest[i:]}"
    return datetime.fromisoformat(v)


@api_router.post("/attackbox/sessions/{session_id}/extend")
async def extend_attackbox(
    session_id: str,
    request: Optional[AttackboxExtendRequest] = None,
    current_user: dict = Depends(get_current_user),
):
    """Add time to the AttackBox TTL, owner-checked like stop.

    The engine owns the TTL; this only forwards the extension and returns the
    new expiry so the UI timer is accurate immediately. The window and the cap
    are enforced here because the UI alone is bypassable.
    """
    user_id = str(current_user["id"])
    requested = max(1, min((request.duration_minutes if request else 30), 60))

    try:
        async with _nexus_client() as client:
            res = await client.get(f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}", timeout=15.0)
            if res.status_code != 200:
                raise HTTPException(status_code=404, detail="attackbox not found")
            sess = res.json()
            if sess.get("user_id") != user_id:
                raise HTTPException(status_code=404, detail="attackbox not found")

            expires_at = _parse_ts(sess.get("expires_at"))
            created_at = _parse_ts(sess.get("created_at"))
            now = datetime.now(timezone.utc)
            if not expires_at or not created_at:
                raise HTTPException(status_code=502, detail="attackbox session has no timestamps")

            remaining = (expires_at - now).total_seconds() / 60
            if remaining > ATTACKBOX_EXTEND_WINDOW_MINUTES:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Extend opens in the last "
                        f"{ATTACKBOX_EXTEND_WINDOW_MINUTES} minutes of the session"
                    ),
                )

            hard_cap = created_at + timedelta(minutes=ATTACKBOX_MAX_LIFETIME_MINUTES)
            allowed = int((hard_cap - now).total_seconds() // 60)
            if allowed <= 0:
                raise HTTPException(
                    status_code=409,
                    detail=f"AttackBox reached its {ATTACKBOX_MAX_LIFETIME_MINUTES}-minute maximum lifetime",
                )
            minutes = min(requested, allowed)

            ext = await client.post(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}/extend",
                json={"duration_minutes": minutes},
                timeout=15.0,
            )
    except httpx.HTTPError as e:
        raise HTTPException(status_code=503, detail=f"Failed to extend the attackbox: {e}")

    if ext.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Nexus error: {ext.text}")

    data = ext.json()
    return {
        "success": True,
        "session_id": session_id,
        "extended_minutes": minutes,
        "expires_at": data.get("new_expires_at"),
    }


@api_router.get("/attackbox/sessions/current")
async def get_current_attackbox(current_user: dict = Depends(get_current_user)):
    """The current user's running AttackBox session, for the UI.

    The engine is the source of truth and the web app keeps no session state,
    so this is what makes the AttackBox survive a page reload, a tab close or
    a logout/login: the next page load asks again and reattaches.
    """
    user_id = str(current_user["id"])
    sess = await _active_attackbox_session(user_id)
    if not sess:
        return {"success": True, "session_id": None, "status": "none"}
    return {
        "success": True,
        "session_id": sess.get("session_id"),
        "status": sess.get("status", "running"),
        "expires_at": sess.get("expires_at"),
        "created_at": sess.get("created_at"),
        "pod_ip": sess.get("pod_ip"),
    }


async def _nexus_start_claim(conn, user_id: str, challenge_id: str) -> Optional[str]:
    """Claim the (user, challenge) start slot across worker processes.

    nexus_sessions and the start cooldown are in-memory and therefore
    per-process: with several uvicorn workers, two clicks landing on two
    workers both pass the "no running session" check and both spawn a pod.
    A row in nexus_usage with status 'starting' (unique per slot via a
    partial index) is the cross-process mutex. Returns the claim id, or
    None when another request already holds the slot.

    The claim self-heals: a request that dies mid-spawn leaves a
    'starting' row which the next start expires after the engine's
    180s spawn timeout.
    """
    await conn.execute(
        """
        CREATE TABLE IF NOT EXISTS nexus_usage (
            id UUID PRIMARY KEY,
            user_id TEXT NOT NULL,
            challenge_id TEXT NOT NULL,
            session_id TEXT NOT NULL,
            started_at TIMESTAMP DEFAULT NOW(),
            ended_at TIMESTAMP,
            status TEXT DEFAULT 'running',
            pod_seconds INTEGER,
            estimated_cost DECIMAL(10, 4)
        )
    """
    )
    await conn.execute(
        """
        UPDATE nexus_usage SET status = 'failed', ended_at = NOW()
        WHERE status = 'starting' AND started_at < NOW() - INTERVAL '4 minutes'
    """
    )
    # Older duplicate running rows (written before the index existed) would
    # make the unique index creation fail: keep the newest per slot.
    await conn.execute(
        """
        UPDATE nexus_usage n SET status = 'superseded', ended_at = NOW()
        WHERE status = 'running' AND EXISTS (
            SELECT 1 FROM nexus_usage newer
            WHERE newer.user_id = n.user_id
              AND newer.challenge_id = n.challenge_id
              AND newer.status = 'running'
              AND newer.started_at > n.started_at
        )
    """
    )
    await conn.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS nexus_usage_one_active
        ON nexus_usage (user_id, challenge_id)
        WHERE status IN ('running', 'starting')
    """
    )
    claim = await conn.fetchval(
        """
        INSERT INTO nexus_usage (id, user_id, challenge_id, session_id, started_at, status)
        VALUES ($1, $2, $3, '', NOW(), 'starting')
        ON CONFLICT (user_id, challenge_id) WHERE status IN ('running', 'starting')
        DO NOTHING
        RETURNING id
    """,
        generate_uuid(),
        user_id,
        challenge_id,
    )
    return str(claim) if claim else None


@api_router.post("/docker/start/{challenge_id}")
async def start_docker_instance(
    challenge_id: str, current_user: dict = Depends(get_current_user)
):
    """Start a K8s container for the challenge via Nexus Engine"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        challenge = await conn.fetchrow(
            """
            SELECT id, title, "dockerImage" as docker_image, ports, 
                   "hasDocker", "challengePackId", "isMultiContainer"
            FROM ctf_public_challenges 
            WHERE id::text = $1 OR slug = $1
        """,
            challenge_id,
        )

        if not challenge:
            raise HTTPException(status_code=404, detail="Challenge not found")

        # Use the actual UUID for all subsequent operations
        challenge_id = str(challenge["id"])

        # Check if it has any docker configuration (single or multi)
        if not challenge["docker_image"] and not challenge["challengePackId"]:
            raise HTTPException(
                status_code=400, detail="This challenge does not have a container"
            )

        # If multi-container, fetch the pack details
        challenge_pack = None
        if challenge["isMultiContainer"] and challenge["challengePackId"]:
            challenge_pack = await conn.fetchrow(
                """
                SELECT id, pack_name, display_name, images, combined_ports
                FROM challenge_packs WHERE id::text = $1
            """,
                challenge["challengePackId"],
            )

            if not challenge_pack:
                raise HTTPException(status_code=404, detail="Challenge pack not found")

        # Convert to strings for consistent storage/lookup
        user_id = str(current_user["id"])
        challenge_id = str(challenge_id)

        # Rate limiting: check cooldown
        last_start = nexus_start_cooldowns.get(user_id)
        if last_start:
            elapsed = (datetime.now(timezone.utc) - last_start).total_seconds()
            if elapsed < NEXUS_START_COOLDOWN_SECONDS:
                remaining = int(NEXUS_START_COOLDOWN_SECONDS - elapsed)
                raise HTTPException(
                    status_code=429,
                    detail=f"Please wait {remaining} seconds before starting another instance",
                )

        # Check for existing session
        if user_id in nexus_sessions and challenge_id in nexus_sessions[user_id]:
            existing_session_id = nexus_sessions[user_id][challenge_id]
            try:
                async with _nexus_client() as client:
                    resp = await client.get(
                        f"{NEXUS_ENGINE_URL}/api/v1/sessions/{existing_session_id}",
                        headers=_get_nexus_headers(),
                        timeout=10.0,
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        if data.get("status") == "running":
                            # Support both pod_ip (v3.0 VPN mode) and target_ip (legacy)
                            instance_ip = data.get("pod_ip") or data.get("target_ip")
                            return {
                                "session_id": data["session_id"],
                                "target_ip": instance_ip,
                                "pod_ip": instance_ip,
                                "expires_at": data["expires_at"],
                                "status": "running",
                                "message": "Existing instance found",
                            }
            except:
                pass

        # Cross-worker dedupe: claim the (user, challenge) slot before the
        # slow spawn so a double click cannot create two pods. See
        # _nexus_start_claim for why the in-memory checks are not enough.
        claim_id = await _nexus_start_claim(conn, user_id, challenge_id)
        if claim_id is None:
            row = await conn.fetchrow(
                """
                SELECT id, session_id, status FROM nexus_usage
                WHERE user_id = $1 AND challenge_id = $2
                  AND status IN ('running', 'starting')
                ORDER BY started_at DESC LIMIT 1
                """,
                user_id,
                challenge_id,
            )
            if row and row["status"] == "running" and row["session_id"]:
                session_id = row["session_id"]
                try:
                    async with _nexus_client() as client:
                        resp = await client.get(
                            f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}",
                            headers=_get_nexus_headers(),
                            timeout=5.0,
                        )
                        if resp.status_code == 200:
                            data = resp.json()
                            if data.get("status") == "running":
                                instance_ip = data.get("pod_ip") or data.get(
                                    "target_ip"
                                )
                                return {
                                    "session_id": session_id,
                                    "target_ip": instance_ip,
                                    "pod_ip": instance_ip,
                                    "expires_at": data.get("expires_at"),
                                    "status": "running",
                                    "message": "Existing instance found",
                                }
                        # The engine no longer knows this session: close the
                        # row so the next click can claim the slot.
                        await conn.execute(
                            """
                            UPDATE nexus_usage SET status = 'failed', ended_at = NOW()
                            WHERE id = $1 AND status = 'running'
                            """,
                            row["id"],
                        )
                except Exception:
                    pass
            raise HTTPException(
                status_code=409,
                detail="An instance for this challenge is already starting - retry in a moment",
            )

        # Get challenge-specific ports or use defaults
        challenge_ports = []
        if challenge.get("ports"):
            port_data = challenge["ports"]
            if isinstance(port_data, str):
                challenge_ports = json.loads(port_data)
            elif isinstance(port_data, list):
                challenge_ports = port_data

        # Fallback to default ports if none configured
        if not challenge_ports:
            challenge_ports = [22, 80, 443, 3000, 8000, 8080]

        # Spawn new session via Nexus
        try:
            async with _nexus_client() as client:
                # Prepare nexus challenge config
                nexus_challenge = {
                    "name": challenge["title"],
                    "category": "CTF",
                    "difficulty": "Medium",
                    "description": f"Challenge: {challenge['title']}",
                    "max_score": 100,
                    "flag": "PLACEHOLDER",
                    "ports": challenge_ports,
                }

                if challenge_pack:
                    nexus_challenge["is_multi_container"] = True
                    # Images in challenge_pack is a JSON list of objects with {name, image, ports}
                    pack_images = challenge_pack["images"]
                    if isinstance(pack_images, str):
                        pack_images = json.loads(pack_images)

                    nexus_challenge["containers"] = [
                        {
                            "name": img.get("name", f"container-{i}"),
                            "image": img.get("image"),
                            "ports": img.get("ports", []),
                        }
                        for i, img in enumerate(pack_images)
                    ]

                    # Ensure we use combined ports from the pack for service reachability
                    if challenge_pack.get("combined_ports"):
                        pack_ports = challenge_pack["combined_ports"]
                        if isinstance(pack_ports, str):
                            pack_ports = json.loads(pack_ports)
                        nexus_challenge["ports"] = pack_ports
                else:
                    nexus_challenge["containers"] = [
                        {
                            "name": "main",
                            "image": challenge["docker_image"],
                            "ports": challenge_ports,
                        }
                    ]

                # Try to delete existing challenge to force fresh config
                try:
                    await client.delete(
                        f"{NEXUS_ENGINE_URL}/api/v1/challenges/{challenge_id}",
                        headers=_get_nexus_headers(),
                        timeout=5.0,
                    )
                except:
                    pass  # Ignore if doesn't exist

                # Create challenge with current config
                create_resp = await client.post(
                    f"{NEXUS_ENGINE_URL}/api/v1/challenges",
                    json=nexus_challenge,
                    headers=_get_nexus_headers(),
                    timeout=10.0,
                )

                if create_resp.status_code == 201:
                    create_data = create_resp.json()
                    # Nexus returns {"challenge": {"id": "..."}, ...}
                    nexus_chal_id = (
                        create_data.get("challenge", {}).get("id")
                        or create_data.get("id")
                        or challenge_id
                    )
                    logger.info(
                        f"Created/updated Nexus challenge {nexus_chal_id} with ports: {challenge_ports}"
                    )
                else:
                    logger.warning(
                        f"Could not create Nexus challenge: {create_resp.status_code} - {create_resp.text}"
                    )
                    raise HTTPException(
                        status_code=503,
                        detail=f"Failed to register challenge with Nexus: {create_resp.text}"
                    )

                # Fetch the real VPN IP from Nexus Engine. /vpn/status only
                # reports an existing peer, so a user who has never fetched
                # their config has no VPN yet; /vpn/config provisions the
                # WireGuard peer as a side effect (it returns a .conf file).
                # Without this, the engine rejects the spawn in prod mode
                # (400 VPN_IP_REQUIRED) and the challenge never starts.
                vpn_ip = ""
                try:
                    for attempt in range(2):
                        vpn_status_resp = await client.get(
                            f"{NEXUS_ENGINE_URL}/api/v1/vpn/status",
                            headers=_get_nexus_headers(user_id),
                            timeout=10.0,
                        )
                        if vpn_status_resp.status_code == 200:
                            vpn_data = vpn_status_resp.json()
                            if vpn_data.get("has_vpn"):
                                vpn_ip = vpn_data.get("vpn_ip", "")
                                break
                        if attempt == 0:
                            await client.get(
                                f"{NEXUS_ENGINE_URL}/api/v1/vpn/config",
                                headers=_get_nexus_headers(user_id),
                                timeout=30.0,
                            )
                    if not vpn_ip:
                        logger.warning(f"[VPN] user {user_id} has no VPN IP after provisioning")
                except Exception as e:
                    logger.warning(f"[VPN] Could not ensure VPN for user {user_id}: {e}")

                spawn_resp = await client.post(
                    f"{NEXUS_ENGINE_URL}/api/v1/sessions",
                    json={
                        "challenge_id": nexus_chal_id,
                        "user_id": user_id,
                        "vpn_ip": vpn_ip,
                    },
                    headers=_get_nexus_headers(),
                    timeout=180.0,
                )

                if spawn_resp.status_code != 201:
                    error_detail = spawn_resp.json().get("error", "Unknown error")
                    raise HTTPException(
                        status_code=503, detail=f"Nexus error: {error_detail}"
                    )

                session_data = spawn_resp.json()

                # Record the cooldown timestamp
                nexus_start_cooldowns[user_id] = datetime.now(timezone.utc)

                # Cache session for fast lookup
                if user_id not in nexus_sessions:
                    nexus_sessions[user_id] = {}
                nexus_sessions[user_id][challenge_id] = session_data["session_id"]

                # The claim row becomes the running session record.
                try:
                    pool2 = await Database.get_pool()
                    async with pool2.acquire() as conn2:
                        logger.info(
                            f"[NEXUS-INSERT] Saving session: user_id='{user_id}', challenge_id='{challenge_id}', session_id='{session_data['session_id']}'"
                        )
                        await conn2.execute(
                            """
                            UPDATE nexus_usage
                            SET session_id = $2, status = 'running'
                            WHERE id = $1
                        """,
                            claim_id,
                            session_data["session_id"],
                        )
                        logger.info(f"[NEXUS-INSERT] Session saved successfully")
                except Exception as e:
                    logger.error(
                        f"[NEXUS-INSERT] Failed to record usage: {e}"
                    )  # Don't fail the request

                # Support both pod_ip (v3.0 VPN mode) and target_ip (legacy)
                instance_ip = session_data.get("pod_ip") or session_data.get(
                    "target_ip"
                )
                return {
                    "session_id": session_data["session_id"],
                    "target_ip": instance_ip,
                    "pod_ip": instance_ip,
                    "expires_at": session_data["expires_at"],
                    "status": "running",
                    "message": "Container started successfully",
                }

        except httpx.TimeoutException:
            raise HTTPException(
                status_code=504,
                detail="Nexus timeout - container may still be starting",
            )
        except httpx.RequestError as e:
            logger.error(f"Nexus connection error: {e}")
            raise HTTPException(status_code=503, detail="Nexus Engine unavailable")


@api_router.delete("/docker/stop/{session_id}")
async def stop_docker_instance(
    session_id: str, current_user: dict = Depends(get_current_user)
):
    """Stop a running container via Nexus Engine"""
    try:
        async with _nexus_client() as client:
            resp = await client.delete(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}",
                headers=_get_nexus_headers(),
                timeout=30.0,
            )
            if resp.status_code in [200, 404]:  # Treat 404 as already stopped
                uid = str(current_user["id"])
                if uid in nexus_sessions:
                    for cid, sess_id in list(nexus_sessions[uid].items()):
                        if sess_id == session_id:
                            del nexus_sessions[uid][cid]
                            break

                # Update usage record with end time and calculate cost
                try:
                    pool = await Database.get_pool()
                    async with pool.acquire() as conn:
                        # Calculate cost: ~$0.045/hour per instance (GKE Autopilot asia-south1)
                        # Pod (~$0.02/hr) + LoadBalancer (~$0.025/hr) = ~$0.045/hr
                        # Status 'stopped' = user manually stopped
                        await conn.execute(
                            """
                            UPDATE nexus_usage SET 
                                ended_at = NOW(),
                                status = 'stopped',
                                pod_seconds = GREATEST(60, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER),
                                estimated_cost = GREATEST(0.0001, (EXTRACT(EPOCH FROM (NOW() - started_at)) / 3600.0) * 0.045)
                            WHERE session_id = $1 AND status = 'running'
                        """,
                            session_id,
                        )
                except Exception as e:
                    logger.warning(f"Failed to update usage: {e}")

                return {"message": "Container stopped", "session_id": session_id}
            else:
                raise HTTPException(
                    status_code=resp.status_code, detail="Failed to stop container"
                )
    except httpx.RequestError as e:
        logger.error(f"Nexus connection error: {e}")
        raise HTTPException(status_code=503, detail="Nexus Engine unavailable")


@api_router.post("/docker/extend/{session_id}")
async def extend_docker_instance(
    session_id: str, current_user: dict = Depends(get_current_user)
):
    """Extend container TTL by 30 minutes"""
    try:
        # First, check remaining time from Nexus to enforce 30-minute rule
        async with _nexus_client() as client:
            # Get current session status first
            status_resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}",
                headers=_get_nexus_headers(),
                timeout=10.0,
            )

            if status_resp.status_code == 404:
                raise HTTPException(status_code=404, detail="Session not found")

            if status_resp.status_code == 200:
                session_data = status_resp.json()
                expires_at_str = session_data.get("expires_at")

                if expires_at_str:
                    # Parse expires_at and check remaining time
                    try:
                        # Handle ISO format with or without Z
                        if expires_at_str.endswith("Z"):
                            expires_at = datetime.fromisoformat(
                                expires_at_str.replace("Z", "+00:00")
                            )
                        else:
                            expires_at = datetime.fromisoformat(expires_at_str)

                        # Ensure timezone aware
                        if expires_at.tzinfo is None:
                            expires_at = expires_at.replace(tzinfo=timezone.utc)

                        remaining_seconds = (
                            expires_at - datetime.now(timezone.utc)
                        ).total_seconds()
                        remaining_minutes = remaining_seconds / 60

                        logger.info(
                            f"Extension check for {session_id}: {remaining_minutes:.1f} minutes remaining"
                        )

                        # Only allow extension if less than 30 minutes remaining
                        if remaining_minutes > 30:
                            raise HTTPException(
                                status_code=403,
                                detail=f"Extension available when less than 30 minutes remain. Currently {int(remaining_minutes)} minutes left.",
                            )
                    except HTTPException:
                        raise
                    except Exception as e:
                        logger.warning(
                            f"Could not parse expires_at '{expires_at_str}': {e}"
                        )
                        # Continue anyway if parsing fails

            # Now request extension from Nexus
            resp = await client.post(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}/extend",
                json={"extra_minutes": 30},
                headers=_get_nexus_headers(),
                timeout=10.0,
            )
            logger.info(f"Extend response for {session_id}: status={resp.status_code}")

            if resp.status_code == 200:
                result = resp.json()

                # Track extension in database for billing
                try:
                    pool = await Database.get_pool()
                    async with pool.acquire() as conn:
                        # Record extension event and add estimated cost for 30 min
                        # Cost: $0.045/hour = $0.0225 for 30 min
                        await conn.execute(
                            """
                            UPDATE nexus_usage SET 
                                estimated_cost = COALESCE(estimated_cost, 0) + 0.0225,
                                pod_seconds = COALESCE(pod_seconds, 0) + 1800
                            WHERE session_id = $1
                        """,
                            session_id,
                        )
                except Exception as e:
                    logger.warning(f"Failed to record extension: {e}")

                return {
                    "session_id": session_id,
                    "expires_at": result.get("new_expires_at")
                    or result.get("expires_at"),
                    "status": "running",
                    "extended_by": 30,
                }
            elif resp.status_code == 403:
                raise HTTPException(
                    status_code=403, detail="Extension not available yet"
                )
            elif resp.status_code == 404:
                raise HTTPException(status_code=404, detail="Session not found")
            else:
                logger.warning(f"Extend failed: {resp.status_code} - {resp.text}")
                raise HTTPException(
                    status_code=resp.status_code,
                    detail=f"Nexus error: {resp.status_code}",
                )
    except HTTPException:
        raise
    except httpx.RequestError as e:
        logger.error(f"Nexus connection error on extend: {e}")
        raise HTTPException(status_code=503, detail="Nexus Engine unavailable")


@api_router.get("/docker/status/{session_id}")
async def get_docker_status(
    session_id: str, current_user: dict = Depends(get_current_user)
):
    """Get container status and connection info"""
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            elif resp.status_code == 404:
                raise HTTPException(
                    status_code=404, detail="Session not found or expired"
                )
            else:
                raise HTTPException(
                    status_code=resp.status_code, detail="Failed to get status"
                )
    except httpx.RequestError as e:
        raise HTTPException(status_code=503, detail="Nexus Engine unavailable")


@api_router.get("/docker/challenge-session/{challenge_id}")
async def get_challenge_session(
    challenge_id: str, current_user: dict = Depends(get_current_user)
):
    """Get user's existing session for a challenge (if any)"""
    user_id = str(current_user["id"])

    # Resolve challenge_id (slug support)
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            chal_row = await conn.fetchrow(
                """
                SELECT id FROM ctf_public_challenges 
                WHERE id::text = $1 OR slug = $1
            """,
                challenge_id,
            )
            if chal_row:
                challenge_id = str(chal_row["id"])
    except Exception as e:
        logger.error(f"Error resolving challenge ID: {e}")

    logger.info(f"Checking session for user {user_id}, challenge {challenge_id}")

    async def _latest_non_running_status(conn, uid: str, cid: str) -> Optional[str]:
        row = await conn.fetchrow(
            """
            SELECT status
            FROM nexus_usage
            WHERE user_id = $1 AND challenge_id = $2
            ORDER BY started_at DESC
            LIMIT 1
        """,
            uid,
            cid,
        )
        if not row:
            return None
        db_status = (row["status"] or "").lower()
        if db_status in ("stopped", "expired", "terminated"):
            return db_status
        if db_status in ("running", "active"):
            return "running"
        if db_status in ("starting", "provisioning", "pending"):
            return "pending"
        return None

    # Check in-memory cache first
    if user_id in nexus_sessions and challenge_id in nexus_sessions[user_id]:
        session_id = nexus_sessions[user_id][challenge_id]
        logger.info(f"Found session {session_id} in cache for user {user_id}")
        try:
            async with _nexus_client() as client:
                resp = await client.get(
                    f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}", timeout=10.0
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if data.get("status") == "running":
                        # Support both pod_ip (v3.0 VPN mode) and target_ip (legacy)
                        instance_ip = data.get("pod_ip") or data.get("target_ip")
                        return {
                            "session_id": session_id,
                            "target_ip": instance_ip,
                            "pod_ip": instance_ip,
                            "expires_at": data.get("expires_at"),
                            "status": "running",
                        }
        except Exception as e:
            logger.warning(f"Error checking cache session {session_id}: {e}")

        # Session no longer valid, remove from cache
        del nexus_sessions[user_id][challenge_id]

    # Check database for running session - DATABASE IS SOURCE OF TRUTH
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            logger.info(
                f"[NEXUS-SELECT] Looking for session: user_id='{user_id}', challenge_id='{challenge_id}'"
            )
            row = await conn.fetchrow(
                """
                SELECT session_id, started_at FROM nexus_usage
                WHERE user_id = $1 AND challenge_id = $2 AND status = 'running'
                AND started_at > NOW() - INTERVAL '4 hours'
                ORDER BY started_at DESC LIMIT 1
            """,
                user_id,
                challenge_id,
            )

            if row:
                session_id = row["session_id"]
                logger.info(
                    f"[NEXUS-SELECT] Found running session {session_id} in DB for user {user_id}"
                )

                # Try to get details from Nexus, but trust DB if Nexus fails
                target_ip = None
                expires_at = None
                session_valid = True  # Assume valid unless Nexus explicitly says the session is gone
                terminal_status = None

                try:
                    async with _nexus_client() as client:
                        resp = await client.get(
                            f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}",
                            timeout=5.0,  # Shorter timeout
                        )
                        if resp.status_code == 200:
                            data = resp.json()
                            # Support both pod_ip (v3.0 VPN mode) and target_ip (legacy)
                            target_ip = data.get("pod_ip") or data.get("target_ip")
                            expires_at = data.get("expires_at")
                            engine_status = (data.get("status") or "").lower()
                            if engine_status in ("failed", "terminated", "expired", "stopped"):
                                # The engine still knows the session but its pod is
                                # gone: never report a running lab from a stale
                                # nexus_usage row (the UI would show a countdown
                                # and Stop/Extend for a pod that no longer exists).
                                logger.info(
                                    f"Session {session_id} is {engine_status} in Nexus - closing DB row"
                                )
                                await conn.execute(
                                    """
                                    UPDATE nexus_usage SET
                                        status = $2,
                                        ended_at = NOW(),
                                        pod_seconds = GREATEST(60, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER),
                                        estimated_cost = GREATEST(0.0001, (EXTRACT(EPOCH FROM (NOW() - started_at)) / 3600.0) * 0.045)
                                    WHERE session_id = $1 AND status = 'running'
                                """,
                                    session_id,
                                    engine_status,
                                )
                                nexus_sessions.get(user_id, {}).pop(challenge_id, None)
                                session_valid = False
                                terminal_status = engine_status
                            else:
                                # Cache it
                                if user_id not in nexus_sessions:
                                    nexus_sessions[user_id] = {}
                                nexus_sessions[user_id][challenge_id] = session_id
                        elif resp.status_code == 404:
                            # Nexus explicitly says session doesn't exist
                            logger.info(
                                f"Session {session_id} not in Nexus (404) - marking expired"
                            )
                            # Calculate cost when marking as expired
                            await conn.execute(
                                """
                                UPDATE nexus_usage SET 
                                    status = 'expired', 
                                    ended_at = NOW(),
                                    pod_seconds = GREATEST(60, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER),
                                    estimated_cost = GREATEST(0.0001, (EXTRACT(EPOCH FROM (NOW() - started_at)) / 3600.0) * 0.045)
                                WHERE session_id = $1 AND status = 'running'
                            """,
                                session_id,
                            )
                            session_valid = False
                        else:
                            # Other error - trust DB, session might still be running
                            logger.warning(
                                f"Nexus returned {resp.status_code} for {session_id} - trusting DB"
                            )
                except Exception as e:
                    # Any error (timeout, connection, etc) - trust database
                    logger.warning(
                        f"Nexus check failed for {session_id}: {e} - trusting DB"
                    )

                if session_valid:
                    return {
                        "session_id": session_id,
                        "target_ip": target_ip,
                        "pod_ip": target_ip,
                        "expires_at": expires_at,
                        "status": "running",
                    }
                if terminal_status:
                    return {"status": terminal_status}
            else:
                logger.info(
                    f"[NEXUS-SELECT] No running session found in DB for user {user_id}, challenge {challenge_id}"
                )

            # No active running session: return latest known terminal status for better UX
            last_status = await _latest_non_running_status(conn, user_id, challenge_id)
            if last_status and last_status != "running":
                return {"status": last_status}
    except Exception as e:
        logger.error(f"[NEXUS-SELECT] Database error: {e}")

    # No active session found
    logger.info(
        f"[NEXUS-SELECT] Returning status=none for user {user_id}, challenge {challenge_id}"
    )
    return {"status": "none"}


# Nexus Admin Endpoints


@api_router.get("/admin/nexus/stats")
async def admin_nexus_stats(current_user: dict = Depends(require_admin)):
    """Get Nexus Engine stats (admin only) - combines Nexus Engine + database"""
    stats = {
        "active_sessions": 0,
        "total_pods": 0,
        "total_sessions_today": 0,
        "estimated_cost_today": 0.0,
        "nexus_engine_healthy": False,
    }

    # 1. Check Nexus Engine health
    try:
        async with _nexus_client() as client:
            resp = await client.get(f"{NEXUS_ENGINE_URL}/health", timeout=5.0)
            if resp.status_code == 200:
                stats["nexus_engine_healthy"] = True

            # Get sessions count
            sess_resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions", timeout=10.0
            )
            if sess_resp.status_code == 200:
                data = sess_resp.json()
                stats["active_sessions"] = len(data.get("sessions", []))
    except Exception as e:
        logger.warning(f"Failed to check Nexus health: {e}")

    # 2. Get stats from database
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Count running sessions
            running = await conn.fetchval("""
                SELECT COUNT(*) FROM nexus_usage WHERE status = 'running'
            """)
            if running:
                stats["active_sessions"] = max(stats["active_sessions"], running)

            # Today's stats
            today_stats = await conn.fetchrow("""
                SELECT 
                    COUNT(*) as sessions,
                    COALESCE(SUM(estimated_cost), 0) as cost
                FROM nexus_usage
                WHERE DATE(started_at) = CURRENT_DATE
            """)
            if today_stats:
                stats["total_sessions_today"] = int(today_stats["sessions"] or 0)
                stats["estimated_cost_today"] = float(today_stats["cost"] or 0)
    except Exception as e:
        logger.warning(f"Failed to get DB stats: {e}")

    return stats


@api_router.get("/admin/nexus/sessions")
async def admin_list_sessions(current_user: dict = Depends(require_admin)):
    """Admin-only: List all active sessions/pods with details"""
    sessions = []

    # 1. Get sessions from Nexus Engine (admin endpoint)
    nexus_sessions = {}
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/sessions", timeout=10.0
            )
            if resp.status_code == 200:
                data = resp.json()
                for sess in data.get("sessions", []):
                    nexus_sessions[sess.get("id") or sess.get("session_id")] = sess
    except Exception as e:
        logger.warning(f"Failed to fetch Nexus sessions: {e}")

    # 2. Get sessions from database (source of truth)
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("""
                SELECT 
                    nu.session_id, nu.challenge_id, nu.user_id, nu.status, 
                    nu.started_at, nu.ended_at,
                    COALESCE(nu.pod_seconds, 0) as pod_seconds,
                    COALESCE(nu.estimated_cost, 0) as estimated_cost,
                    c.title as challenge_title,
                    u.name as username
                FROM nexus_usage nu
                LEFT JOIN ctf_public_challenges c ON nu.challenge_id::text = c.id::text
                LEFT JOIN users u ON nu.user_id::text = u.id::text
                WHERE nu.status = 'running'
                ORDER BY nu.started_at DESC
                LIMIT 100
            """)

            for row in rows:
                session_id = row["session_id"]
                nexus_data = nexus_sessions.get(session_id, {})

                # Check if session is orphaned (in DB as running but not in Nexus)
                is_orphaned = (
                    row["status"] == "running"
                    and session_id not in nexus_sessions
                    and len(nexus_sessions) > 0
                )

                sessions.append(
                    {
                        "session_id": session_id,
                        "challenge_id": str(row["challenge_id"]),
                        "challenge_title": row["challenge_title"] or "Unknown",
                        "user_id": str(row["user_id"]),
                        "username": row["username"] or "Unknown",
                        "status": row["status"],
                        "target_ip": nexus_data.get("pod_ip")
                        or nexus_data.get("target_ip"),  # Support v3.0 VPN mode
                        "spawn_mode": nexus_data.get("spawn_mode"),  # From Nexus
                        "ports": nexus_data.get("ports"),  # From Nexus
                        "started_at": row["started_at"].isoformat()
                        if row["started_at"]
                        else None,
                        "ended_at": row["ended_at"].isoformat()
                        if row["ended_at"]
                        else None,
                        "pod_seconds": int(row["pod_seconds"]),
                        "estimated_cost": float(row["estimated_cost"]),
                        "is_orphaned": is_orphaned,
                        "in_nexus": session_id in nexus_sessions,
                    }
                )
    except Exception as e:
        logger.error(f"Failed to fetch sessions from DB: {e}")

    return {
        "sessions": sessions,
        "nexus_connected": len(nexus_sessions) > 0 or len(sessions) == 0,
        "total_active": sum(1 for s in sessions if s["status"] == "running"),
        "total_orphaned": sum(1 for s in sessions if s.get("is_orphaned")),
    }


@api_router.delete("/admin/nexus/sessions/{session_id}")
async def admin_terminate_session(
    session_id: str, current_user: dict = Depends(require_admin)
):
    """Admin-only: Terminate any session by ID"""
    try:
        async with _nexus_client() as client:
            resp = await client.delete(
                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}", timeout=30.0
            )

            # Update database status
            try:
                pool = await Database.get_pool()
                async with pool.acquire() as conn:
                    await conn.execute(
                        """
                        UPDATE nexus_usage SET 
                            ended_at = NOW(),
                            status = 'terminated',
                            pod_seconds = EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER,
                            estimated_cost = (EXTRACT(EPOCH FROM (NOW() - started_at)) / 3600.0) * 0.045
                        WHERE session_id = $1 AND status = 'running'
                    """,
                        session_id,
                    )
            except Exception as e:
                logger.warning(f"Failed to update usage: {e}")

            if resp.status_code == 200:
                return {"success": True, "message": f"Session {session_id} terminated"}
            else:
                # Still mark as terminated in DB even if Nexus returns error
                return {
                    "success": True,
                    "message": f"Session marked as terminated (Nexus status: {resp.status_code})",
                }

    except httpx.RequestError as e:
        logger.error(f"Nexus connection error: {e}")
        # Mark as terminated in DB anyway
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE nexus_usage SET status = 'terminated', ended_at = NOW()
                    WHERE session_id = $1
                """,
                    session_id,
                )
        except:
            pass
        return {
            "success": True,
            "message": "Session marked as terminated (Nexus unavailable)",
        }


@api_router.post("/admin/nexus/cleanup")
async def admin_cleanup_orphans(current_user: dict = Depends(require_admin)):
    """Admin-only: Manually trigger the Janitor cleanup cycle"""
    try:
        # We run the cleanup logic once immediately
        cleaned_count = 0

        # 1. Get K8s state
        cmd = "kubectl get svc -n nexus-challenges -o jsonpath='{.items[*].metadata.name}'"
        process = await asyncio.create_subprocess_shell(
            cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
        )
        stdout, _ = await process.communicate()
        active_services = stdout.decode().split()
        k8s_session_ids = [
            s.replace("svc-", "") for s in active_services if s.startswith("svc-sess-")
        ]

        # 2. Get DB state
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT session_id FROM nexus_usage WHERE status = 'running'"
            )
            db_session_ids = [r["session_id"] for r in rows]

            # Identify and Kill orphans
            orphans = [sid for sid in k8s_session_ids if sid not in db_session_ids]
            async with _nexus_client() as client:
                for sid in orphans:
                    await client.delete(
                        f"{NEXUS_ENGINE_URL}/api/v1/sessions/{sid}", timeout=5.0
                    )
                    cleaned_count += 1

            # also clean pods
            await asyncio.create_subprocess_shell(
                "kubectl delete pods -n nexus-challenges --field-selector=status.phase!=Running"
            )

            return {
                "success": True,
                "orphans_cleaned": cleaned_count,
                "message": "Cleanup cycle completed",
            }
    except Exception as e:
        logger.error(f"Manual cleanup failed: {e}")
        return {"success": False, "error": str(e)}


async def nexus_cleanup_janitor_task():
    """
    Background loop to sync database records with actual K8s state.

    Philosophy: Nexus Engine handles TTL-based termination and resource management.
    This janitor only:
    1. Updates DB records when sessions are found terminated
    2. Identifies truly orphaned resources (in K8s but not in any system)
    3. Cleans up failed/completed pods
    """
    logger.info("🛡️ Nexus Janitor: Database sync loop initialized.")
    await asyncio.sleep(60)  # Wait 1 minute before first run to let system stabilize

    while True:
        try:
            pool = await Database.get_pool()
            async with pool.acquire() as conn:
                # 1. Check running DB records against Nexus/K8s
                running_sessions = await conn.fetch(
                    "SELECT session_id, user_id, challenge_id FROM nexus_usage WHERE status = 'running'"
                )

                for session in running_sessions:
                    session_id = session["session_id"]
                    try:
                        async with _nexus_client() as client:
                            resp = await client.get(
                                f"{NEXUS_ENGINE_URL}/api/v1/sessions/{session_id}",
                                timeout=5.0,
                            )
                            if resp.status_code == 404:
                                # Session no longer exists in Nexus - TTL expired
                                logger.info(
                                    f"🛡️ Janitor: Session {session_id} not found in Nexus, marking as expired"
                                )
                                # Calculate cost when marking as expired
                                await conn.execute(
                                    """
                                    UPDATE nexus_usage SET 
                                        status = 'expired', 
                                        ended_at = COALESCE(ended_at, NOW()),
                                        pod_seconds = GREATEST(60, EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at))::INTEGER),
                                        estimated_cost = GREATEST(0.0001, (EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at)) / 3600.0) * 0.045)
                                    WHERE session_id = $1 AND status = 'running'
                                """,
                                    session_id,
                                )

                                # Also remove from in-memory cache
                                uid = session["user_id"]
                                cid = session["challenge_id"]
                                if uid in nexus_sessions and cid in nexus_sessions[uid]:
                                    del nexus_sessions[uid][cid]

                    except Exception as e:
                        # Nexus may be temporarily unavailable - don't mark as terminated
                        logger.debug(
                            f"🛡️ Janitor: Could not verify session {session_id}: {e}"
                        )

                # 2. Cleanup non-running pods (failed/completed) - safe maintenance
                try:
                    await asyncio.create_subprocess_shell(
                        "kubectl delete pods -n nexus-challenges --field-selector=status.phase!=Running --ignore-not-found 2>/dev/null || true"
                    )
                except Exception:
                    pass  # kubectl might not be available

        except Exception as e:
            logger.error(f"🛡️ Janitor Cycle Error: {e}")

        await asyncio.sleep(300)  # Check every 5 minutes


@api_router.get("/admin/nexus/history")
async def admin_nexus_history(
    page: int = 1, limit: int = 50, current_user: dict = Depends(require_admin)
):
    """Get complete session history with user info and billing details"""
    offset = (page - 1) * limit

    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            # Get total count
            total = await conn.fetchval("SELECT COUNT(*) FROM nexus_usage")

            # Get sessions with user details
            rows = await conn.fetch(
                """
                SELECT 
                    nu.session_id,
                    nu.user_id,
                    nu.challenge_id,
                    nu.started_at,
                    nu.ended_at,
                    nu.status,
                    nu.pod_seconds,
                    nu.estimated_cost,
                    u.name,
                    u.email
                FROM nexus_usage nu
                LEFT JOIN users u ON nu.user_id = u.id
                ORDER BY nu.started_at DESC
                LIMIT $1 OFFSET $2
            """,
                limit,
                offset,
            )

            sessions = []
            for row in rows:
                # Calculate duration from actual timestamps, not pod_seconds (which includes extensions)
                duration_mins = None
                if row["started_at"]:
                    from datetime import datetime, timezone

                    started = row["started_at"]
                    if started.tzinfo is None:
                        started = started.replace(tzinfo=timezone.utc)

                    if row["status"] == "running":
                        # Currently running - calculate from now
                        now = datetime.utcnow()
                        duration_mins = int((now - started).total_seconds() / 60)
                    else:
                        # Session ended - use ended_at if available, otherwise use NOW() as fallback
                        if row["ended_at"]:
                            ended = row["ended_at"]
                            if ended.tzinfo is None:
                                ended = ended.replace(tzinfo=timezone.utc)
                            duration_mins = int((ended - started).total_seconds() / 60)
                        else:
                            # Fallback: ended_at was not set, calculate from now
                            now = datetime.utcnow()
                            duration_mins = int((now - started).total_seconds() / 60)

                sessions.append(
                    {
                        "session_id": row["session_id"],
                        "user_id": row["user_id"],
                        "username": row["name"] or "Unknown",
                        "email": row["email"],
                        "challenge_id": row["challenge_id"],
                        "started_at": row["started_at"].isoformat()
                        if row["started_at"]
                        else None,
                        "ended_at": row["ended_at"].isoformat()
                        if row["ended_at"]
                        else None,
                        "status": row["status"],
                        "duration_mins": duration_mins,
                        "cost": round(float(row["estimated_cost"] or 0), 4),
                    }
                )

            # Get summary stats
            stats = await conn.fetchrow("""
                SELECT 
                    COUNT(*) as total_sessions,
                    COALESCE(SUM(estimated_cost), 0) as total_cost,
                    COALESCE(SUM(pod_seconds), 0) as total_seconds,
                    COUNT(DISTINCT user_id) as unique_users
                FROM nexus_usage
            """)

            # Get daily breakdown for last 7 days
            daily = await conn.fetch("""
                SELECT 
                    DATE(started_at) as date,
                    COUNT(*) as sessions,
                    COALESCE(SUM(estimated_cost), 0) as cost,
                    COALESCE(SUM(pod_seconds), 0) as seconds
                FROM nexus_usage
                WHERE started_at >= CURRENT_DATE - INTERVAL '7 days'
                GROUP BY DATE(started_at)
                ORDER BY date DESC
            """)

            return {
                "sessions": sessions,
                "pagination": {
                    "page": page,
                    "limit": limit,
                    "total": total,
                    "pages": (total + limit - 1) // limit if total else 0,
                },
                "summary": {
                    "total_sessions": int(stats["total_sessions"] or 0),
                    "total_cost": round(float(stats["total_cost"] or 0), 4),
                    "total_hours": round((stats["total_seconds"] or 0) / 3600, 2),
                    "unique_users": int(stats["unique_users"] or 0),
                },
                "daily_breakdown": [
                    {
                        "date": row["date"].isoformat(),
                        "sessions": int(row["sessions"]),
                        "cost": round(float(row["cost"] or 0), 4),
                        "hours": round((row["seconds"] or 0) / 3600, 2),
                    }
                    for row in daily
                ],
            }
    except Exception as e:
        logger.error(f"Failed to get history: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch history")


@api_router.get("/admin/nexus/telemetry")
async def admin_nexus_telemetry(
    format: str = "json",
    type: Optional[str] = None,
    from_ts: Optional[str] = None,
    to_ts: Optional[str] = None,
    admin: dict = Depends(require_admin),
):
    """Raw engine telemetry (events.jsonl) as JSON or CSV.

    This is the accurate record: the engine writes it, the web app only reads
    it. `nexus_usage` is legacy and misses sessions the web app did not start.
    """
    params = {"format": format if format in ("json", "csv") else "json"}
    if type:
        params["type"] = type
    if from_ts:
        params["from"] = from_ts
    if to_ts:
        params["to"] = to_ts
    return await _proxy_nexus_admin("GET", "/api/v1/admin/telemetry/export", params=params)


def _aggregate_session_events(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Fold telemetry events into one accurate row per session.

    Pure, so it is testable without an engine. Durations come from event
    timestamps, never from "now minus start": a session that expired while
    nobody was watching must not grow every time the report is opened.
    """
    sessions: Dict[str, Dict[str, Any]] = {}

    def row(sid: str) -> Dict[str, Any]:
        if sid not in sessions:
            sessions[sid] = {
                "session_id": sid,
                "user_id": None,
                "session_type": None,
                "started_at": None,
                "last_event_at": None,
                "status": "unknown",
                "duration_mins": None,
                "terminal_seconds": 0,
                "rx_bytes": 0,
                "tx_bytes": 0,
                "events": 0,
            }
        return sessions[sid]

    for ev in events:
        sid = ev.get("session_id")
        if not sid:
            continue
        r = row(sid)
        ts = ev.get("ts")
        r["events"] += 1
        # First non-empty wins: later events may omit the field, and a
        # default must never overwrite what the session actually is.
        if ev.get("user_id") and not r["user_id"]:
            r["user_id"] = ev["user_id"]
        if ev.get("session_type") and not r["session_type"]:
            r["session_type"] = ev["session_type"]
        if ts:
            if r["started_at"] is None or ts < r["started_at"]:
                r["started_at"] = ts
            if r["last_event_at"] is None or ts > r["last_event_at"]:
                r["last_event_at"] = ts
        etype = ev.get("type")
        if etype == "session_failed":
            r["status"] = "failed"
        elif etype == "session_expired":
            r["status"] = "ended"
        elif etype in ("session_created", "session_ready") and r["status"] == "unknown":
            r["status"] = "running"
        elif etype == "terminal_disconnected":
            r["terminal_seconds"] += int(ev.get("duration_ms") or 0) // 1000
            r["rx_bytes"] += int(ev.get("rx_bytes") or 0)
            r["tx_bytes"] += int(ev.get("tx_bytes") or 0)

    out = list(sessions.values())
    for r in out:
        if r["started_at"] and r["last_event_at"]:
            try:
                start = _parse_ts(r["started_at"])
                end = _parse_ts(r["last_event_at"])
                r["duration_mins"] = int((end - start).total_seconds() // 60)
            except Exception:
                r["duration_mins"] = None
    out.sort(key=lambda r: r["started_at"] or "", reverse=True)
    return out


def _attach_users(rows: List[Dict[str, Any]], users: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Resolve the telemetry user_id UUIDs to names from the users table."""
    by_id = {str(u["id"]): u for u in users}
    for r in rows:
        u = by_id.get(str(r.get("user_id") or ""))
        r["username"] = u["name"] if u else None
        r["email"] = u["email"] if u else None
    return rows


@api_router.get("/admin/nexus/session-report")
async def admin_nexus_session_report(admin: dict = Depends(require_admin)):
    """Per-session report derived from the engine's telemetry."""
    data = await _proxy_nexus_admin("GET", "/api/v1/admin/telemetry/export", params={"format": "json"})
    events = data.get("events", []) if isinstance(data, dict) else []
    rows = _aggregate_session_events(events)

    # The engine only knows UUIDs; the web app owns identity.
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            users = await conn.fetch('SELECT id, name, email FROM users')
        rows = _attach_users(rows, [dict(u) for u in users])
    except Exception as e:
        logger.warning(f"[SESSION-REPORT] could not resolve user names: {e}")

    return {
        "sessions": rows,
        "summary": {
            "total_sessions": len(rows),
            "env_sessions": sum(1 for r in rows if r["session_type"] == "env"),
            "challenge_sessions": sum(1 for r in rows if r["session_type"] == "challenge"),
            "terminal_seconds": sum(r["terminal_seconds"] for r in rows),
            "unique_users": len({r["user_id"] for r in rows if r["user_id"]}),
            "source": "engine telemetry",
        },
    }


# ── Accurate session history ─────────────────────────────────────────────────
# The engine's telemetry is the only record of what actually happened: it is
# written by the engine itself, while nexus_usage is only written when the web
# app starts a session and therefore misses sessions it did not start. Every
# read folds the telemetry into one row per session, persists it, and serves
# from the persisted copy so history survives telemetry rotation.
NEXUS_SESSION_COST_PER_HOUR = float(os.getenv("NEXUS_SESSION_COST_PER_HOUR", "0.0346"))


async def _ensure_session_history_table(conn):
    await conn.execute(
        """
        CREATE TABLE IF NOT EXISTS nexus_session_history (
            session_id TEXT PRIMARY KEY,
            user_id TEXT,
            challenge_id TEXT,
            session_type TEXT,
            started_at TIMESTAMPTZ,
            ended_at TIMESTAMPTZ,
            last_event_at TIMESTAMPTZ,
            status TEXT NOT NULL DEFAULT 'unknown',
            duration_seconds BIGINT NOT NULL DEFAULT 0,
            terminal_seconds BIGINT NOT NULL DEFAULT 0,
            rx_bytes BIGINT NOT NULL DEFAULT 0,
            tx_bytes BIGINT NOT NULL DEFAULT 0,
            incomplete BOOLEAN NOT NULL DEFAULT FALSE,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    )
    await conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_nexus_session_history_started "
        "ON nexus_session_history (started_at DESC)"
    )


def _aggregate_session_history(
    events: List[Dict[str, Any]],
    live_sessions: Optional[List[Dict[str, Any]]] = None,
    now: Optional[datetime] = None,
) -> List[Dict[str, Any]]:
    """Fold telemetry into one accurate history row per session.

    Durations are measured, never extrapolated: a session gets a growing
    duration only while the engine still lists it as live. A session that
    vanished without an end event keeps the duration up to its last event and
    is flagged incomplete, so the number never grows every time the page is
    opened. Pure, so it is testable without an engine or a database.
    """
    now = now or datetime.now(timezone.utc)
    live = {
        str(s.get("session_id")): s
        for s in (live_sessions or [])
        if s.get("session_id")
    }
    sessions: Dict[str, Dict[str, Any]] = {}

    def row(sid: str) -> Dict[str, Any]:
        if sid not in sessions:
            sessions[sid] = {
                "session_id": sid,
                "user_id": None,
                "challenge_id": None,
                "session_type": None,
                "started_at": None,
                "ended_at": None,
                "last_event_at": None,
                "status": "unknown",
                "duration_seconds": 0,
                "terminal_seconds": 0,
                "rx_bytes": 0,
                "tx_bytes": 0,
                "incomplete": False,
            }
        return sessions[sid]

    for ev in events:
        sid = ev.get("session_id")
        if not sid:
            continue
        r = row(sid)
        ts = _parse_ts(ev.get("ts"))
        if ev.get("user_id") and not r["user_id"]:
            r["user_id"] = str(ev["user_id"])
        if ev.get("challenge_id") and not r["challenge_id"]:
            r["challenge_id"] = ev["challenge_id"]
        if ts is not None:
            if r["started_at"] is None or ts < r["started_at"]:
                r["started_at"] = ts
            if r["last_event_at"] is None or ts > r["last_event_at"]:
                r["last_event_at"] = ts
        etype = ev.get("type")
        if etype == "session_failed":
            r["status"] = "failed"
            if ts is not None and (r["ended_at"] is None or ts > r["ended_at"]):
                r["ended_at"] = ts
        elif etype == "session_expired":
            if r["status"] != "failed":
                r["status"] = "ended"
            if ts is not None and (r["ended_at"] is None or ts > r["ended_at"]):
                r["ended_at"] = ts
        elif etype in ("session_created", "session_ready") and r["status"] == "unknown":
            r["status"] = "running"
        elif etype == "terminal_disconnected":
            r["terminal_seconds"] += int(ev.get("duration_ms") or 0) // 1000
            r["rx_bytes"] += int(ev.get("rx_bytes") or 0)
            r["tx_bytes"] += int(ev.get("tx_bytes") or 0)

    out: List[Dict[str, Any]] = []
    for sid, r in sessions.items():
        started = r["started_at"]
        live_info = live.get(sid)
        live_status = (live_info.get("status") or "running").lower() if live_info else None
        if live_info is not None and r["ended_at"] is None and live_status not in (
            "failed", "terminated", "expired", "stopped"
        ):
            # The engine owns liveness: only a session it still lists as live
            # may accrue time, and its own created_at is the authoritative start.
            created = _parse_ts(live_info.get("created_at"))
            if created is not None and (started is None or created < started):
                started = created
            r["started_at"] = started
            r["session_type"] = live_info.get("role") or r["session_type"]
            r["status"] = "running"
            if started is not None:
                r["duration_seconds"] = max(0, int((now - started).total_seconds()))
            r["incomplete"] = False
        elif live_info is not None and r["ended_at"] is None:
            # The engine lists it but says it is dead (no end event was
            # written): keep the measured lower bound and the engine's verdict.
            r["started_at"] = started
            r["session_type"] = live_info.get("role") or r["session_type"]
            r["status"] = "failed" if live_status == "failed" else "ended"
            r["incomplete"] = True
            if started is not None and r["last_event_at"] is not None:
                r["duration_seconds"] = max(
                    0, int((r["last_event_at"] - started).total_seconds())
                )
        elif r["ended_at"] is not None:
            r["status"] = "failed" if r["status"] == "failed" else "ended"
            if started is not None:
                r["duration_seconds"] = max(0, int((r["ended_at"] - started).total_seconds()))
            r["incomplete"] = False
        else:
            # Gone without an end event: keep the measured lower bound and
            # say so instead of pretending the session is still running.
            r["status"] = "unknown"
            r["incomplete"] = True
            if started is not None and r["last_event_at"] is not None:
                r["duration_seconds"] = max(
                    0, int((r["last_event_at"] - started).total_seconds())
                )
        if r["challenge_id"] and not r["session_type"]:
            r["session_type"] = "challenge"
        out.append(r)

    out.sort(key=lambda r: r["started_at"] or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    return out


async def _refresh_session_history(conn) -> int:
    """Rebuild the persisted history from engine telemetry. Returns rows seen."""
    data = await _proxy_nexus_admin(
        "GET", "/api/v1/admin/telemetry/export", params={"format": "json"}
    )
    events = data.get("events", []) if isinstance(data, dict) else []
    live_sessions: Optional[List[Dict[str, Any]]] = None
    try:
        live = await _proxy_nexus_admin("GET", "/api/v1/sessions")
        if isinstance(live, dict):
            live_sessions = live.get("sessions") or []
    except Exception as e:
        # Without the live list, sessions without an end event are reported as
        # incomplete rather than being grown up to "now".
        logger.warning(f"[SESSION-HISTORY] live sessions unavailable: {e}")

    rows = _aggregate_session_history(events, live_sessions)
    await _ensure_session_history_table(conn)
    for r in rows:
        await conn.execute(
            """
            INSERT INTO nexus_session_history (
                session_id, user_id, challenge_id, session_type, started_at,
                ended_at, last_event_at, status, duration_seconds,
                terminal_seconds, rx_bytes, tx_bytes, incomplete
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            ON CONFLICT (session_id) DO UPDATE SET
                user_id = COALESCE(EXCLUDED.user_id, nexus_session_history.user_id),
                challenge_id = COALESCE(EXCLUDED.challenge_id, nexus_session_history.challenge_id),
                session_type = COALESCE(EXCLUDED.session_type, nexus_session_history.session_type),
                started_at = LEAST(nexus_session_history.started_at, EXCLUDED.started_at),
                ended_at = GREATEST(nexus_session_history.ended_at, EXCLUDED.ended_at),
                last_event_at = GREATEST(nexus_session_history.last_event_at, EXCLUDED.last_event_at),
                status = CASE
                    WHEN EXCLUDED.status = 'failed' THEN 'failed'
                    WHEN nexus_session_history.status = 'failed' THEN 'failed'
                    WHEN EXCLUDED.status = 'ended' THEN 'ended'
                    WHEN nexus_session_history.status = 'ended' THEN 'ended'
                    ELSE EXCLUDED.status
                END,
                duration_seconds = GREATEST(nexus_session_history.duration_seconds, EXCLUDED.duration_seconds),
                terminal_seconds = GREATEST(nexus_session_history.terminal_seconds, EXCLUDED.terminal_seconds),
                rx_bytes = GREATEST(nexus_session_history.rx_bytes, EXCLUDED.rx_bytes),
                tx_bytes = GREATEST(nexus_session_history.tx_bytes, EXCLUDED.tx_bytes),
                incomplete = CASE
                    WHEN nexus_session_history.status IN ('ended', 'failed') THEN FALSE
                    ELSE EXCLUDED.incomplete
                END,
                updated_at = NOW()
            """,
            r["session_id"],
            r["user_id"],
            r["challenge_id"],
            r["session_type"],
            r["started_at"],
            r["ended_at"],
            r["last_event_at"],
            r["status"],
            r["duration_seconds"],
            r["terminal_seconds"],
            r["rx_bytes"],
            r["tx_bytes"],
            r["incomplete"],
        )
    return len(rows)


def _history_filters(
    status: Optional[str], from_ts: Optional[str], to_ts: Optional[str], q: Optional[str]
):
    where: List[str] = []
    args: List[Any] = []

    def add(clause: str, value: Any):
        args.append(value)
        where.append(clause.format(n=len(args)))

    if status:
        add("h.status = ${n}", status)
    if from_ts:
        add("h.started_at >= ${n}", _parse_ts(from_ts))
    if to_ts:
        add("h.started_at <= ${n}", _parse_ts(to_ts))
    if q:
        add(
            "(h.session_id ILIKE ${n} OR h.challenge_id ILIKE ${n} OR u.email ILIKE ${n} OR u.name ILIKE ${n})",
            f"%{q}%",
        )
    return (" WHERE " + " AND ".join(where)) if where else "", args


def _history_row(row) -> Dict[str, Any]:
    seconds = int(row["duration_seconds"] or 0)
    return {
        "session_id": row["session_id"],
        "user_id": row["user_id"],
        "username": row["username"] or "Unknown",
        "email": row["email"],
        "challenge_id": row["challenge_id"],
        "session_type": row["session_type"],
        "started_at": row["started_at"].isoformat() if row["started_at"] else None,
        "ended_at": row["ended_at"].isoformat() if row["ended_at"] else None,
        "status": row["status"],
        "duration_seconds": seconds,
        "duration_mins": seconds // 60,
        "terminal_seconds": int(row["terminal_seconds"] or 0),
        "cost": round(seconds / 3600 * NEXUS_SESSION_COST_PER_HOUR, 4),
        "incomplete": bool(row["incomplete"]),
    }


_HISTORY_SELECT = """
    SELECT h.*, u.name AS username, u.email AS email
    FROM nexus_session_history h
    LEFT JOIN users u ON u.id::text = h.user_id
"""


@api_router.get("/admin/nexus/session-history")
async def admin_nexus_session_history(
    page: int = 1,
    limit: int = 25,
    status: Optional[str] = None,
    from_ts: Optional[str] = None,
    to_ts: Optional[str] = None,
    q: Optional[str] = None,
    admin: dict = Depends(require_admin),
):
    """Accurate, persisted session history (engine telemetry, reconciled)."""
    page = max(1, page)
    limit = min(max(1, limit), 200)
    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            seen = await _refresh_session_history(conn)
            where, args = _history_filters(status, from_ts, to_ts, q)
            total = await conn.fetchval(
                f"SELECT COUNT(*) FROM nexus_session_history h "
                f"LEFT JOIN users u ON u.id::text = h.user_id{where}",
                *args,
            )
            rows = await conn.fetch(
                f"{_HISTORY_SELECT}{where} ORDER BY h.started_at DESC NULLS LAST "
                f"LIMIT ${len(args) + 1} OFFSET ${len(args) + 2}",
                *args,
                limit,
                (page - 1) * limit,
            )
            stats = await conn.fetchrow(
                f"""
                SELECT COUNT(*) AS total_sessions,
                       COALESCE(SUM(h.duration_seconds), 0) AS seconds,
                       COUNT(DISTINCT h.user_id) AS unique_users,
                       COUNT(*) FILTER (WHERE h.status = 'running') AS running,
                       COUNT(*) FILTER (WHERE h.status = 'failed') AS failed,
                       COUNT(*) FILTER (WHERE h.incomplete) AS incomplete
                FROM nexus_session_history h
                LEFT JOIN users u ON u.id::text = h.user_id{where}
                """,
                *args,
            )
            daily = await conn.fetch(
                f"""
                SELECT DATE(h.started_at) AS date,
                       COUNT(*) AS sessions,
                       COALESCE(SUM(h.duration_seconds), 0) AS seconds
                FROM nexus_session_history h
                LEFT JOIN users u ON u.id::text = h.user_id{where}
                GROUP BY DATE(h.started_at)
                ORDER BY date DESC
                LIMIT 7
                """,
                *args,
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to get session history: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch session history")

    seconds = int(stats["seconds"] or 0)
    return {
        "sessions": [_history_row(r) for r in rows],
        "pagination": {
            "page": page,
            "limit": limit,
            "total": int(total or 0),
            "pages": ((int(total or 0) + limit - 1) // limit) if total else 0,
        },
        "summary": {
            "total_sessions": int(stats["total_sessions"] or 0),
            "total_hours": round(seconds / 3600, 2),
            "total_cost": round(seconds / 3600 * NEXUS_SESSION_COST_PER_HOUR, 4),
            "unique_users": int(stats["unique_users"] or 0),
            "running": int(stats["running"] or 0),
            "failed": int(stats["failed"] or 0),
            "incomplete": int(stats["incomplete"] or 0),
            "cost_per_hour": NEXUS_SESSION_COST_PER_HOUR,
            "source": "engine telemetry (persisted)",
            "refreshed_rows": seen,
        },
        "daily_breakdown": [
            {
                "date": row["date"].isoformat(),
                "sessions": int(row["sessions"]),
                "hours": round(float(row["seconds"] or 0) / 3600, 2),
                "cost": round(float(row["seconds"] or 0) / 3600 * NEXUS_SESSION_COST_PER_HOUR, 4),
            }
            for row in daily
        ],
    }


@api_router.get("/admin/nexus/session-history/export")
async def admin_nexus_session_history_export(
    status: Optional[str] = None,
    from_ts: Optional[str] = None,
    to_ts: Optional[str] = None,
    q: Optional[str] = None,
    admin: dict = Depends(require_admin),
):
    """CSV export of the accurate session history (same filters as the list)."""
    import csv
    import io

    try:
        pool = await Database.get_pool()
        async with pool.acquire() as conn:
            await _refresh_session_history(conn)
            where, args = _history_filters(status, from_ts, to_ts, q)
            rows = await conn.fetch(
                f"{_HISTORY_SELECT}{where} ORDER BY h.started_at DESC NULLS LAST", *args
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to export session history: {e}")
        raise HTTPException(status_code=500, detail="Failed to export session history")

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "User", "Email", "Session ID", "Challenge ID", "Type", "Started At",
            "Ended At", "Duration (mins)", "Status", "Incomplete", "Cost (USD)",
        ]
    )
    for row in rows:
        r = _history_row(row)
        writer.writerow(
            [
                r["username"], r["email"] or "", r["session_id"], r["challenge_id"] or "",
                r["session_type"] or "", r["started_at"] or "", r["ended_at"] or "",
                r["duration_mins"], r["status"], r["incomplete"], r["cost"],
            ]
        )
    filename = f"nexus_session_history_{datetime.now(timezone.utc).date().isoformat()}.csv"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api_router.get("/admin/nexus/pricing")
async def admin_nexus_pricing(
    hours: float = 1.0,
    concurrent_users: int = 10,
    current_user: dict = Depends(require_admin),
):
    """
    Calculate estimated costs for Nexus/GKE usage.

    Per challenge instance (GKE Autopilot asia-south1):
    - 0.25 vCPU = $0.0079/hour
    - 0.5GB RAM = $0.00168/hour
    - 1 LoadBalancer = $0.025/hour
    - Total: ~$0.045/hour per instance
    """
    vcpu_cost = 0.25 * 0.0316
    memory_cost = 0.5 * 0.00336
    lb_cost = 0.025
    instance_cost_per_hour = vcpu_cost + memory_cost + lb_cost

    total_instance_hours = hours * concurrent_users
    total_cost = total_instance_hours * instance_cost_per_hour
    monthly_hours = hours * concurrent_users * 30
    monthly_cost = monthly_hours * instance_cost_per_hour

    return {
        "pricing": {
            "per_instance_per_hour": round(instance_cost_per_hour, 4),
            "breakdown": {
                "vcpu_0.25": round(vcpu_cost, 4),
                "memory_0.5gb": round(memory_cost, 5),
                "loadbalancer": lb_cost,
            },
        },
        "estimate": {
            "hours": hours,
            "concurrent_users": concurrent_users,
            "total_instance_hours": total_instance_hours,
            "total_cost_usd": round(total_cost, 2),
        },
        "monthly_projection": {
            "assuming_daily_usage": True,
            "monthly_instance_hours": monthly_hours,
            "monthly_cost_usd": round(monthly_cost, 2),
        },
        "note": "Actual costs may vary. GKE Autopilot charges only for running pods.",
    }


@api_router.get("/admin/nexus/billing")
async def admin_nexus_billing(current_user: dict = Depends(require_admin)):
    """
    Get billing history from database.
    Returns usage data grouped by day for the last 7 days.
    """
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Try to fetch from nexus_usage table if it exists
        try:
            rows = await conn.fetch("""
                SELECT 
                    DATE(started_at) as date,
                    COALESCE(SUM(estimated_cost), 0) as cost,
                    COUNT(*) as sessions
                FROM nexus_usage
                WHERE started_at >= NOW() - INTERVAL '7 days'
                GROUP BY DATE(started_at)
                ORDER BY date DESC
            """)
            history = [
                {
                    "date": row["date"].strftime("%b %d") if row["date"] else "",
                    "cost": float(row["cost"]) if row["cost"] else 0,
                    "sessions": int(row["sessions"]) if row["sessions"] else 0,
                }
                for row in rows
            ]
            return {"history": history}
        except Exception as e:
            # Table doesn't exist yet or other error - return empty
            logger.info(f"Billing data not available: {e}")
            return {"history": []}


@api_router.get("/admin/nexus/nodes")
async def admin_nexus_nodes(current_user: dict = Depends(require_admin)):
    """
    Get cluster nodes with external IPs (for hostPort mode monitoring).
    Proxies to Nexus Engine /api/v1/admin/nodes endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/nodes", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "nodes": [],
                    "count": 0,
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get nodes from Nexus: {e}")
        return {"nodes": [], "count": 0, "error": str(e)}


@api_router.get("/admin/nexus/ports")
async def admin_nexus_ports(current_user: dict = Depends(require_admin)):
    """
    Get port allocations per node (for hostPort mode monitoring).
    Proxies to Nexus Engine /api/v1/admin/ports endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/ports", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "port_allocations": [],
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get port allocations from Nexus: {e}")
        return {"port_allocations": [], "error": str(e)}


@api_router.get("/admin/nexus/config")
async def admin_nexus_config(current_user: dict = Depends(require_admin)):
    """
    Get Nexus Engine configuration including spawn mode and cluster info.
    Proxies to Nexus Engine /api/v1/admin/config endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/config", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                # Return default config if Nexus endpoint not available
                return {
                    "default_spawn_mode": "hostport",
                    "available_modes": ["loadbalancer", "hostport"],
                    "clusters": [
                        {
                            "name": "nexus-standard",
                            "type": "GKE Standard",
                            "zone": "asia-south1-a",
                            "hostport": True,
                            "description": "Cost-optimized cluster with hostPort support",
                        },
                        {
                            "name": "nexus-cluster",
                            "type": "GKE Autopilot",
                            "region": "asia-south1",
                            "hostport": False,
                            "description": "Managed cluster with LoadBalancer only",
                        },
                    ],
                }
    except Exception as e:
        logger.warning(f"Failed to get config from Nexus: {e}")
        return {
            "default_spawn_mode": "hostport",
            "available_modes": ["loadbalancer", "hostport"],
            "clusters": [],
            "error": str(e),
        }


@api_router.get("/admin/nexus/vpn/status")
async def admin_nexus_vpn_status(current_user: dict = Depends(require_admin)):
    """
    Get WireGuard VPN status including total users and active connections.
    Proxies to Nexus Engine /api/v1/admin/vpn/stats endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/vpn/stats", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "total_users": 0,
                    "active_connections": 0,
                    "server_ip": "10.8.0.1",
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get VPN status from Nexus: {e}")
        return {
            "total_users": 0,
            "active_connections": 0,
            "server_ip": "10.8.0.1",
            "error": str(e),
        }


@api_router.get("/admin/nexus/cluster/health")
async def admin_nexus_cluster_health(current_user: dict = Depends(require_admin)):
    """
    Get K3s cluster health status including node counts and pod capacity.
    Proxies to Nexus Engine /api/v1/admin/cluster/health endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/cluster/health", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "status": "unknown",
                    "nodes_ready": 0,
                    "nodes_total": 0,
                    "pod_capacity": 0,
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get cluster health from Nexus: {e}")
        return {
            "status": "unknown",
            "nodes_ready": 0,
            "nodes_total": 0,
            "pod_capacity": 0,
            "error": str(e),
        }


@api_router.get("/admin/nexus/vpn/users")
async def admin_nexus_vpn_users(current_user: dict = Depends(require_admin)):
    """
    Get detailed list of all VPN users.
    Proxies to Nexus Engine /api/v1/admin/vpn/users endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/vpn/users", timeout=10.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "users": [],
                    "total": 0,
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get VPN users from Nexus: {e}")
        return {"users": [], "total": 0, "error": str(e)}


@api_router.get("/admin/nexus/vpn/connections")
async def admin_nexus_vpn_connections(current_user: dict = Depends(require_admin)):
    """
    Get detailed list of active VPN connections.
    Proxies to Nexus Engine /api/v1/admin/vpn/connections endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/vpn/connections", timeout=15.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "connections": [],
                    "total": 0,
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get VPN connections from Nexus: {e}")
        return {"connections": [], "total": 0, "error": str(e)}


@api_router.get("/admin/nexus/cluster/nodes")
async def admin_nexus_cluster_nodes(current_user: dict = Depends(require_admin)):
    """
    Get detailed list of K3s cluster nodes.
    Proxies to Nexus Engine /api/v1/admin/cluster/nodes endpoint.
    """
    try:
        async with _nexus_client() as client:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/admin/cluster/nodes", timeout=15.0
            )
            if resp.status_code == 200:
                return resp.json()
            else:
                return {
                    "nodes": [],
                    "total": 0,
                    "error": f"Nexus returned {resp.status_code}",
                }
    except Exception as e:
        logger.warning(f"Failed to get cluster nodes from Nexus: {e}")
        return {"nodes": [], "total": 0, "error": str(e)}


@api_router.get("/admin/nexus/cluster/images")
async def admin_nexus_cluster_images(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/cluster/images")


# ===========================================
# APPLICATION LIFECYCLE
# ===========================================


@app.on_event("startup")
async def startup():
    logger.info("Starting CTF Platform API v2.0 (PostgreSQL)")

    # Initialize Artifacts directory
    ARTIFACTS_DIR = ROOT_DIR / "uploads" / "artifacts"
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    try:
        pool = await Database.get_pool()
        logger.info("Database connection established")

        # Migration: Create Artifacts Table
        async with pool.acquire() as conn:
            await conn.execute("""
                CREATE TABLE IF NOT EXISTS ctf_challenge_artifacts (
                    id UUID PRIMARY KEY,
                    challenge_id TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    file_size INTEGER,
                    mime_type TEXT,
                    created_at TIMESTAMP DEFAULT NOW()
                )
            """)
            logger.info("Artifacts table verified")

            # Migration: strip the legacy uuid prefix from artifact files.
            # The artifact dir is mounted into participant pods, so the
            # prefix leaked into the filenames they saw.
            try:
                import re

                rows = await conn.fetch(
                    "SELECT id, file_path FROM ctf_challenge_artifacts"
                )
                moved = 0
                for row in rows:
                    p = Path(row["file_path"])
                    m = re.match(
                        r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_(.+)$",
                        p.name,
                    )
                    if not m or not p.exists():
                        continue
                    target = p.with_name(m.group(1))
                    if target.exists():
                        continue
                    p.rename(target)
                    await conn.execute(
                        "UPDATE ctf_challenge_artifacts SET file_path = $2 WHERE id = $1",
                        row["id"],
                        str(target),
                    )
                    moved += 1
                if moved:
                    logger.info(f"Artifact filename migration: {moved} files renamed")
            except Exception as e:
                logger.warning(f"Artifact filename migration skipped: {e}")

            # Performance: indexes for the hot participant queries (the
            # challenges page calls /stats/me, whose rank and progress
            # aggregates scanned these tables fully).
            try:
                for stmt in (
                    'CREATE INDEX IF NOT EXISTS idx_ctf_progress_user ON ctf_public_progress ("userId")',
                    'CREATE INDEX IF NOT EXISTS idx_users_ctf_score ON users ("ctfScore")',
                    'CREATE INDEX IF NOT EXISTS idx_ctf_challenges_category ON ctf_public_challenges ("categoryId")',
                    "CREATE INDEX IF NOT EXISTS idx_nexus_usage_user_challenge ON nexus_usage (user_id, challenge_id)",
                ):
                    await conn.execute(stmt)
                logger.info("Hot-path indexes ensured")
            except Exception as e:
                logger.warning(f"Index migration skipped: {e}")

            # Migration: Add tags column to challenges table if not exists
            try:
                await conn.execute("""
                    ALTER TABLE ctf_public_challenges 
                    ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb
                """)
                logger.info("Tags column migration complete")
            except Exception as e:
                logger.debug(f"Tags column already exists or migration skipped: {e}")

            # Migration: Add bio and social_links to users table
            try:
                await conn.execute("""
                    ALTER TABLE users 
                    ADD COLUMN IF NOT EXISTS bio TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS social_links JSONB DEFAULT '{}'::jsonb
                """)
                logger.info("User profile columns migration complete")
            except Exception as e:
                logger.debug(
                    f"User profile columns already exist or migration skipped: {e}"
                )


            # Migration: Add ports column to challenges table for container port configuration
            try:
                await conn.execute("""
                    ALTER TABLE ctf_public_challenges 
                    ADD COLUMN IF NOT EXISTS ports JSONB DEFAULT '[]'::jsonb
                """)
                logger.info("Ports column migration complete")
            except Exception as e:
                logger.debug(f"Ports column already exists or migration skipped: {e}")

            # Migration: Add multi-container pack support columns
            try:
                await conn.execute("""
                    ALTER TABLE ctf_public_challenges 
                    ADD COLUMN IF NOT EXISTS "hasDocker" BOOLEAN DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS "challengePackId" TEXT,
                    ADD COLUMN IF NOT EXISTS "isMultiContainer" BOOLEAN DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS "allowAttackbox" BOOLEAN NOT NULL DEFAULT TRUE
                """)
                logger.info("Multi-container pack columns migration complete")
            except Exception as e:
                logger.debug(
                    f"Multi-container pack columns already exist or migration skipped: {e}"
                )

            # Migration: teams (one team per user, joined by code)
            try:
                await conn.execute("""
                    CREATE TABLE IF NOT EXISTS ctf_teams (
                        id text PRIMARY KEY,
                        name text UNIQUE NOT NULL,
                        code text UNIQUE NOT NULL,
                        "maxMembers" integer NOT NULL DEFAULT 4,
                        "createdAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        "updatedAt" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    ALTER TABLE users ADD COLUMN IF NOT EXISTS "teamId" text;
                    CREATE INDEX IF NOT EXISTS users_teamId_idx ON users ("teamId");
                """)
                logger.info("Teams migration complete")
            except Exception as e:
                logger.debug(f"Teams migration skipped: {e}")

            # Migration: Add author column for challenge builder name
            try:
                await conn.execute("""
                    ALTER TABLE ctf_public_challenges 
                    ADD COLUMN IF NOT EXISTS author TEXT
                """)
                logger.info("Author column migration complete")
            except Exception as e:
                logger.debug(f"Author column already exists or migration skipped: {e}")

            # Migration: Add coding arena columns to challenges table
            try:
                await conn.execute("""
                    ALTER TABLE ctf_public_challenges 
                    ADD COLUMN IF NOT EXISTS "isCodingChallenge" BOOLEAN DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'c',
                    ADD COLUMN IF NOT EXISTS "starterCode" TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS "testCases" JSONB DEFAULT '[]'::jsonb,
                    ADD COLUMN IF NOT EXISTS "timeLimitMs" INTEGER DEFAULT 2000,
                    ADD COLUMN IF NOT EXISTS "memoryLimitMb" INTEGER DEFAULT 128
                """)
                logger.info("Coding arena challenge columns migration complete")
            except Exception as e:
                logger.debug(f"Coding arena columns migration skipped: {e}")

            # Migration: Create coding_submissions table
            try:
                await conn.execute("""
                    CREATE TABLE IF NOT EXISTS coding_submissions (
                        id UUID PRIMARY KEY,
                        user_id UUID NOT NULL,
                        challenge_id UUID NOT NULL,
                        source_code TEXT NOT NULL,
                        language TEXT NOT NULL,
                        status TEXT DEFAULT 'queued',
                        score INTEGER DEFAULT 0,
                        max_score INTEGER DEFAULT 100,
                        test_results JSONB DEFAULT '[]'::jsonb,
                        created_at TIMESTAMP DEFAULT NOW()
                    )
                """)
                logger.info("Coding submissions table verified")
            except Exception as e:
                logger.debug(f"Coding submissions table creation skipped: {e}")


    except Exception as e:
        logger.error(f"Database connection failed: {e}")
        raise

    # Start background janitor for Nexus
    asyncio.create_task(nexus_cleanup_janitor_task())


# ===========================================
# ADMIN: SESSION MANAGEMENT (Superadmin Only)
# ===========================================


@api_router.get("/admin/sessions/active")
async def get_all_active_sessions(admin: dict = Depends(require_superadmin)):
    """Get all active sessions across all users (superadmin only)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        # Clean up expired sessions first
        await conn.execute("""
            UPDATE ctf_active_sessions 
            SET is_active = false 
            WHERE expires_at < NOW() AND is_active = true
        """)

        # Also clean up stale sessions (2+ hours inactive)
        await conn.execute("""
            UPDATE ctf_active_sessions 
            SET is_active = false 
            WHERE is_active = true 
            AND last_activity_at < NOW() - INTERVAL '2 hours'
        """)

        sessions = await conn.fetch("""
            SELECT 
                s.id, s.user_id, s.ip_address, s.user_agent, 
                s.created_at, s.last_activity_at, s.expires_at,
                u.name as user_name, u.email as user_email, u.avatar_url
            FROM ctf_active_sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.is_active = true
            ORDER BY s.last_activity_at DESC
        """)

        # Helper to parse datetime
        def fmt(dt):
            return dt.isoformat() if dt else None

        return [
            {
                "id": str(s["id"]),
                "user_id": str(s["user_id"]),
                "user_name": s["user_name"],
                "user_email": s["user_email"],
                "user_avatar": s["avatar_url"],
                "ip_address": s["ip_address"],
                "user_agent": s["user_agent"],
                "created_at": fmt(s["created_at"]),
                "last_activity_at": fmt(s["last_activity_at"]),
                "expires_at": fmt(s["expires_at"]),
            }
            for s in sessions
        ]


@api_router.delete("/admin/sessions/active/{session_id}")
async def force_logout_session(
    session_id: str, admin: dict = Depends(require_superadmin)
):
    """Force logout a specific session (superadmin only)"""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        result = await conn.execute(
            "UPDATE ctf_active_sessions SET is_active = false WHERE id::text = $1",
            session_id,
        )

        if result == "UPDATE 0":
            raise HTTPException(
                status_code=404, detail="Session not found or already inactive"
            )

        logger.info(f"Superadmin {admin['username']} terminated session {session_id}")
        return {"success": True, "message": "Session terminated successfully"}


@app.on_event("shutdown")
async def shutdown():
    logger.info("Shutting down...")
    await Database.close()


# ─── VPN PROXY ENDPOINTS ──────────────────────────────────────────────────────
# These endpoints proxy WireGuard config requests to the Nexus Engine so the
# frontend never needs to talk to port 8081 directly.


@api_router.get("/vpn/config")
async def vpn_config_proxy(current_user: dict = Depends(get_current_user)):
    """Proxy: GET /api/v1/vpn/config from Nexus Engine → return as .conf download."""
    user_id = str(current_user["id"])
    async with _nexus_client() as client:
        try:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/vpn/config",
                headers=_get_nexus_headers(user_id),
                timeout=15.0,
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=resp.status_code,
                    detail=resp.json().get("error", "Nexus VPN config failed"),
                )
            from fastapi.responses import Response
            return Response(
                content=resp.content,
                media_type="text/plain",
                headers={"Content-Disposition": "attachment; filename=nexus-vpn.conf"},
            )
        except httpx.RequestError as e:
            raise HTTPException(status_code=503, detail=f"Nexus Engine unreachable: {e}")


@api_router.get("/vpn/status")
async def vpn_status_proxy(current_user: dict = Depends(get_current_user)):
    """Proxy: GET /api/v1/vpn/status from Nexus Engine."""
    user_id = str(current_user["id"])
    async with _nexus_client() as client:
        try:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/vpn/status",
                headers=_get_nexus_headers(user_id),
                timeout=10.0,
            )
            return resp.json()
        except httpx.RequestError:
            return {"has_vpn": False, "error": "Nexus Engine unreachable"}


@api_router.get("/vpn/test-connection")
async def vpn_test_connection_proxy(current_user: dict = Depends(get_current_user)):
    """Proxy: check live WireGuard handshake status from Nexus Engine."""
    user_id = str(current_user["id"])
    async with _nexus_client() as client:
        try:
            resp = await client.get(
                f"{NEXUS_ENGINE_URL}/api/v1/vpn/status",
                headers=_get_nexus_headers(user_id),
                timeout=10.0,
            )
            data = resp.json() if resp.status_code == 200 else {}
            return {
                "active": bool(data.get("connected", False)),
                "has_vpn": bool(data.get("has_vpn", False)),
                "vpn_ip": data.get("vpn_ip"),
                "last_handshake_unix": data.get("last_handshake_unix", 0),
                "handshake_age_seconds": data.get("handshake_age_seconds", -1),
            }
        except httpx.RequestError:
            return {"active": False, "has_vpn": False, "error": "Nexus Engine unreachable"}


@api_router.post("/vpn/regenerate")
async def vpn_regenerate_proxy(current_user: dict = Depends(get_current_user)):
    """Proxy: POST /api/v1/vpn/regenerate to Nexus Engine → return new .conf download."""
    user_id = str(current_user["id"])
    async with _nexus_client() as client:
        try:
            resp = await client.post(
                f"{NEXUS_ENGINE_URL}/api/v1/vpn/regenerate",
                headers=_get_nexus_headers(user_id),
                timeout=15.0,
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=resp.status_code,
                    detail=resp.json().get("error", "Nexus VPN regenerate failed"),
                )
            from fastapi.responses import Response
            return Response(
                content=resp.content,
                media_type="text/plain",
                headers={"Content-Disposition": "attachment; filename=nexus-vpn.conf"},
            )
        except httpx.RequestError as e:
            raise HTTPException(status_code=503, detail=f"Nexus Engine unreachable: {e}")


async def _is_event_frozen(conn) -> bool:
    val = await conn.fetchval(
        "SELECT value FROM admin_settings WHERE key = 'event_frozen' LIMIT 1"
    )
    return str(val).lower() == "true"


async def _record_admin_audit(
    conn,
    actor_id: str,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    changes: Optional[dict] = None,
):
    await conn.execute(
        """
        INSERT INTO audit_logs (id, "userId", action, "entityType", "entityId", changes, "createdAt")
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
        """,
        str(uuid.uuid4()),
        actor_id,
        action,
        entity_type,
        entity_id,
        json.dumps(changes or {}),
    )


async def _proxy_nexus_admin(
    method: str,
    path: str,
    json_body: Optional[dict] = None,
    params: Optional[dict] = None,
    extra_headers: Optional[dict] = None,
    raw_response: bool = False,
):
    url = f"{NEXUS_ENGINE_URL}{path}"
    headers = {"X-API-Key": NEXUS_API_KEY} if NEXUS_API_KEY else {}
    if extra_headers:
        headers.update(extra_headers)
    async with _nexus_client() as client:
        try:
            resp = await client.request(
                method, url, json=json_body, params=params, headers=headers, timeout=15.0
            )
        except httpx.RequestError as e:
            raise HTTPException(status_code=503, detail=f"Nexus Engine unreachable: {e}")
    if resp.status_code >= 400:
        detail = resp.text
        try:
            detail = resp.json().get("error", detail)
        except Exception:
            pass
        raise HTTPException(status_code=resp.status_code, detail=detail)
    if raw_response:
        from fastapi.responses import Response
        return Response(
            content=resp.content,
            media_type=resp.headers.get("content-type", "application/octet-stream"),
        )
    return resp.json()


# ── Admin BFF Proxies → Nexus Engine ──────────────────────────────────────────

@api_router.post("/admin/nexus/sessions/{session_id}/extend")
async def admin_nexus_extend_session(
    session_id: str, body: dict = Body(default={}), admin: dict = Depends(require_admin)
):
    res = await _proxy_nexus_admin("POST", f"/api/v1/sessions/{session_id}/extend", json_body=body)
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.session.extend", "session", session_id, body)
    return res


@api_router.delete("/admin/nexus/sessions/by-user/{user_id}")
async def admin_nexus_kill_user_sessions(user_id: str, admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("DELETE", f"/api/v1/admin/sessions/by-user/{user_id}")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.session.kill_by_user", "user", user_id, res)
    return res


@api_router.delete("/admin/nexus/sessions/by-challenge/{challenge_id}")
async def admin_nexus_kill_challenge_sessions(challenge_id: str, admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("DELETE", f"/api/v1/admin/sessions/by-challenge/{challenge_id}")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.session.kill_by_challenge", "challenge", challenge_id, res)
    return res


@api_router.post("/admin/nexus/sessions/purge-all")
async def admin_nexus_purge_all_sessions(body: dict = Body(...), admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("POST", "/api/v1/admin/sessions/purge-all", json_body=body)
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.session.purge_all", "cluster", "all", res)
    return res


@api_router.get("/admin/nexus/cluster/pods")
async def admin_nexus_cluster_pods(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/cluster/pods")


@api_router.get("/admin/nexus/cluster/pods/{pod_name}/logs")
async def admin_nexus_pod_logs(pod_name: str, tail: int = 100, admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", f"/api/v1/admin/cluster/pods/{pod_name}/logs", params={"tail": tail})


@api_router.delete("/admin/nexus/cluster/pods/{pod_name}")
async def admin_nexus_delete_orphan_pod(pod_name: str, admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("DELETE", f"/api/v1/admin/cluster/pods/{pod_name}")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.pod.delete", "pod", pod_name)
    return res


@api_router.get("/admin/nexus/cluster/network-policies")
async def admin_nexus_network_policies(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/cluster/network-policies")


@api_router.get("/admin/nexus/cluster/quotas")
async def admin_nexus_cluster_quotas(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/cluster/quotas")


@api_router.put("/admin/nexus/cluster/quotas/{name}")
async def admin_nexus_update_quota(
    name: str, body: dict = Body(...), admin: dict = Depends(require_admin)
):
    res = await _proxy_nexus_admin(
        "PUT", f"/api/v1/admin/cluster/quotas/{name}", json_body=body
    )
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(
            conn, admin["id"], "nexus.quota.update", "resourcequota", name
        )
    return res


@api_router.put("/admin/nexus/cluster/limitrange/{name}")
async def admin_nexus_update_limitrange(
    name: str, body: dict = Body(...), admin: dict = Depends(require_admin)
):
    res = await _proxy_nexus_admin(
        "PUT", f"/api/v1/admin/cluster/limitrange/{name}", json_body=body
    )
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(
            conn, admin["id"], "nexus.limitrange.update", "limitrange", name
        )
    return res


@api_router.post("/admin/nexus/reconcile")
async def admin_nexus_reconcile(admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("POST", "/api/v1/admin/reconcile")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.reconcile", "cluster", "all")
    return res


@api_router.post("/admin/nexus/vpn/{user_id}/regenerate")
async def admin_nexus_vpn_regenerate(user_id: str, admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin(
        "POST", "/api/v1/vpn/regenerate", extra_headers={"X-User-ID": user_id}, raw_response=True
    )
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.vpn.regenerate", "user", user_id)
    return res


@api_router.delete("/admin/nexus/vpn/{user_id}")
async def admin_nexus_vpn_revoke(user_id: str, admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("DELETE", f"/api/v1/admin/vpn/{user_id}")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.vpn.revoke", "user", user_id, res)
    return res


@api_router.post("/admin/nexus/vpn/{user_id}/resync")
async def admin_nexus_vpn_resync(user_id: str, admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("POST", f"/api/v1/admin/vpn/{user_id}/resync")


@api_router.post("/admin/nexus/vpn/reconcile")
async def admin_nexus_vpn_reconcile(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("POST", "/api/v1/admin/vpn/reconcile")


@api_router.get("/admin/nexus/registry/images")
async def admin_nexus_registry_images(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/registry/images")


@api_router.get("/admin/nexus/registry/stats")
async def admin_nexus_registry_stats(admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/registry/stats")


@api_router.put("/admin/nexus/config")
async def admin_nexus_update_config(body: dict = Body(...), admin: dict = Depends(require_admin)):
    res = await _proxy_nexus_admin("PUT", "/api/v1/admin/config", json_body=body)
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.config.update", "config", "engine", body)
    return res


@api_router.get("/admin/nexus/telemetry/export")
async def admin_nexus_telemetry_export(format: str = "json", admin: dict = Depends(require_admin)):
    return await _proxy_nexus_admin("GET", "/api/v1/admin/telemetry/export", params={"format": format}, raw_response=True)


# ── App-Plane Admin: Users, Visibility, Sync, Event Freeze, Judge0, Audit ─────

def _user_public_row(r) -> dict:
    """One user in the shape the admin UI consumes (no secrets, ever)."""
    role = (r["role_type"] or "STUDENT").lower()
    return {
        "id": r["id"],
        "username": r["name"],
        "name": r["name"],
        "email": r["email"],
        "role": role,
        "is_banned": bool(r["is_locked"]) or not bool(r["is_active"]),
        "is_active": bool(r["is_active"]),
        "is_locked": bool(r["is_locked"]),
        "lock_reason": r["lock_reason"],
        "score": r["score"],
        "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        "last_login_at": r["last_login_at"].isoformat() if r["last_login_at"] else None,
    }


_USER_SELECT = """
    SELECT u.id, u.name, u.email, u."isActive" as is_active, u."isLocked" as is_locked,
           u."lockReason" as lock_reason, u."ctfScore" as score, u."createdAt" as created_at,
           u."lastLoginAt" as last_login_at, r.type::text as role_type
    FROM users u LEFT JOIN "Role" r ON u."roleId" = r.id
"""


@api_router.get("/admin/submissions")
async def admin_list_submissions(
    limit: int = 200, solved_only: bool = False, admin: dict = Depends(require_admin)
):
    """Every challenge submission for the admin submissions page.

    The admin UI expects a flat array of snake_case records: the participant
    name, the challenge title, solved/score/hints and the timestamp.
    """
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT p.id,
                   COALESCE(u.name, u.email, 'unknown') AS username,
                   COALESCE(c.title, 'Deleted challenge') AS challenge_title,
                   p.solved,
                   COALESCE(p."scoreEarned", 0) AS score_earned,
                   COALESCE(p."hintsUsed", '{}') AS hints_used,
                   p."solvedAt" AS solved_at,
                   p."updatedAt" AS updated_at
            FROM ctf_public_progress p
            LEFT JOIN users u ON u.id::text = p."userId"::text
            LEFT JOIN ctf_public_challenges c ON c.id::text = p."challengeId"::text
            WHERE (NOT $1 OR p.solved = true)
            ORDER BY COALESCE(p."solvedAt", p."updatedAt") DESC NULLS LAST
            LIMIT $2
            """,
            solved_only,
            min(max(limit, 1), 1000),
        )
    return [dict(r) for r in rows]


@api_router.get("/admin/users")
async def admin_list_users(
    q: str = "", role: str = "", status: str = "", limit: int = 100, admin: dict = Depends(require_admin)
):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            _USER_SELECT
            + """
            WHERE ($1 = '' OR u.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%')
              AND ($2 = '' OR LOWER(r.type::text) = LOWER($2))
              AND ($3 = '' OR ($3 = 'suspended' AND (u."isLocked" = true OR u."isActive" = false))
                          OR ($3 = 'active' AND u."isLocked" = false AND u."isActive" = true))
            ORDER BY u."createdAt" DESC
            LIMIT $4
            """,
            q.strip(), role.strip(), status.strip().lower(), min(max(limit, 1), 500),
        )
        # The admin UI expects a plain array; keep the count available via headers.
        return [_user_public_row(r) for r in rows]


@api_router.get("/admin/users/search")
async def admin_search_users(q: str = "", admin: dict = Depends(require_admin)):
    """Typeahead for admin pickers (notifications, bulk actions)."""
    if not q.strip():
        return []
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            _USER_SELECT
            + """WHERE u.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%'
               ORDER BY u.name LIMIT 20""",
            q.strip(),
        )
        return [_user_public_row(r) for r in rows]


@api_router.get("/admin/users/{user_id}")
async def admin_get_user(user_id: str, admin: dict = Depends(require_admin)):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(_USER_SELECT + "WHERE u.id = $1", user_id)
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        user = _user_public_row(row)
        user["solved_challenges"] = await conn.fetchval(
            'SELECT COUNT(*) FROM ctf_public_progress WHERE "userId" = $1 AND solved = true', user_id
        )
        user["coding_submissions"] = await conn.fetchval(
            "SELECT COUNT(*) FROM coding_submissions WHERE user_id = $1", user_id
        )
        return user


class AdminUserUpdate(BaseModel):
    is_banned: Optional[bool] = None
    role: Optional[str] = None
    reason: Optional[str] = None


@api_router.put("/admin/users/{user_id}")
async def admin_update_user(
    user_id: str, body: AdminUserUpdate, admin: dict = Depends(require_admin)
):
    """Ban/unban and role changes from the admin UI.

    Ban is the suspend semantics (isLocked + isActive) so the login path
    rejects it; the Nexus cascade happens on ban like /suspend.
    """
    if body.is_banned is None and body.role is None:
        raise HTTPException(status_code=400, detail="Nothing to update: send is_banned or role")

    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        if body.is_banned is not None:
            if body.is_banned:
                reason = (body.reason or "Banned by admin").strip()
                row = await conn.fetchrow(
                    """UPDATE users SET "isActive"=false, "isLocked"=true, "lockReason"=$2,
                       "lockedAt"=NOW(), "updatedAt"=NOW() WHERE id=$1 RETURNING id""",
                    user_id, reason,
                )
            else:
                row = await conn.fetchrow(
                    """UPDATE users SET "isActive"=true, "isLocked"=false, "lockReason"=NULL,
                       "lockedAt"=NULL, "lockedUntil"=NULL, "failedLoginAttempts"=0, "updatedAt"=NOW()
                       WHERE id=$1 RETURNING id""",
                    user_id,
                )
            if not row:
                raise HTTPException(status_code=404, detail="User not found")
            await _record_admin_audit(
                conn, admin["id"], "user.ban" if body.is_banned else "user.unban", "user", user_id
            )

        if body.role is not None:
            target_role = body.role.strip().upper()
            role_row = await conn.fetchrow('SELECT id, type::text FROM "Role" WHERE type::text = $1 LIMIT 1', target_role)
            if not role_row:
                raise HTTPException(status_code=400, detail=f"Unknown role: {body.role}")
            row = await conn.fetchrow(
                'UPDATE users SET "roleId"=$2, "updatedAt"=NOW() WHERE id=$1 RETURNING id',
                user_id, role_row["id"],
            )
            if not row:
                raise HTTPException(status_code=404, detail="User not found")
            await _record_admin_audit(conn, admin["id"], "user.role.update", "user", user_id, {"role": target_role})

    if body.is_banned:
        for key, method, path in [
            ("sessions", "DELETE", f"/api/v1/admin/sessions/by-user/{user_id}"),
            ("vpn", "DELETE", f"/api/v1/admin/vpn/{user_id}"),
        ]:
            try:
                await _proxy_nexus_admin(method, path)
            except Exception as e:
                logger.warning(f"[ADMIN] cascade {key} failed for {user_id}: {e}")

    return {"user_id": user_id, "updated": True}


@api_router.delete("/admin/users/{user_id}")
async def admin_delete_user(user_id: str, admin: dict = Depends(require_admin)):
    """Hard delete, but only for a user with no activity.

    Deleting history to "make the delete work" would silently corrupt event
    reports, so a user with submissions or progress gets a 409: ban them, or
    reset their progress first.
    """
    if str(admin.get("id")) == user_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        has_progress = await conn.fetchval(
            'SELECT EXISTS(SELECT 1 FROM ctf_public_progress WHERE "userId"=$1) OR EXISTS(SELECT 1 FROM coding_submissions WHERE user_id=$1)',
            user_id,
        )
        if has_progress:
            raise HTTPException(
                status_code=409,
                detail="User has progress or submissions. Suspend the account, or reset progress first.",
            )
        deleted = await conn.fetchrow("DELETE FROM users WHERE id=$1 RETURNING id", user_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="User not found")
        await _record_admin_audit(conn, admin["id"], "user.delete", "user", user_id)
    return {"user_id": user_id, "deleted": True}


@api_router.post("/admin/users/{user_id}/reset-progress")
async def admin_reset_user_progress(user_id: str, admin: dict = Depends(require_admin)):
    """Wipe the user's CTF and coding progress and their score."""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            user = await conn.fetchrow('SELECT id FROM users WHERE id=$1', user_id)
            if not user:
                raise HTTPException(status_code=404, detail="User not found")
            await conn.execute('DELETE FROM ctf_public_progress WHERE "userId"=$1', user_id)
            await conn.execute("DELETE FROM coding_submissions WHERE user_id=$1", user_id)
            await conn.execute(
                'UPDATE users SET "ctfScore"=0, "totalPoints"=0, "updatedAt"=NOW() WHERE id=$1', user_id
            )
            await _record_admin_audit(conn, admin["id"], "user.progress.reset", "user", user_id)
    return {"user_id": user_id, "progress_reset": True}


@api_router.get("/admin/users/{user_id}/activity")
async def admin_user_activity(user_id: str, admin: dict = Depends(require_admin)):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        user = await conn.fetchrow(
            """
            SELECT u.id, u.name, u.email, u."isActive" as is_active, u."isLocked" as is_locked,
                   u."lockReason" as lock_reason, u."ctfScore" as score, r.type::text as role_type
            FROM users u JOIN "Role" r ON u."roleId" = r.id
            WHERE u.id = $1
            """,
            user_id,
        )
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        usage = await conn.fetch(
            """
            SELECT id, challenge_id, session_id, status, started_at, stopped_at
            FROM nexus_usage WHERE user_id = $1 ORDER BY started_at DESC LIMIT 25
            """,
            user_id,
        )
        coding = await conn.fetch(
            """
            SELECT id, challenge_id, language, status, passed_count, total_count, created_at
            FROM coding_submissions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25
            """,
            user_id,
        )
        return {
            "user": dict(user),
            "nexus_usage": [dict(r) for r in usage],
            "coding_submissions": [dict(r) for r in coding],
        }


@api_router.post("/admin/users/{user_id}/suspend")
async def admin_suspend_user(
    user_id: str, body: dict = Body(default={}), admin: dict = Depends(require_admin)
):
    reason = str(body.get("reason", "Suspended by admin")).strip() or "Suspended by admin"
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        updated = await conn.fetchrow(
            """
            UPDATE users
            SET "isActive" = false, "isLocked" = true, "lockReason" = $2, "lockedAt" = NOW(), "updatedAt" = NOW()
            WHERE id = $1
            RETURNING id, email
            """,
            user_id,
            reason,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="User not found")
        await _record_admin_audit(conn, admin["id"], "user.suspend", "user", user_id, {"reason": reason})

    # Cascade teardown in Nexus execution plane (best-effort so DB suspension always sticks).
    cascade = {}
    for key, method, path in [
        ("sessions", "DELETE", f"/api/v1/admin/sessions/by-user/{user_id}"),
        ("vpn", "DELETE", f"/api/v1/admin/vpn/{user_id}"),
    ]:
        try:
            cascade[key] = await _proxy_nexus_admin(method, path)
        except Exception as e:
            cascade[key] = {"error": str(e)}
    return {"user_id": user_id, "suspended": True, "reason": reason, "cascade": cascade}


@api_router.post("/admin/users/{user_id}/unsuspend")
async def admin_unsuspend_user(user_id: str, admin: dict = Depends(require_admin)):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        updated = await conn.fetchrow(
            """
            UPDATE users
            SET "isActive" = true, "isLocked" = false, "lockReason" = NULL, "lockedAt" = NULL, "updatedAt" = NOW()
            WHERE id = $1
            RETURNING id
            """,
            user_id,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="User not found")
        await _record_admin_audit(conn, admin["id"], "user.unsuspend", "user", user_id)
    return {"user_id": user_id, "suspended": False}


@api_router.patch("/admin/users/{user_id}/role")
async def admin_update_user_role(
    user_id: str, body: dict = Body(...), admin: dict = Depends(require_admin)
):
    target_role = str(body.get("role", "")).strip().upper()
    if target_role not in {"STUDENT", "ADMIN", "INSTRUCTOR", "CTF_USER"}:
        raise HTTPException(status_code=400, detail="role must be STUDENT, ADMIN, INSTRUCTOR, or CTF_USER")
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        role_row = await conn.fetchrow('SELECT id FROM "Role" WHERE type::text = $1 LIMIT 1', target_role)
        if not role_row:
            raise HTTPException(status_code=404, detail=f"Role {target_role} not found")
        updated = await conn.fetchrow(
            'UPDATE users SET "roleId" = $2, "updatedAt" = NOW() WHERE id = $1 RETURNING id',
            user_id,
            role_row["id"],
        )
        if not updated:
            raise HTTPException(status_code=404, detail="User not found")
        await _record_admin_audit(conn, admin["id"], "user.role.update", "user", user_id, {"role": target_role})
    return {"user_id": user_id, "role": target_role}


@api_router.post("/admin/users/{user_id}/reset-password")
async def admin_reset_user_password(user_id: str, admin: dict = Depends(require_admin)):
    import secrets
    temp_password = secrets.token_urlsafe(9)
    hashed = hash_password(temp_password)
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        updated = await conn.fetchrow(
            'UPDATE users SET password = $2, "updatedAt" = NOW() WHERE id = $1 RETURNING id, email',
            user_id,
            hashed,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="User not found")
        await _record_admin_audit(conn, admin["id"], "user.password.reset", "user", user_id)
    return {"user_id": user_id, "email": updated["email"], "temp_password": temp_password}


@api_router.patch("/admin/challenges/{challenge_id}/visibility")
async def admin_toggle_challenge_visibility(
    challenge_id: str, body: dict = Body(...), admin: dict = Depends(require_admin)
):
    published = bool(body.get("is_published", True))
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        updated = await conn.fetchrow(
            'UPDATE ctf_public_challenges SET "isPublished" = $2, "updatedAt" = NOW() WHERE id::text = $1 RETURNING id, title',
            challenge_id,
            published,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="Challenge not found")
        await _record_admin_audit(
            conn, admin["id"], "challenge.visibility", "challenge", str(updated["id"]), {"is_published": published}
        )
    return {"challenge_id": str(updated["id"]), "is_published": published}


@api_router.post("/admin/nexus/challenges/sync")
async def admin_sync_challenges_to_nexus(admin: dict = Depends(require_admin)):
    """Re-register all published Docker/Nexus challenges in nexus-engine Redis."""
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, title, "dockerImage" as docker_image
            FROM ctf_public_challenges
            WHERE "isPublished" = true AND "dockerImage" IS NOT NULL AND "dockerImage" <> ''
            """
        )
    synced, failed = [], []
    for r in rows:
        try:
            await _proxy_nexus_admin(
                "POST",
                "/api/v1/challenges",
                json_body={
                    "id": str(r["id"]),
                    "name": r["title"],
                    "image": r["docker_image"],
                },
            )
            synced.append(str(r["id"]))
        except Exception as e:
            failed.append({"id": str(r["id"]), "error": str(e)})
    async with pool.acquire() as conn:
        await _record_admin_audit(conn, admin["id"], "nexus.challenges.sync", "cluster", "all", {"synced": len(synced), "failed": len(failed)})
    return {"synced": len(synced), "failed": failed}


@api_router.get("/admin/event/freeze")
async def admin_get_event_freeze(admin: dict = Depends(require_admin)):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        return {"frozen": await _is_event_frozen(conn)}


@api_router.post("/admin/event/freeze")
async def admin_set_event_freeze(body: dict = Body(...), admin: dict = Depends(require_admin)):
    frozen = bool(body.get("frozen", True))
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        existing = await conn.fetchrow("SELECT id FROM admin_settings WHERE key = 'event_frozen'")
        if existing:
            await conn.execute(
                "UPDATE admin_settings SET value = $1, updated_at = NOW() WHERE key = 'event_frozen'",
                "true" if frozen else "false",
            )
        else:
            await conn.execute(
                "INSERT INTO admin_settings (id, key, value) VALUES ($1, 'event_frozen', $2)",
                str(uuid.uuid4()),
                "true" if frozen else "false",
            )
        await _record_admin_audit(conn, admin["id"], "event.freeze", "event", "global", {"frozen": frozen})
    try:
        await _proxy_nexus_admin("PUT", "/api/v1/admin/config", json_body={"spawns_paused": frozen})
    except Exception as e:
        logger.warning(f"Failed to toggle Nexus spawns_paused={frozen}: {e}")
    return {"frozen": frozen}


@api_router.get("/admin/judge0/health")
async def admin_judge0_health(admin: dict = Depends(require_admin)):
    judge0_url = os.environ.get("JUDGE0_URL", "http://127.0.0.1:2358")
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(f"{judge0_url}/about", timeout=5.0)
            return {"healthy": resp.status_code == 200, "url": judge0_url, "about": resp.json() if resp.status_code == 200 else {}}
    except Exception as e:
        return {"healthy": False, "url": judge0_url, "error": str(e)}


@api_router.get("/admin/audit-logs")
async def admin_get_audit_logs(
    action: str = "", limit: int = 100, admin: dict = Depends(require_admin)
):
    pool = await Database.get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT a.id, a."userId" as actor_id, u.email as actor_email, a.action,
                   a."entityType" as entity_type, a."entityId" as entity_id,
                   a.changes, a."createdAt" as created_at
            FROM audit_logs a
            LEFT JOIN users u ON a."userId" = u.id
            WHERE ($1 = '' OR a.action ILIKE '%' || $1 || '%')
            ORDER BY a."createdAt" DESC
            LIMIT $2
            """,
            action.strip(),
            min(max(limit, 1), 500),
        )
        return {"logs": [dict(r) for r in rows], "count": len(rows)}


# Include router and middleware
app.include_router(api_router)

# Security Middlewares (Note: Fast/Starlette executes middleware in reverse order of addition)
# Execution Order: CORS -> TrustedHost -> SecurityHeaders -> RateLimit -> AuditLog -> Router
app.add_middleware(AuditLogMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=os.environ.get("ALLOWED_HOSTS", "*").split(",")
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
