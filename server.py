"""Local HTTP server + SQLite REST API + Excel (openpyxl) support for PASTI JAKSEL."""

import asyncio
import base64
import calendar
import csv
from datetime import datetime, timedelta, timezone
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import mimetypes
import os
import re
import socket
import sqlite3
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, quote, urlparse

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

try:
    import edge_tts
    EDGE_TTS_AVAILABLE = True
except Exception:
    edge_tts = None
    EDGE_TTS_AVAILABLE = False

try:
    import requests as http_requests
except Exception:
    http_requests = None

try:
    from vercel.blob import BlobNotFoundError, sync as vercel_blob
    VERCEL_BLOB_AVAILABLE = True
except Exception:
    BlobNotFoundError = Exception
    vercel_blob = None
    VERCEL_BLOB_AVAILABLE = False

try:
    import psycopg
    from psycopg.errors import IntegrityError as PgIntegrityError
    from psycopg.rows import dict_row
    PSYCOPG_AVAILABLE = True
except Exception:
    psycopg = None
    PgIntegrityError = None
    dict_row = None
    PSYCOPG_AVAILABLE = False

DB_INTEGRITY_ERRORS = (sqlite3.IntegrityError, PgIntegrityError) if PgIntegrityError is not None else (sqlite3.IntegrityError,)

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
DATA_DIR = (
    os.environ.get("PASTI_DATA_DIR")
    or (os.path.join(tempfile.gettempdir(), "pasti_jaksel_data") if IS_VERCEL else os.path.join(ROOT_DIR, "data"))
)
DB_PATH = os.path.join(DATA_DIR, "pasti_jaksel.db")
TTS_CACHE_DIR = os.path.join(DATA_DIR, "tts_cache")

WIB_TZ = timezone(timedelta(hours=7))


def now_wib():
    """Return current naive datetime in Asia/Jakarta (UTC+7 / WIB)."""
    return datetime.now(WIB_TZ).replace(tzinfo=None)


DB_READY = False
BLOB_DB_PATHNAME = "db/pasti_jaksel.db"
BLOB_LAST_ETAG = None
_BLOB_PUSH_SUPPRESSED = 0


def get_postgres_url():
    return (os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL") or "").strip()


def is_postgres_enabled():
    url = get_postgres_url()
    return PSYCOPG_AVAILABLE and url.startswith(("postgres://", "postgresql://"))


def is_blob_persistence_enabled():
    if is_postgres_enabled():
        return False
    return VERCEL_BLOB_AVAILABLE and bool(os.environ.get("BLOB_READ_WRITE_TOKEN"))


def push_db_to_blob():
    """Atomically snapshot SQLite database and upload to Private Vercel Blob."""
    global BLOB_LAST_ETAG
    if _BLOB_PUSH_SUPPRESSED > 0 or not is_blob_persistence_enabled() or not os.path.exists(DB_PATH):
        return False
    with DB_LOCK:
        os.makedirs(DATA_DIR, exist_ok=True)
        tmp_fd, tmp_path = tempfile.mkstemp(suffix=".db", dir=DATA_DIR)
        os.close(tmp_fd)
        try:
            src_conn = sqlite3.connect(DB_PATH, check_same_thread=False)
            dst_conn = sqlite3.connect(tmp_path, check_same_thread=False)
            try:
                src_conn.backup(dst_conn)
            finally:
                dst_conn.close()
                src_conn.close()
            with open(tmp_path, "rb") as f:
                raw_bytes = f.read()
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

        uploaded = vercel_blob.put_blob(
            BLOB_DB_PATHNAME,
            raw_bytes,
            access="private",
            content_length=len(raw_bytes),
            content_type="application/octet-stream",
            add_random_suffix=False,
            allow_overwrite=True,
            cache_control_max_age=0,
        )
        new_etag = getattr(uploaded, "etag", None)
        if new_etag:
            BLOB_LAST_ETAG = new_etag
        return True


def pull_db_from_blob(force=False):
    """Sync local SQLite copy from Private Vercel Blob using ETag check."""
    global BLOB_LAST_ETAG, DB_READY, _BLOB_PUSH_SUPPRESSED
    if not is_blob_persistence_enabled():
        return False
    with DB_LOCK:
        os.makedirs(DATA_DIR, exist_ok=True)
        try:
            meta = vercel_blob.head_blob(BLOB_DB_PATHNAME)
        except BlobNotFoundError:
            _BLOB_PUSH_SUPPRESSED += 1
            try:
                init_db()
            finally:
                _BLOB_PUSH_SUPPRESSED -= 1
            push_db_to_blob()
            return True

        remote_etag = getattr(meta, "etag", None)
        if not force and DB_READY and remote_etag and remote_etag == BLOB_LAST_ETAG and os.path.exists(DB_PATH):
            return False

        res = vercel_blob.get_blob(BLOB_DB_PATHNAME, access="private")
        body = getattr(res, "body", b"")
        if body and len(body) > 100:
            tmp_path = DB_PATH + ".sync.tmp"
            with open(tmp_path, "wb") as f:
                f.write(body)
            os.replace(tmp_path, DB_PATH)

        _BLOB_PUSH_SUPPRESSED += 1
        try:
            init_db()
        finally:
            _BLOB_PUSH_SUPPRESSED -= 1
        BLOB_LAST_ETAG = remote_etag
        DB_READY = True
        return True


def commit_db(conn):
    """Commit database transaction and persist SQLite snapshot to Private Vercel Blob when Blob fallback is active."""
    conn.commit()
    if not is_postgres_enabled() and _BLOB_PUSH_SUPPRESSED == 0 and is_blob_persistence_enabled():
        push_db_to_blob()

AI_TTS_VOICES = [
    {"id": "id-ID-GadisNeural", "label": "Gadis (AI Wanita • Bahasa Indonesia)", "gender": "female"},
    {"id": "id-ID-ArdiNeural", "label": "Ardi (AI Pria • Bahasa Indonesia)", "gender": "male"},
]
ALLOWED_TTS_VOICE_IDS = {v["id"] for v in AI_TTS_VOICES}
DEFAULT_TTS_VOICE = "id-ID-GadisNeural"

DAYS_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
MONTHS_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]

DEFAULT_WA_BUSINESS_NAME = "WhatsApp Bisnis PST BPS Jakarta Selatan"
DEFAULT_WA_BUSINESS_PHONE = "08119203174"
DEFAULT_WA_VERIFY_TOKEN = "pasti-jaksel-wa-bot-2026"
DEFAULT_WA_REMINDER_TEMPLATE = (
    "Yth. Bapak/Ibu {nama_petugas},\n\n"
    "Pengingat Jadwal Piket PASTI JAKSEL (Pelayanan Statistik Terpadu BPS Kota Administrasi Jakarta Selatan):\n"
    "- Hari/Tanggal : {hari_piket}, {tanggal_piket}\n"
    "- Rekan Piket  : {rekan_piket}\n"
    "- Jam Layanan  : {jam_layanan}\n\n"
    "Mohon berkenan hadir tepat waktu di Loket 1 PST BPS Jakarta Selatan.\n"
    "Balas *HADIR* untuk konfirmasi kehadiran, *IZIN <alasan>* jika berhalangan, atau *JADWAL* untuk melihat jadwal piket Anda.\n\n"
    "Terima kasih.\n"
    "— {nama_bisnis} ({wa_bisnis})"
)

mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("video/webm", ".webm")

DB_LOCK = threading.RLock()
SERVER_PORT = 8080

DEFAULT_RUNNING_TEXT = (
    "Jam Pelayanan Operasional PST BPS Jakarta Selatan: Senin - Kamis 08.00 - 15.30 WIB, "
    "Jumat 08.00 - 16.00 WIB (Istirahat 12.00 - 13.00 WIB) • Antrian otomatis direset setiap hari pukul 17.00 WIB • "
    "Layanan Perpustakaan Digital, Konsultasi Statistik, dan Rekomendasi Kegiatan Statistik GRATIS & Bebas Pungutan."
)

DEFAULT_INDICATORS = [
    (1, "Kecepatan & Ketepatan Pelayanan", "Waktu tunggu dan penyelesaian layanan sesuai standar.", 1),
    (2, "Keramahan & Profesionalisme Petugas", "Sikap ramah, sopan, dan tanggap dalam melayani pengunjung.", 1),
    (3, "Kejelasan Informasi & Kualitas Data", "Data dan penjelasan statistik yang diberikan mudah dipahami dan akurat.", 1),
    (4, "Kenyamanan Sarana & Fasilitas PST", "Kebersihan, kenyamanan ruang tunggu, dan kelengkapan anjungan.", 1),
    (5, "Transparansi & Bebas Pungutan", "Seluruh layanan diberikan secara transparan dan bebas dari pungutan.", 1),
]

DEFAULT_USERS = [
    ("admin", "admin123", "Drs. Hendra Wijaya, M.Si.", "197504121998031001", "hendra.wijaya@bps.go.id", json.dumps(["admin"]), 1),
    ("operator1", "operator123", "Siti Rahmawati, S.ST.", "199208152014122001", "siti.rahmawati@bps.go.id", json.dumps(["operator"]), 1),
    ("operator2", "operator123", "Budi Santoso, S.ST.", "199103212014121002", "budi.santoso@bps.go.id", json.dumps(["operator"]), 1),
    ("supervisor", "bpsjaksel", "Rina Kusuma, M.Stat.", "198811042011012003", "rina.kusuma@bps.go.id", json.dumps(["admin", "operator"]), 1),
    ("petugas", "bpsjaksel", "Ahmad Fauzi, S.ST.", "199405192017011001", "ahmad.fauzi@bps.go.id", json.dumps(["admin", "operator"]), 1),
]

DEFAULT_OFFICERS = [
    ("Siti Rahmawati, S.ST.", "199208152014122001", "siti.rahmawati@bps.go.id", "Statistisi Ahli Pertama", "081211112201", json.dumps(["operator"])),
    ("Budi Santoso, S.ST.", "199103212014121002", "budi.santoso@bps.go.id", "Statistisi Ahli Muda", "081211112202", json.dumps(["operator"])),
    ("Rina Kusuma, M.Stat.", "198811042011012003", "rina.kusuma@bps.go.id", "Ketua Tim Diseminasi & Layanan", "081211112203", json.dumps(["admin", "operator"])),
    ("Ahmad Fauzi, S.ST.", "199405192017011001", "ahmad.fauzi@bps.go.id", "Pranata Komputer Ahli Pertama", "081211112204", json.dumps(["admin", "operator"])),
    ("Dewi Anggraini, S.Si.", "199509272019022001", "dewi.anggraini@bps.go.id", "Statistisi Ahli Pertama", "081211112205", json.dumps(["operator"])),
]

TINY_SIG_PNG = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAUCAYAAABz6F2kAAAAOklEQVR42u3OMQEAAAgDIJfc"
    "v2l5DQk0A67smZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dPXYBMY4CH3k6f1wAAAAASUVORK5CYII="
)


def get_lan_ip():
    """Detect primary LAN IPv4 address for mobile QR scanning."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        return ip or "127.0.0.1"
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


async def _generate_edge_tts_bytes(text, voice, rate):
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    out = bytearray()
    async for chunk in comm.stream():
        if chunk.get("type") == "audio":
            out.extend(chunk["data"])
    return bytes(out)


def synthesize_ai_tts_mp3(text, voice=DEFAULT_TTS_VOICE, rate="-4%"):
    """Synthesize Indonesian AI TTS audio as MP3 with atomic disk cache and fallback."""
    clean_text = " ".join(str(text or "").split())[:500]
    if not clean_text:
        raise ValueError("Teks panggilan suara wajib diisi.")

    used_voice = str(voice or DEFAULT_TTS_VOICE).strip()
    if used_voice not in ALLOWED_TTS_VOICE_IDS:
        used_voice = DEFAULT_TTS_VOICE

    used_rate = str(rate or "-4%").strip()
    if not re.match(r"^[+-]?\d{1,2}%$", used_rate):
        used_rate = "-4%"

    os.makedirs(TTS_CACHE_DIR, exist_ok=True)
    cache_key = hashlib.sha256(f"{used_voice}|{used_rate}|{clean_text}".encode("utf-8")).hexdigest()
    cache_path = os.path.join(TTS_CACHE_DIR, f"{cache_key}.mp3")

    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 200:
        with open(cache_path, "rb") as f:
            return f.read(), "edge-neural-ai", used_voice, True

    if EDGE_TTS_AVAILABLE:
        try:
            audio_bytes = asyncio.run(_generate_edge_tts_bytes(clean_text, used_voice, used_rate))
            if len(audio_bytes) > 200:
                tmp_path = cache_path + ".tmp"
                with open(tmp_path, "wb") as f:
                    f.write(audio_bytes)
                os.replace(tmp_path, cache_path)
                return audio_bytes, "edge-neural-ai", used_voice, False
        except Exception:
            pass

    if http_requests is not None:
        try:
            resp = http_requests.get(
                "https://translate.google.com/translate_tts",
                params={"ie": "UTF-8", "tl": "id", "client": "tw-ob", "q": clean_text[:200]},
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=6,
            )
            if resp.status_code == 200 and len(resp.content) > 200:
                tmp_path = cache_path + ".tmp"
                with open(tmp_path, "wb") as f:
                    f.write(resp.content)
                os.replace(tmp_path, cache_path)
                return resp.content, "google-tts-id", "id-ID-google", False
        except Exception:
            pass

    raise RuntimeError("Layanan suara AI sedang tidak dapat dijangkau.")


def normalize_wa_number(raw):
    digits = re.sub(r"\D", "", str(raw or ""))
    if not digits:
        return ""
    if digits.startswith("0"):
        return "62" + digits[1:]
    if digits.startswith("8"):
        return "62" + digits
    return digits


def format_date_id(date_str):
    try:
        dt = datetime.strptime(str(date_str)[:10], "%Y-%m-%d")
    except ValueError:
        dt = now_wib() + timedelta(days=1)
    day_name = DAYS_ID[dt.weekday()]
    date_label = f"{dt.day} {MONTHS_ID[dt.month - 1]} {dt.year}"
    if dt.weekday() == 4:
        hours = "08.00 - 16.00 WIB (Istirahat 12.00 - 13.00 WIB)"
    else:
        hours = "08.00 - 15.30 WIB (Istirahat 12.00 - 13.00 WIB)"
    return day_name, date_label, hours


def get_wa_config(conn):
    row = conn.execute("SELECT * FROM wa_reminder_config WHERE id = 1").fetchone()
    if row:
        return row_to_dict(row)
    return {
        "id": 1,
        "business_name": DEFAULT_WA_BUSINESS_NAME,
        "business_phone": DEFAULT_WA_BUSINESS_PHONE,
        "provider": "wa_web",
        "api_url": "",
        "phone_number_id": "",
        "api_token": "",
        "auto_send_enabled": 0,
        "auto_send_time": "16:00",
        "message_template": DEFAULT_WA_REMINDER_TEMPLATE,
        "updated_at": int(time.time() * 1000),
    }


def serialize_wa_config(cfg):
    tok = str(cfg.get("api_token") or "")
    return {
        "business_name": cfg.get("business_name") or DEFAULT_WA_BUSINESS_NAME,
        "business_phone": cfg.get("business_phone") or DEFAULT_WA_BUSINESS_PHONE,
        "business_phone_normalized": normalize_wa_number(cfg.get("business_phone") or DEFAULT_WA_BUSINESS_PHONE),
        "provider": cfg.get("provider") or "wa_web",
        "api_url": cfg.get("api_url") or "",
        "phone_number_id": cfg.get("phone_number_id") or "",
        "has_api_token": bool(tok),
        "api_token_masked": ("••••" + tok[-4:]) if len(tok) >= 4 else ("••••" if tok else ""),
        "auto_send_enabled": int(cfg.get("auto_send_enabled") or 0),
        "auto_send_time": cfg.get("auto_send_time") or "16:00",
        "followup_enabled": int(cfg.get("followup_enabled") if cfg.get("followup_enabled") is not None else 1),
        "followup_time": cfg.get("followup_time") or "19:00",
        "chatbot_enabled": int(cfg.get("chatbot_enabled") if cfg.get("chatbot_enabled") is not None else 1),
        "webhook_verify_token": cfg.get("webhook_verify_token") or DEFAULT_WA_VERIFY_TOKEN,
        "message_template": cfg.get("message_template") or DEFAULT_WA_REMINDER_TEMPLATE,
        "updated_at": cfg.get("updated_at") or 0,
    }


def render_wa_message(template, officer_name, duty_date, partner_name, cfg):
    day_name, date_label, hours = format_date_id(duty_date)
    tpl = str(template or DEFAULT_WA_REMINDER_TEMPLATE)
    return (
        tpl.replace("{nama_petugas}", str(officer_name or "-"))
        .replace("{hari_piket}", day_name)
        .replace("{tanggal_piket}", date_label)
        .replace("{rekan_piket}", str(partner_name or "Belum ditetapkan"))
        .replace("{jam_layanan}", hours)
        .replace("{wa_bisnis}", str(cfg.get("business_phone") or DEFAULT_WA_BUSINESS_PHONE))
        .replace("{nama_bisnis}", str(cfg.get("business_name") or DEFAULT_WA_BUSINESS_NAME))
    )


def build_wa_me_url(phone_digits, text):
    clean = normalize_wa_number(phone_digits)
    if not clean:
        return ""
    return f"https://wa.me/{clean}?text={quote(str(text or ''), safe='')}"


def dispatch_wa_api_message(cfg, to_phone, text):
    """Send message via Meta WhatsApp Business Cloud API or custom WA Business gateway."""
    provider = str(cfg.get("provider") or "wa_web").strip()
    token = str(cfg.get("api_token") or "").strip()
    phone_id = str(cfg.get("phone_number_id") or "").strip()
    api_url = str(cfg.get("api_url") or "").strip()
    target = normalize_wa_number(to_phone)
    if not target:
        return False, "Nomor WhatsApp petugas tujuan tidak valid."
    if http_requests is None:
        return False, "Modul HTTP 'requests' belum tersedia di server."
    if provider == "meta_cloud_api":
        if not phone_id or not token:
            return False, "Phone Number ID dan Access Token Meta WhatsApp Cloud API belum diisi."
        url = f"https://graph.facebook.com/v21.0/{phone_id}/messages"
        payload = {
            "messaging_product": "whatsapp",
            "to": target,
            "type": "text",
            "text": {"body": text},
        }
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        try:
            resp = http_requests.post(url, json=payload, headers=headers, timeout=12)
            if 200 <= resp.status_code < 300:
                return True, f"Terkirim via Meta Cloud API (HTTP {resp.status_code})."
            return False, f"Gagal Meta API (HTTP {resp.status_code}): {resp.text[:160]}"
        except Exception as exc:
            return False, f"Gagal menghubungi Meta Cloud API: {exc}"
    if provider == "custom_gateway":
        if not api_url or not token:
            return False, "URL Endpoint Gateway dan API Token belum diisi."
        payload = {
            "target": target,
            "phone": target,
            "sender": normalize_wa_number(cfg.get("business_phone") or ""),
            "message": text,
        }
        headers = {
            "Authorization": token,
            "Content-Type": "application/json",
        }
        try:
            resp = http_requests.post(api_url, json=payload, headers=headers, timeout=12)
            if 200 <= resp.status_code < 300:
                return True, f"Terkirim via Gateway WA Bisnis (HTTP {resp.status_code})."
            return False, f"Gagal Gateway (HTTP {resp.status_code}): {resp.text[:160]}"
        except Exception as exc:
            return False, f"Gagal menghubungi Gateway WA Bisnis: {exc}"
    return False, "Provider masih diset ke WhatsApp Web/Desktop. Ubah ke API untuk kirim otomatis server."


def get_officers_for_reminder_date(conn, date_str, cfg):
    row = conn.execute(
        """
        SELECT ds.duty_date, ds.officer1_id, ds.officer2_id,
               o1.id AS o1_id, o1.full_name AS o1_name, o1.nip AS o1_nip, o1.position AS o1_position,
               o1.whatsapp AS o1_wa, o1.photo_data AS o1_photo,
               o2.id AS o2_id, o2.full_name AS o2_name, o2.nip AS o2_nip, o2.position AS o2_position,
               o2.whatsapp AS o2_wa, o2.photo_data AS o2_photo
        FROM duty_schedules ds
        LEFT JOIN officers o1 ON ds.officer1_id = o1.id
        LEFT JOIN officers o2 ON ds.officer2_id = o2.id
        WHERE ds.duty_date = ?
        """,
        (date_str,),
    ).fetchone()
    if not row:
        return []

    slots = []
    if row["o1_id"] and row["o1_name"]:
        slots.append((1, row["o1_id"], row["o1_name"], row["o1_nip"] or "", row["o1_position"] or "", row["o1_wa"] or "", row["o1_photo"] or "", row["o2_name"] or "Belum ditetapkan"))
    if row["o2_id"] and row["o2_name"]:
        slots.append((2, row["o2_id"], row["o2_name"], row["o2_nip"] or "", row["o2_position"] or "", row["o2_wa"] or "", row["o2_photo"] or "", row["o1_name"] or "Belum ditetapkan"))

    items = []
    for slot_no, oid, name, nip, pos, wa, photo, partner in slots:
        last_log = conn.execute(
            """
            SELECT status, channel, created_at
            FROM wa_reminder_logs
            WHERE duty_date = ? AND officer_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT 1
            """,
            (date_str, oid),
        ).fetchone()
        conf_row = conn.execute(
            """
            SELECT status, note, source, updated_at
            FROM duty_confirmations
            WHERE duty_date = ? AND officer_id = ?
            """,
            (date_str, oid),
        ).fetchone()
        msg = render_wa_message(cfg.get("message_template"), name, date_str, partner, cfg)
        wa_norm = normalize_wa_number(wa)
        items.append(
            {
                "slot": slot_no,
                "officer_id": oid,
                "full_name": name,
                "nip": nip,
                "position": pos,
                "whatsapp": wa,
                "whatsapp_normalized": wa_norm,
                "photo_data": photo,
                "partner_name": partner,
                "message_preview": msg,
                "wa_url": build_wa_me_url(wa_norm, msg),
                "reminded": bool(
                    last_log and last_log["status"] in ("Terkirim", "Dibuka di WA Bisnis", "Terkirim (Simulasi Bot Web)")
                ),
                "last_status": last_log["status"] if last_log else "Belum Diingatkan",
                "last_channel": last_log["channel"] if last_log else "",
                "last_sent_at": last_log["created_at"] if last_log else 0,
                "confirmation_status": conf_row["status"] if conf_row else "Menunggu Konfirmasi",
                "confirmation_note": (conf_row["note"] or "") if conf_row else "",
                "confirmation_source": (conf_row["source"] or "") if conf_row else "",
                "confirmation_updated_at": (conf_row["updated_at"] or 0) if conf_row else 0,
            }
        )
    return items


def ensure_wa_config_columns(cur):
    cols = {row["name"] for row in cur.execute("PRAGMA table_info(wa_reminder_config)").fetchall()}
    if "webhook_verify_token" not in cols:
        cur.execute(
            "ALTER TABLE wa_reminder_config ADD COLUMN webhook_verify_token TEXT NOT NULL DEFAULT 'pasti-jaksel-wa-bot-2026'"
        )
    if "followup_enabled" not in cols:
        cur.execute("ALTER TABLE wa_reminder_config ADD COLUMN followup_enabled INTEGER NOT NULL DEFAULT 1")
    if "followup_time" not in cols:
        cur.execute("ALTER TABLE wa_reminder_config ADD COLUMN followup_time TEXT NOT NULL DEFAULT '19:00'")
    if "chatbot_enabled" not in cols:
        cur.execute("ALTER TABLE wa_reminder_config ADD COLUMN chatbot_enabled INTEGER NOT NULL DEFAULT 1")


def find_officer_by_phone(conn, raw_phone):
    norm = normalize_wa_number(raw_phone)
    if not norm:
        return None
    rows = conn.execute("SELECT * FROM officers WHERE active = 1 ORDER BY id ASC").fetchall()
    for r in rows:
        if normalize_wa_number(r["whatsapp"]) == norm:
            return officer_to_dict(r)
    return None


def find_next_duty_for_officer(conn, officer_id, preferred_date=""):
    if not officer_id:
        return None
    if preferred_date:
        row = conn.execute(
            """
            SELECT ds.duty_date, ds.officer1_id, ds.officer2_id,
                   o1.full_name AS o1_name, o2.full_name AS o2_name
            FROM duty_schedules ds
            LEFT JOIN officers o1 ON ds.officer1_id = o1.id
            LEFT JOIN officers o2 ON ds.officer2_id = o2.id
            WHERE ds.duty_date = ? AND (ds.officer1_id = ? OR ds.officer2_id = ?)
            """,
            (preferred_date, officer_id, officer_id),
        ).fetchone()
        if row:
            return row_to_dict(row)
    tomorrow_str = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
    today_str = now_wib().strftime("%Y-%m-%d")
    for candidate in (tomorrow_str,):
        row = conn.execute(
            """
            SELECT ds.duty_date, ds.officer1_id, ds.officer2_id,
                   o1.full_name AS o1_name, o2.full_name AS o2_name
            FROM duty_schedules ds
            LEFT JOIN officers o1 ON ds.officer1_id = o1.id
            LEFT JOIN officers o2 ON ds.officer2_id = o2.id
            WHERE ds.duty_date = ? AND (ds.officer1_id = ? OR ds.officer2_id = ?)
            """,
            (candidate, officer_id, officer_id),
        ).fetchone()
        if row:
            return row_to_dict(row)
    row = conn.execute(
        """
        SELECT ds.duty_date, ds.officer1_id, ds.officer2_id,
               o1.full_name AS o1_name, o2.full_name AS o2_name
        FROM duty_schedules ds
        LEFT JOIN officers o1 ON ds.officer1_id = o1.id
        LEFT JOIN officers o2 ON ds.officer2_id = o2.id
        WHERE ds.duty_date >= ? AND (ds.officer1_id = ? OR ds.officer2_id = ?)
        ORDER BY ds.duty_date ASC
        LIMIT 1
        """,
        (today_str, officer_id, officer_id),
    ).fetchone()
    return row_to_dict(row) if row else None


def extract_webhook_message(payload):
    """Extract (phone, text, channel) from Meta Cloud API, custom gateway (Fonnte/Wablas), or simulator."""
    if not isinstance(payload, dict):
        return "", "", "unknown"
    # Meta WhatsApp Business Cloud API format
    if "entry" in payload and isinstance(payload.get("entry"), list):
        try:
            change = payload["entry"][0]["changes"][0]["value"]
            msgs = change.get("messages") or []
            if msgs:
                m = msgs[0]
                phone = str(m.get("from") or "").strip()
                text = ""
                if m.get("type") == "text":
                    text = str((m.get("text") or {}).get("body") or "").strip()
                elif m.get("type") == "interactive":
                    inter = m.get("interactive") or {}
                    text = str(
                        (inter.get("button_reply") or {}).get("title")
                        or (inter.get("list_reply") or {}).get("title")
                        or ""
                    ).strip()
                elif m.get("type") == "button":
                    text = str((m.get("button") or {}).get("text") or "").strip()
                return phone, text, "meta_webhook"
        except Exception:
            pass
    # Simulator / Fonnte / Wablas / Custom gateway format
    phone = str(payload.get("sender") or payload.get("phone") or payload.get("from") or "").strip()
    text = str(payload.get("message") or payload.get("text") or payload.get("body") or "").strip()
    channel = "simulator" if payload.get("simulate") else "gateway_webhook"
    return phone, text, channel


def process_wa_chatbot_inbound(conn, from_phone, text, channel="webhook", duty_date_hint="", auto_dispatch_reply=True):
    cfg = get_wa_config(conn)
    clean_text = str(text or "").strip()
    low = clean_text.lower()
    norm_phone = normalize_wa_number(from_phone)
    now_ms = int(time.time() * 1000)

    officer = find_officer_by_phone(conn, from_phone)
    off_id = officer["id"] if officer else None
    off_name = officer["full_name"] if officer else f"Nomor {from_phone}"
    duty_row = find_next_duty_for_officer(conn, off_id, duty_date_hint) if off_id else None
    duty_date = duty_row["duty_date"] if duty_row else (duty_date_hint or (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d"))

    # Parse intent
    intent = "menu"
    conf_status = ""
    conf_note = ""
    reply_text = ""

    if re.match(r"^(hadir|siap|ok|oke|ya|konfirmasi|1)\b", low):
        intent = "confirm_hadir"
        if officer and duty_row:
            partner = duty_row["o2_name"] if duty_row["officer1_id"] == off_id else duty_row["o1_name"]
            day_name, date_label, hours = format_date_id(duty_date)
            conf_status = "Terkonfirmasi Hadir"
            conf_note = "Konfirmasi via WA Chatbot"
            conn.execute(
                """
                INSERT INTO duty_confirmations (duty_date, officer_id, status, note, source, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(duty_date, officer_id) DO UPDATE SET
                    status = excluded.status,
                    note = excluded.note,
                    source = excluded.source,
                    updated_at = excluded.updated_at
                """,
                (duty_date, off_id, conf_status, conf_note, channel, now_ms),
            )
            reply_text = (
                f"✅ Terima kasih, {off_name}.\n"
                f"Kehadiran Anda telah *TERKONFIRMASI HADIR* di sistem PASTI JAKSEL:\n"
                f"- Jadwal: {day_name}, {date_label}\n"
                f"- Rekan Piket: {partner or 'Belum ditetapkan'}\n"
                f"- Jam Layanan: {hours}\n\n"
                f"Sampai jumpa di Loket 1 PST BPS Jakarta Selatan!"
            )
        elif officer:
            reply_text = (
                f"Halo {off_name}, saat ini belum ada jadwal piket mendatang yang tercatat atas nama Anda. "
                f"Silakan ketik *JADWAL* atau hubungi Admin."
            )
        else:
            reply_text = "Nomor Anda belum terdaftar sebagai petugas piket PASTI JAKSEL. Silakan hubungi Admin."

    elif re.match(r"^(izin|ijin|berhalangan|ganti|tidak bisa|absen|sakit|2)\b", low):
        intent = "confirm_izin"
        reason = re.sub(r"^(izin|ijin|berhalangan|ganti|tidak bisa|absen|sakit|2)\s*[:\-]?\s*", "", clean_text, flags=re.IGNORECASE).strip()
        if not reason:
            reason = "Berhalangan hadir - perlu petugas pengganti"
        if officer and duty_row:
            day_name, date_label, _ = format_date_id(duty_date)
            conf_status = "Berhalangan"
            conf_note = reason
            conn.execute(
                """
                INSERT INTO duty_confirmations (duty_date, officer_id, status, note, source, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(duty_date, officer_id) DO UPDATE SET
                    status = excluded.status,
                    note = excluded.note,
                    source = excluded.source,
                    updated_at = excluded.updated_at
                """,
                (duty_date, off_id, conf_status, conf_note, channel, now_ms),
            )
            reply_text = (
                f"⚠️ Baik, {off_name}.\n"
                f"Status piket Anda untuk {day_name}, {date_label} dicatat sebagai *BERHALANGAN*.\n"
                f"Alasan: {reason}\n\n"
                f"Notifikasi telah dikirim ke Dashboard Admin PASTI JAKSEL agar segera ditetapkan petugas pengganti. Terima kasih."
            )
        else:
            reply_text = "Nomor Anda belum memiliki jadwal piket mendatang yang aktif untuk diajukan izin."

    elif re.match(r"^(jadwal|piket|besok|3)\b", low):
        intent = "check_schedule"
        if officer:
            today_str = now_wib().strftime("%Y-%m-%d")
            upcoming = conn.execute(
                """
                SELECT ds.duty_date, o1.full_name AS o1_name, o2.full_name AS o2_name,
                       ds.officer1_id, ds.officer2_id
                FROM duty_schedules ds
                LEFT JOIN officers o1 ON ds.officer1_id = o1.id
                LEFT JOIN officers o2 ON ds.officer2_id = o2.id
                WHERE ds.duty_date >= ? AND (ds.officer1_id = ? OR ds.officer2_id = ?)
                ORDER BY ds.duty_date ASC
                LIMIT 5
                """,
                (today_str, off_id, off_id),
            ).fetchall()
            if upcoming:
                lines = [f"📅 *Jadwal Piket Mendatang — {off_name}:*"]
                for u in upcoming:
                    dn, dl, _ = format_date_id(u["duty_date"])
                    partner = u["o2_name"] if u["officer1_id"] == off_id else u["o1_name"]
                    lines.append(f"• {dn}, {dl} (rekan: {partner or '-'})")
                lines.append("\nBalas *HADIR* atau *IZIN <alasan>* untuk konfirmasi jadwal terdekat.")
                reply_text = "\n".join(lines)
            else:
                reply_text = f"Halo {off_name}, belum ada jadwal piket mendatang untuk Anda pada sistem PASTI JAKSEL."
        else:
            tomorrow_str = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            sched = get_schedule_for_date(conn, tomorrow_str)
            dn, dl, hours = format_date_id(tomorrow_str)
            names = [n for n in (sched.get("officer1_name"), sched.get("officer2_name")) if n]
            reply_text = (
                f"📅 *Petugas Piket Besok ({dn}, {dl}):*\n"
                f"{' & '.join(names) if names else 'Belum ditetapkan'}\n"
                f"Jam layanan: {hours}"
            )

    elif re.match(r"^(hari ini|antrian|status|4)\b", low):
        intent = "live_status"
        row_st = conn.execute("SELECT value FROM app_state WHERE key = 'queue_state'").fetchone()
        st_obj = json.loads(row_st["value"]) if row_st else build_default_state_dict()
        queue = st_obj.get("queue") or []
        cur_id = st_obj.get("currentTicketId")
        cur_code = next((t.get("code") for t in queue if t.get("id") == cur_id), "---")
        wait_a = sum(1 for t in queue if t.get("status") == "waiting" and t.get("service") == "A")
        wait_b = sum(1 for t in queue if t.get("status") == "waiting" and t.get("service") == "B")
        wait_c = sum(1 for t in queue if t.get("status") == "waiting" and t.get("service") == "C")
        reply_text = (
            f"📊 *Status Live PASTI JAKSEL Hari Ini:*\n"
            f"- Petugas: {st_obj.get('officerName') or '-'}\n"
            f"- Dilayani Loket 1: *{cur_code}*\n"
            f"- Menunggu: {wait_a + wait_b + wait_c} (A:{wait_a}, B:{wait_b}, C:{wait_c})"
        )

    else:
        intent = "menu"
        reply_text = (
            "🤖 *Chatbot Pengingat Piket PASTI JAKSEL*\n"
            "Perintah yang tersedia:\n"
            "1️⃣ *HADIR* — Konfirmasi siap bertugas\n"
            "2️⃣ *IZIN <alasan>* — Laporkan berhalangan hadir\n"
            "3️⃣ *JADWAL* — Lihat jadwal piket Anda\n"
            "4️⃣ *HARI INI* — Cek status live antrian & petugas"
        )

    # Save inbound & outbound chat logs
    conn.execute(
        """
        INSERT INTO wa_chatbot_messages (direction, phone, officer_id, officer_name, duty_date, intent, message_text, channel, created_at)
        VALUES ('in', ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (norm_phone or str(from_phone), off_id, off_name, duty_date, intent, clean_text, channel, now_ms),
    )
    conn.execute(
        """
        INSERT INTO wa_chatbot_messages (direction, phone, officer_id, officer_name, duty_date, intent, message_text, channel, created_at)
        VALUES ('out', ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (norm_phone or str(from_phone), off_id, off_name, duty_date, intent, reply_text, channel, now_ms + 1),
    )
    commit_db(conn)

    dispatched = False
    if (
        auto_dispatch_reply
        and channel != "simulator"
        and cfg.get("provider") in ("meta_cloud_api", "custom_gateway")
        and str(cfg.get("api_token") or "").strip()
    ):
        dispatched, _ = dispatch_wa_api_message(cfg, from_phone, reply_text)

    return {
        "ok": True,
        "intent": intent,
        "officer_id": off_id,
        "officer_name": off_name,
        "duty_date": duty_date,
        "confirmation_status": conf_status,
        "confirmation_note": conf_note,
        "reply_text": reply_text,
        "dispatched": dispatched,
    }


def run_wa_chatbot_automation(conn, force=False, target_date=None, allow_simulate=False, stage="auto"):
    """Run H-1 main reminder and unconfirmed follow-up stages automatically or on demand."""
    cfg = get_wa_config(conn)
    if not force and int(cfg.get("chatbot_enabled") if cfg.get("chatbot_enabled") is not None else 1) != 1:
        return []

    now = now_wib()
    hhmm = now.strftime("%H:%M")
    duty_date = target_date or (now + timedelta(days=1)).strftime("%Y-%m-%d")
    officers = get_officers_for_reminder_date(conn, duty_date, cfg)
    if not officers:
        return []

    is_api_ready = (
        cfg.get("provider") in ("meta_cloud_api", "custom_gateway")
        and bool(str(cfg.get("api_token") or "").strip())
    )
    if not is_api_ready and not allow_simulate:
        return []

    auto_time = str(cfg.get("auto_send_time") or "16:00").strip()
    followup_time = str(cfg.get("followup_time") or "19:00").strip()

    do_h1 = (stage in ("auto", "h1")) and (force or (int(cfg.get("auto_send_enabled") or 0) == 1 and hhmm >= auto_time))
    do_followup = (stage in ("auto", "followup")) and (force and stage == "followup" or (not force and int(cfg.get("followup_enabled") or 0) == 1 and hhmm >= followup_time))

    results = []
    now_ms = int(time.time() * 1000)
    sender_phone = cfg.get("business_phone") or DEFAULT_WA_BUSINESS_PHONE
    changed = False

    def _send_and_log(off, msg_text, intent_tag, channel_lbl):
        nonlocal changed
        if is_api_ready:
            ok, detail = dispatch_wa_api_message(cfg, off["whatsapp"], msg_text)
            status_lbl = "Terkirim" if ok else "Gagal"
        else:
            ok = True
            status_lbl = "Terkirim (Simulasi Bot Web)"
            detail = "Tercatat oleh automasi WA Chatbot (mode WA Web/Simulasi)."
        conn.execute(
            """
            INSERT INTO wa_reminder_logs
            (duty_date, officer_id, officer_name, officer_whatsapp, sender_whatsapp, channel, status, detail, message_text, sent_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Automasi WA Chatbot', ?)
            """,
            (duty_date, off["officer_id"], off["full_name"], off["whatsapp"], sender_phone, channel_lbl, status_lbl, detail, msg_text, now_ms),
        )
        conn.execute(
            """
            INSERT INTO wa_chatbot_messages (direction, phone, officer_id, officer_name, duty_date, intent, message_text, channel, created_at)
            VALUES ('out', ?, ?, ?, ?, ?, ?, 'wa_automation', ?)
            """,
            (off["whatsapp_normalized"] or off["whatsapp"], off["officer_id"], off["full_name"], duty_date, intent_tag, msg_text, now_ms),
        )
        changed = True
        results.append(
            {
                "officer_id": off["officer_id"],
                "full_name": off["full_name"],
                "stage": intent_tag,
                "status": status_lbl,
                "detail": detail,
                "ok": ok,
                "wa_url": build_wa_me_url(off["whatsapp_normalized"], msg_text),
            }
        )

    if do_h1:
        for off in officers:
            if not force:
                exists = conn.execute(
                    "SELECT 1 FROM wa_chatbot_messages WHERE duty_date = ? AND officer_id = ? AND intent = 'auto_reminder_h1' LIMIT 1",
                    (duty_date, off["officer_id"]),
                ).fetchone()
                if exists:
                    continue
            _send_and_log(off, off["message_preview"], "auto_reminder_h1", "Automasi WA Chatbot (H-1)")

    if do_followup:
        dn, dl, _ = format_date_id(duty_date)
        for off in officers:
            if off["confirmation_status"] != "Menunggu Konfirmasi":
                continue
            if not force:
                exists_fu = conn.execute(
                    "SELECT 1 FROM wa_chatbot_messages WHERE duty_date = ? AND officer_id = ? AND intent = 'auto_followup' LIMIT 1",
                    (duty_date, off["officer_id"]),
                ).fetchone()
                if exists_fu:
                    continue
            fu_msg = (
                f"🔔 *Follow-up Pengingat Piket PASTI JAKSEL*\n"
                f"Yth. {off['full_name']}, kami belum menerima konfirmasi kehadiran piket Anda untuk *{dn}, {dl}*.\n"
                f"Mohon balas *HADIR* jika siap bertugas atau *IZIN <alasan>* jika berhalangan agar Admin dapat menyiapkan pengganti.\n"
                f"— {cfg.get('business_name') or DEFAULT_WA_BUSINESS_NAME} ({sender_phone})"
            )
            _send_and_log(off, fu_msg, "auto_followup", "Automasi Follow-up WA Bot")

    if changed:
        commit_db(conn)
    return results


def run_auto_wa_reminder_check(conn):
    run_wa_chatbot_automation(conn, force=False, allow_simulate=False, stage="auto")


def compute_monthly_best_officers(conn, month_str):
    try:
        year_num, month_num = [int(x) for x in str(month_str or "").split("-")[:2]]
        if not (1 <= month_num <= 12):
            raise ValueError()
    except Exception:
        now = now_wib()
        year_num, month_num = now.year, now.month
    clean_month = f"{year_num:04d}-{month_num:02d}"
    month_label = f"{MONTHS_ID[month_num - 1]} {year_num}"
    days_in_month = calendar.monthrange(year_num, month_num)[1]
    start_ms = int(datetime(year_num, month_num, 1, 0, 0, 0).timestamp() * 1000)
    end_ms = int(datetime(year_num, month_num, days_in_month, 23, 59, 59, 999000).timestamp() * 1000)

    officer_rows = conn.execute(
        "SELECT id, full_name, nip, position, whatsapp, photo_data FROM officers WHERE active = 1 ORDER BY id ASC"
    ).fetchall()
    by_id = {}
    name_to_key = {}
    stats = {}

    for r in officer_rows:
        oid = r["id"]
        key = f"id:{oid}"
        by_id[oid] = key
        name_to_key[r["full_name"].strip().lower()] = key
        stats[key] = {
            "officer_id": oid,
            "full_name": r["full_name"],
            "nip": r["nip"] or "-",
            "position": r["position"] or "Petugas PST",
            "whatsapp": r["whatsapp"] or "",
            "photo_data": r["photo_data"] or "",
            "duty_days": 0,
            "rating_count": 0,
            "score_sum": 0.0,
            "five_star_count": 0,
        }

    sched_rows = conn.execute(
        "SELECT officer1_id, officer2_id FROM duty_schedules WHERE duty_date LIKE ?",
        (clean_month + "%",),
    ).fetchall()
    for sr in sched_rows:
        for oid in (sr["officer1_id"], sr["officer2_id"]):
            if oid and oid in by_id:
                stats[by_id[oid]]["duty_days"] += 1

    rating_rows = conn.execute(
        "SELECT officer_name, average_score FROM service_ratings WHERE created_at >= ? AND created_at <= ?",
        (start_ms, end_ms),
    ).fetchall()

    total_ratings = len(rating_rows)
    global_sum = 0.0
    for rr in rating_rows:
        avg_val = float(rr["average_score"] or 0.0)
        global_sum += avg_val
        raw_officers = str(rr["officer_name"] or "").strip()
        if not raw_officers:
            continue
        names = [part.strip() for part in raw_officers.split("&") if part.strip()]
        seen_keys = set()
        for nm in names:
            low = nm.lower()
            if low in name_to_key:
                key = name_to_key[low]
            else:
                key = f"name:{low}"
                name_to_key[low] = key
                stats[key] = {
                    "officer_id": None,
                    "full_name": nm,
                    "nip": "-",
                    "position": "Petugas PST",
                    "whatsapp": "",
                    "photo_data": "",
                    "duty_days": 0,
                    "rating_count": 0,
                    "score_sum": 0.0,
                    "five_star_count": 0,
                }
            if key in seen_keys:
                continue
            seen_keys.add(key)
            stats[key]["rating_count"] += 1
            stats[key]["score_sum"] += avg_val
            if avg_val >= 4.99:
                stats[key]["five_star_count"] += 1

    global_avg = round(global_sum / total_ratings, 2) if total_ratings > 0 else 0.0
    prior_m = 2.0

    rankings = []
    for item in stats.values():
        rc = item["rating_count"]
        avg_score = round(item["score_sum"] / rc, 2) if rc > 0 else 0.0
        sat_pct = round((avg_score / 5.0) * 100.0, 1) if rc > 0 else 0.0
        weighted = round((avg_score * rc + global_avg * prior_m) / (rc + prior_m), 2) if rc > 0 else 0.0
        if rc == 0:
            predicate = "Belum Dinilai"
        elif avg_score >= 4.5:
            predicate = "Sangat Baik"
        elif avg_score >= 4.0:
            predicate = "Baik"
        elif avg_score >= 3.0:
            predicate = "Cukup"
        else:
            predicate = "Perlu Pembinaan"

        rankings.append(
            {
                "officer_id": item["officer_id"],
                "full_name": item["full_name"],
                "nip": item["nip"],
                "position": item["position"],
                "photo_data": item["photo_data"],
                "duty_days": item["duty_days"],
                "rating_count": rc,
                "five_star_count": item["five_star_count"],
                "avg_score": avg_score,
                "satisfaction_pct": sat_pct,
                "weighted_score": weighted,
                "predicate": predicate,
            }
        )

    rankings.sort(
        key=lambda x: (
            1 if x["rating_count"] > 0 else 0,
            x["weighted_score"],
            x["avg_score"],
            x["rating_count"],
            x["duty_days"],
        ),
        reverse=True,
    )
    rank_no = 1
    rated_officers = 0
    for r_item in rankings:
        if r_item["rating_count"] > 0:
            r_item["rank"] = rank_no
            rank_no += 1
            rated_officers += 1
        else:
            r_item["rank"] = None

    best_officer = rankings[0] if rankings and rankings[0]["rating_count"] > 0 else None
    return {
        "month": clean_month,
        "monthLabel": month_label,
        "summary": {
            "totalRatings": total_ratings,
            "avgScore": global_avg,
            "ratedOfficers": rated_officers,
            "totalOfficers": len(rankings),
            "bestOfficer": {
                "full_name": best_officer["full_name"],
                "position": best_officer["position"],
                "avg_score": best_officer["avg_score"],
                "weighted_score": best_officer["weighted_score"],
                "rating_count": best_officer["rating_count"],
                "photo_data": best_officer["photo_data"],
            }
            if best_officer
            else None,
        },
        "rankings": rankings,
    }


def get_queue_cycle_key(dt=None):
    """Return daily cycle key switching at 17:00 local time."""
    now = dt or now_wib()
    if now.hour >= 17:
        return now.strftime("%Y-%m-%d") + "_1700"
    prev = now - timedelta(days=1)
    return prev.strftime("%Y-%m-%d") + "_1700"


PG_ID_TABLES = {
    "guestbook",
    "rating_indicators",
    "service_ratings",
    "queue_history",
    "users",
    "officers",
    "duty_replacements",
    "wa_reminder_logs",
    "wa_chatbot_messages",
}


def translate_sql_for_pg(sql, has_params=True):
    """Translate SQLite-style SQL queries into PostgreSQL-compatible SQL."""
    s = str(sql or "").strip()
    pragma_match = re.match(r"^PRAGMA\s+table_info\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*;?$", s, flags=re.IGNORECASE)
    if pragma_match:
        tbl = pragma_match.group(1).lower()
        return (
            "SELECT column_name AS name FROM information_schema.columns "
            f"WHERE table_schema = 'public' AND table_name = '{tbl}'"
        )

    if re.match(r"(?is)^INSERT\s+OR\s+IGNORE\s+INTO\b", s):
        s = re.sub(r"(?is)^INSERT\s+OR\s+IGNORE\s+INTO\b", "INSERT INTO", s, count=1)
        if not re.search(r"(?is)\bON\s+CONFLICT\b", s):
            s = s.rstrip().rstrip(";") + " ON CONFLICT DO NOTHING"

    out = []
    in_single = False
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch == "'":
            out.append(ch)
            if in_single and i + 1 < n and s[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_single = not in_single
        elif ch == "%" and has_params:
            out.append("%%")
        elif ch == "?" and not in_single:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class PgCompatCursor:
    """Thin cursor wrapper aligning psycopg3 cursor behavior with sqlite3."""

    def __init__(self, raw_cur):
        self._cur = raw_cur
        self.lastrowid = None
        self.rowcount = -1

    def execute(self, sql, params=None):
        pg_sql = translate_sql_for_pg(sql, has_params=(params is not None))
        insert_match = re.match(r"(?is)^\s*INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)\b", pg_sql)
        wants_returning = (
            insert_match is not None
            and insert_match.group(1).lower() in PG_ID_TABLES
            and not re.search(r"(?is)\bON\s+CONFLICT\b", pg_sql)
            and not re.search(r"(?is)\bRETURNING\b", pg_sql)
        )
        if wants_returning:
            pg_sql = pg_sql.rstrip().rstrip(";") + " RETURNING id"
            if params is None:
                self._cur.execute(pg_sql)
            else:
                self._cur.execute(pg_sql, params)
            row = self._cur.fetchone()
            self.lastrowid = row["id"] if row else None
            self.rowcount = self._cur.rowcount
        else:
            if params is None:
                self._cur.execute(pg_sql)
            else:
                self._cur.execute(pg_sql, params)
            self.lastrowid = None
            self.rowcount = self._cur.rowcount
        return self

    def executemany(self, sql, seq_of_params):
        pg_sql = translate_sql_for_pg(sql, has_params=True)
        self._cur.executemany(pg_sql, seq_of_params)
        self.lastrowid = None
        self.rowcount = self._cur.rowcount
        return self

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()

    def close(self):
        return self._cur.close()


class PgCompatConn:
    """Thin connection wrapper aligning psycopg3 connection behavior with sqlite3."""

    def __init__(self, raw_conn):
        self._conn = raw_conn

    def cursor(self):
        return PgCompatCursor(self._conn.cursor())

    def execute(self, sql, params=None):
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self):
        return self._conn.commit()

    def rollback(self):
        return self._conn.rollback()

    def close(self):
        return self._conn.close()


def get_db_connection():
    if is_postgres_enabled():
        return PgCompatConn(
            psycopg.connect(
                get_postgres_url(),
                row_factory=dict_row,
                prepare_threshold=None,
                connect_timeout=10,
            )
        )
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def row_to_dict(row):
    return {k: row[k] for k in row.keys()} if row is not None else None


def ensure_guestbook_columns(cur):
    cols = {row["name"] for row in cur.execute("PRAGMA table_info(guestbook)").fetchall()}
    if "gender" not in cols:
        cur.execute("ALTER TABLE guestbook ADD COLUMN gender TEXT DEFAULT ''")
    if "age" not in cols:
        cur.execute("ALTER TABLE guestbook ADD COLUMN age INTEGER DEFAULT NULL")
    if "occupation" not in cols:
        cur.execute("ALTER TABLE guestbook ADD COLUMN occupation TEXT DEFAULT ''")


def ensure_officer_columns(cur):
    cols = {row["name"] for row in cur.execute("PRAGMA table_info(officers)").fetchall()}
    if "roles_json" not in cols:
        cur.execute("ALTER TABLE officers ADD COLUMN roles_json TEXT NOT NULL DEFAULT '[\"operator\"]'")
        cur.execute(
            "UPDATE officers SET roles_json = ? WHERE nip IN ('198811042011012003', '199405192017011001')",
            (json.dumps(["admin", "operator"]),),
        )
    if "photo_data" not in cols:
        cur.execute("ALTER TABLE officers ADD COLUMN photo_data TEXT DEFAULT ''")
    if "username" not in cols:
        cur.execute("ALTER TABLE officers ADD COLUMN username TEXT DEFAULT ''")

    missing = cur.execute(
        "SELECT id, nip, email FROM officers WHERE COALESCE(username, '') = ''"
    ).fetchall()
    for off in missing:
        nip_val = str(off["nip"] or "").strip()
        email_val = str(off["email"] or "").strip()
        if not nip_val and not email_val:
            continue
        matched_user = cur.execute(
            "SELECT username FROM users WHERE (nip != '' AND nip = ?) OR LOWER(email) = LOWER(?) LIMIT 1",
            (nip_val, email_val),
        ).fetchone()
        if matched_user and matched_user["username"]:
            cur.execute(
                "UPDATE officers SET username = ? WHERE id = ?",
                (matched_user["username"], off["id"]),
            )


def parse_roles_input(raw_roles):
    if isinstance(raw_roles, str):
        raw_list = [r.strip().lower() for r in raw_roles.split(",")]
    elif isinstance(raw_roles, list):
        raw_list = [str(r).strip().lower() for r in raw_roles]
    else:
        raw_list = []
    valid = []
    for role in raw_list:
        if role in ("admin", "operator") and role not in valid:
            valid.append(role)
    return valid


def sanitize_photo_data(raw_val):
    val = str(raw_val or "").strip()
    if not val:
        return ""
    if not val.startswith("data:image/"):
        raise ValueError("Format foto petugas harus berupa gambar (JPG/PNG/WebP).")
    if len(val) > 500_000:
        raise ValueError("Ukuran foto petugas terlalu besar. Maksimal sekitar 350 KB.")
    return val


def validate_officer_payload(data, existing=None, has_linked_user=False):
    """Validate officer profile fields and login credentials; raise ValueError with Bahasa Indonesia message."""
    is_edit = existing is not None
    full_name = str(data.get("full_name", existing["full_name"] if is_edit else "")).strip()
    nip_raw = data.get("nip", existing["nip"] if is_edit else "")
    nip = re.sub(r"\s+", "", str(nip_raw or ""))
    email = str(data.get("email", existing["email"] if is_edit else "")).strip()
    position = str(data.get("position", existing["position"] if is_edit else "")).strip()
    whatsapp = str(data.get("whatsapp", existing["whatsapp"] if is_edit else "")).strip()

    if len(full_name) < 3:
        raise ValueError("Nama Lengkap wajib diisi (minimal 3 karakter).")
    if not re.fullmatch(r"\d{8,20}", nip):
        raise ValueError("NIP wajib diisi berupa angka 8 hingga 20 digit.")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise ValueError("Email wajib diisi dengan format yang valid (contoh: nama@bps.go.id).")
    if len(position) < 2:
        raise ValueError("Jabatan wajib diisi.")
    wa_digits = re.sub(r"\D", "", whatsapp)
    if not ((wa_digits.startswith("08") or wa_digits.startswith("628")) and 10 <= len(wa_digits) <= 15):
        raise ValueError("Nomor WhatsApp aktif wajib diisi dengan format yang benar (contoh: 0812xxxxxxxx).")

    if is_edit and "roles" not in data:
        try:
            clean_roles = parse_roles_input(json.loads(existing["roles_json"] or '["operator"]'))
        except ValueError:
            clean_roles = ["operator"]
    else:
        clean_roles = parse_roles_input(data.get("roles"))
    if not clean_roles:
        raise ValueError("Pilih minimal satu role petugas (Admin atau Operator).")

    if is_edit and "photo_data" not in data:
        photo_data = existing["photo_data"] or ""
    else:
        photo_data = sanitize_photo_data(data.get("photo_data"))

    existing_username = str(existing["username"] or "").strip().lower() if is_edit else ""
    if is_edit and "username" not in data:
        username = existing_username
    else:
        username = str(data.get("username", "") or "").strip().lower()
    password = str(data.get("password", "") or "").strip()

    if not is_edit:
        if not username:
            raise ValueError("Username login wajib diisi.")
        if not re.fullmatch(r"[a-z0-9._-]{3,32}", username):
            raise ValueError("Username harus 3–32 karakter (huruf, angka, titik, underscore, atau tanda hubung, tanpa spasi).")
        if len(password) < 6:
            raise ValueError("Kata sandi login wajib diisi minimal 6 karakter.")
    else:
        if username and not re.fullmatch(r"[a-z0-9._-]{3,32}", username):
            raise ValueError("Username harus 3–32 karakter (huruf, angka, titik, underscore, atau tanda hubung, tanpa spasi).")
        if password and not username and not has_linked_user:
            raise ValueError("Username login wajib diisi untuk membuat akun login.")
        if password and len(password) < 6:
            raise ValueError("Kata sandi login minimal 6 karakter.")
        if not has_linked_user and username and len(password) < 6:
            raise ValueError("Kata sandi login wajib diisi minimal 6 karakter untuk membuat akun login baru.")

    return {
        "full_name": full_name,
        "nip": nip,
        "email": email,
        "position": position,
        "whatsapp": whatsapp,
        "roles": clean_roles,
        "roles_json": json.dumps(clean_roles),
        "photo_data": photo_data,
        "username": username,
        "password": password,
    }


def officer_to_dict(row):
    d = row_to_dict(row)
    if d is None:
        return None
    try:
        roles = json.loads(d.get("roles_json") or '["operator"]')
    except ValueError:
        roles = ["operator"]
    d["roles"] = roles if isinstance(roles, list) and roles else ["operator"]
    d["photo_data"] = d.get("photo_data") or ""
    d["username"] = d.get("username") or ""
    return d


def build_default_state_dict():
    today_str = now_wib().strftime("%Y-%m-%d")
    return {
        "date": today_str,
        "cycleKey": get_queue_cycle_key(),
        "counters": {"A": 0, "B": 0, "C": 0},
        "queue": [],
        "currentTicketId": None,
        "lastRecallAt": 0,
        "loketName": "LOKET 1",
        "loketSubtitle": "Pelayanan Statistik Terpadu",
        "officerName": "Siti Rahmawati, S.ST. & Budi Santoso, S.ST.",
        "officerRole": "Petugas Pelayanan Statistik Terpadu",
        "todayOfficers": [],
        "externalBaseUrl": "",
        "promo": {"mode": "slideshow", "url": "", "fileName": "", "muted": True},
        "printer": {"paperWidth": "80mm", "autoPrint": True},
        "runningText": DEFAULT_RUNNING_TEXT,
    }


def apply_1700_reset_if_needed(state_obj):
    current_cycle = get_queue_cycle_key()
    today_str = now_wib().strftime("%Y-%m-%d")
    if not isinstance(state_obj, dict):
        return build_default_state_dict(), True
    if state_obj.get("cycleKey") != current_cycle:
        state_obj["date"] = today_str
        state_obj["cycleKey"] = current_cycle
        state_obj["counters"] = {"A": 0, "B": 0, "C": 0}
        state_obj["queue"] = []
        state_obj["currentTicketId"] = None
        state_obj["lastRecallAt"] = 0
        return state_obj, True
    return state_obj, False


def sync_today_officers_to_state(conn):
    """Sync today's 2 duty officers from duty_schedules into app_state.officerName and todayOfficers."""
    today_str = now_wib().strftime("%Y-%m-%d")
    sched = conn.execute(
        """
        SELECT ds.duty_date,
               o1.full_name AS o1_name, o1.position AS o1_position, o1.photo_data AS o1_photo,
               o2.full_name AS o2_name, o2.position AS o2_position, o2.photo_data AS o2_photo
        FROM duty_schedules ds
        LEFT JOIN officers o1 ON ds.officer1_id = o1.id
        LEFT JOIN officers o2 ON ds.officer2_id = o2.id
        WHERE ds.duty_date = ?
        """,
        (today_str,),
    ).fetchone()
    if not sched:
        return
    names = [n for n in (sched["o1_name"], sched["o2_name"]) if n]
    if not names:
        return
    today_officers = []
    if sched["o1_name"]:
        today_officers.append(
            {
                "name": sched["o1_name"],
                "position": sched["o1_position"] or "",
                "photo": sched["o1_photo"] or "",
            }
        )
    if sched["o2_name"]:
        today_officers.append(
            {
                "name": sched["o2_name"],
                "position": sched["o2_position"] or "",
                "photo": sched["o2_photo"] or "",
            }
        )
    combined = " & ".join(names)
    row = conn.execute("SELECT value FROM app_state WHERE key = 'queue_state'").fetchone()
    state_obj = json.loads(row["value"]) if row else build_default_state_dict()
    state_obj, _ = apply_1700_reset_if_needed(state_obj)
    state_obj["officerName"] = combined
    state_obj["todayOfficers"] = today_officers
    now_ms = int(time.time() * 1000)
    conn.execute(
        """
        INSERT INTO app_state (key, value, updated_at)
        VALUES ('queue_state', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        """,
        (json.dumps(state_obj, ensure_ascii=False), now_ms),
    )


def seed_historical_dummy_data(cur):
    """Seed realistic visits across past 6 days (D-6..D-1) for Dashboard & Ratings."""
    if cur.execute("SELECT COUNT(*) AS cnt FROM queue_history").fetchone()["cnt"] > 0:
        return

    samples = [
        (6, "A-001", "A", "Perpustakaan Digital", 420, "Andi Pratama", "Laki-laki", 24, "Pelajar / Mahasiswa", "081234560001", "Jl. Kemang Timur No. 10", 5, "Publikasi lengkap dan cepat."),
        (6, "B-001", "B", "Konsultasi Statistik", 780, "Sari Melati", "Perempuan", 32, "PNS / TNI / Polri", "081234560002", "Kantor Walikota Jaksel", 5, "Penjelasan indikator kemiskinan sangat jelas."),
        (5, "A-001", "A", "Perpustakaan Digital", 360, "Dimas Putra", "Laki-laki", 21, "Pelajar / Mahasiswa", "081234560003", "Universitas Pancasila", 4, "Sangat membantu tugas akhir."),
        (5, "C-001", "C", "Rekomendasi Kegiatan Statistik", 920, "Ratna Dewi", "Perempuan", 38, "PNS / TNI / Polri", "081234560004", "Sudin Kesehatan Jaksel", 5, "Pendampingan Romantik cepat."),
        (5, "B-001", "B", "Konsultasi Statistik", 640, "Fajar Nugroho", "Laki-laki", 29, "Pegawai Swasta / BUMN", "081234560005", "PT Nusantara Data", 5, "Pelayanan ramah."),
        (4, "B-001", "B", "Konsultasi Statistik", 540, "Nadia Putri", "Perempuan", 27, "Peneliti / Akademisi", "081234560006", "BRIN Gatot Subroto", 4, "Data tersedia dengan baik."),
        (4, "A-001", "A", "Perpustakaan Digital", 310, "Hendra Gunawan", "Laki-laki", 45, "Wiraswasta", "081234560007", "Pasar Minggu", 5, "Ruang tunggu nyaman."),
        (3, "C-001", "C", "Rekomendasi Kegiatan Statistik", 860, "Lestari Wulandari", "Perempuan", 34, "PNS / TNI / Polri", "081234560008", "Dinas Pendidikan DKI", 5, "Prosedur transparan tanpa pungutan."),
        (3, "B-001", "B", "Konsultasi Statistik", 610, "Rizky Ramadhan", "Laki-laki", 23, "Pelajar / Mahasiswa", "081234560009", "UIN Jakarta", 4, "Konsultasi sangat informatif."),
        (2, "A-001", "A", "Perpustakaan Digital", 295, "Maya Puspita", "Perempuan", 31, "Pegawai Swasta / BUMN", "081234560010", "SCBD Kebayoran Baru", 5, "Cepat dan akurat."),
        (2, "B-001", "B", "Konsultasi Statistik", 720, "Yoga Prakoso", "Laki-laki", 40, "Peneliti / Akademisi", "081234560011", "Tebet Barat", 5, "Statistisi sangat kompeten."),
        (1, "A-001", "A", "Perpustakaan Digital", 340, "Fitri Handayani", "Perempuan", 26, "Pelajar / Mahasiswa", "081234560012", "Cilandak", 5, "Pelayanan prima."),
        (1, "B-001", "B", "Konsultasi Statistik", 590, "Bagus Santiko", "Laki-laki", 36, "Pegawai Swasta / BUMN", "081234560013", "Mampang Prapatan", 4, "Mantap."),
        (1, "C-001", "C", "Rekomendasi Kegiatan Statistik", 810, "Yuni Kartika", "Perempuan", 42, "PNS / TNI / Polri", "081234560014", "Setiabudi", 5, "Rekomendasi kegiatan dipandu tuntas."),
    ]

    ind_ids = [row["id"] for row in cur.execute("SELECT id FROM rating_indicators ORDER BY id ASC").fetchall()]
    officer_pairs = [
        ("Siti Rahmawati, S.ST. & Budi Santoso, S.ST.", (1, 2)),
        ("Rina Kusuma, M.Stat. & Ahmad Fauzi, S.ST.", (3, 4)),
        ("Dewi Anggraini, S.Si. & Siti Rahmawati, S.ST.", (5, 1)),
        ("Budi Santoso, S.ST. & Dewi Anggraini, S.Si.", (2, 5)),
        ("Rina Kusuma, M.Stat. & Siti Rahmawati, S.ST.", (3, 1)),
        ("Ahmad Fauzi, S.ST. & Budi Santoso, S.ST.", (4, 2)),
    ]
    now = now_wib()
    now_ms = int(time.time() * 1000)
    for idx, item in enumerate(samples):
        days_ago, code, svc, svc_name, dur, name, gender, age, occ, wa, addr, base_star, comment = item
        dt = (now - timedelta(days=days_ago)).replace(hour=9 + (idx % 5), minute=15 + (idx * 3) % 40, second=0, microsecond=0)
        ts_ms = int(dt.timestamp() * 1000)
        date_str = dt.strftime("%Y-%m-%d")
        ticket_id = f"HIST-{date_str}-{code}-{idx}"
        pair_label, (oid1, oid2) = officer_pairs[days_ago % len(officer_pairs)]

        cur.execute(
            """
            INSERT OR IGNORE INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at)
            VALUES (?, ?, ?, ?)
            """,
            (date_str, oid1, oid2, now_ms),
        )
        cur.execute(
            """
            INSERT OR IGNORE INTO queue_history
            (ticket_id, ticket_code, service, service_name, duration_sec, status, served_date, completed_at)
            VALUES (?, ?, ?, ?, ?, 'completed', ?, ?)
            """,
            (ticket_id, code, svc, svc_name, dur, date_str, ts_ms),
        )
        cur.execute(
            """
            INSERT INTO guestbook
            (ticket_code, service_name, full_name, whatsapp, address, purpose, gender, age, occupation, signature_data, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (code, svc_name, name, wa, addr, svc_name, gender, age, occ, TINY_SIG_PNG, ts_ms),
        )
        scores = {}
        for i_idx, iid in enumerate(ind_ids):
            val = base_star if (i_idx % 2 == 0 or base_star == 5) else max(4, base_star - 1)
            scores[str(iid)] = val
        avg_val = round(sum(scores.values()) / max(1, len(scores)), 2)
        cur.execute(
            """
            INSERT INTO service_ratings
            (ticket_code, visitor_name, officer_name, scores_json, average_score, comment, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (code, name, pair_label, json.dumps(scores), avg_val, comment, ts_ms + 120000),
        )


def ensure_varied_seeded_ratings(cur):
    """Idempotently diversify existing demo ratings so monthly best-officer leaderboard shows real ranking."""
    total = cur.execute("SELECT COUNT(*) AS cnt FROM service_ratings").fetchone()["cnt"]
    distinct_cnt = cur.execute("SELECT COUNT(DISTINCT officer_name) AS cnt FROM service_ratings").fetchone()["cnt"]
    if total == 0 or total > 16 or distinct_cnt > 1:
        return
    rows = cur.execute("SELECT id, created_at FROM service_ratings ORDER BY created_at ASC, id ASC").fetchall()
    off_map = {
        r["id"]: r["full_name"]
        for r in cur.execute("SELECT id, full_name FROM officers WHERE active = 1 ORDER BY id ASC").fetchall()
    }
    if len(off_map) < 2:
        return
    ids = sorted(off_map.keys())
    pair_ids = []
    for a_idx, b_idx in [(0, 2), (0, 4), (1, 2), (3, 0), (1, 4), (2, 4)]:
        if a_idx < len(ids) and b_idx < len(ids) and ids[a_idx] != ids[b_idx]:
            pair_ids.append((ids[a_idx], ids[b_idx]))
    if not pair_ids:
        return
    now_ms = int(time.time() * 1000)
    for idx, r in enumerate(rows):
        o1, o2 = pair_ids[idx % len(pair_ids)]
        pair_name = f"{off_map[o1]} & {off_map[o2]}"
        cur.execute("UPDATE service_ratings SET officer_name = ? WHERE id = ?", (pair_name, r["id"]))
        d_str = datetime.fromtimestamp((r["created_at"] or now_ms) / 1000.0).strftime("%Y-%m-%d")
        cur.execute(
            "INSERT OR IGNORE INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at) VALUES (?, ?, ?, ?)",
            (d_str, o1, o2, now_ms),
        )


def init_db():
    """Initialize PostgreSQL or SQLite schema, migrate columns, create indexes, and seed defaults."""
    global _BLOB_PUSH_SUPPRESSED
    pg = is_postgres_enabled()
    id_pk = "BIGSERIAL PRIMARY KEY" if pg else "INTEGER PRIMARY KEY AUTOINCREMENT"
    ts_type = "BIGINT" if pg else "INTEGER"
    fk_type = "BIGINT" if pg else "INTEGER"
    float_type = "DOUBLE PRECISION" if pg else "REAL"

    if not pg:
        os.makedirs(DATA_DIR, exist_ok=True)
    with DB_LOCK:
        _BLOB_PUSH_SUPPRESSED += 1
        conn = get_db_connection()
        try:
            cur = conn.cursor()
            if pg:
                cur.execute("SELECT pg_advisory_xact_lock(72784525)")

            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS app_state (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at {ts_type} NOT NULL
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS guestbook (
                    id {id_pk},
                    ticket_code TEXT DEFAULT '',
                    service_name TEXT DEFAULT '',
                    full_name TEXT NOT NULL,
                    whatsapp TEXT NOT NULL,
                    address TEXT NOT NULL,
                    purpose TEXT NOT NULL,
                    gender TEXT DEFAULT '',
                    age INTEGER DEFAULT NULL,
                    occupation TEXT DEFAULT '',
                    signature_data TEXT NOT NULL,
                    created_at {ts_type} NOT NULL
                )
                """
            )
            ensure_guestbook_columns(cur)

            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS rating_indicators (
                    id {id_pk},
                    sort_order INTEGER NOT NULL DEFAULT 1,
                    title TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    active INTEGER NOT NULL DEFAULT 1
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS service_ratings (
                    id {id_pk},
                    ticket_code TEXT DEFAULT '',
                    visitor_name TEXT DEFAULT '',
                    officer_name TEXT DEFAULT '',
                    scores_json TEXT NOT NULL,
                    average_score {float_type} NOT NULL,
                    comment TEXT DEFAULT '',
                    created_at {ts_type} NOT NULL
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS queue_history (
                    id {id_pk},
                    ticket_id TEXT UNIQUE,
                    ticket_code TEXT DEFAULT '',
                    service TEXT DEFAULT '',
                    service_name TEXT DEFAULT '',
                    duration_sec INTEGER DEFAULT 0,
                    status TEXT DEFAULT 'completed',
                    served_date TEXT NOT NULL,
                    completed_at {ts_type} NOT NULL
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS users (
                    id {id_pk},
                    username TEXT UNIQUE NOT NULL,
                    password TEXT NOT NULL,
                    full_name TEXT NOT NULL,
                    nip TEXT DEFAULT '',
                    email TEXT DEFAULT '',
                    roles_json TEXT NOT NULL,
                    active INTEGER DEFAULT 1
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS officers (
                    id {id_pk},
                    full_name TEXT NOT NULL,
                    nip TEXT UNIQUE NOT NULL,
                    email TEXT NOT NULL,
                    position TEXT NOT NULL,
                    whatsapp TEXT NOT NULL,
                    roles_json TEXT NOT NULL DEFAULT '["operator"]',
                    photo_data TEXT DEFAULT '',
                    username TEXT DEFAULT '',
                    active INTEGER DEFAULT 1,
                    created_at {ts_type} NOT NULL
                )
                """
            )
            ensure_officer_columns(cur)
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS duty_schedules (
                    duty_date TEXT PRIMARY KEY,
                    officer1_id {fk_type},
                    officer2_id {fk_type},
                    updated_at {ts_type} NOT NULL
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS duty_replacements (
                    id {id_pk},
                    duty_date TEXT NOT NULL,
                    slot INTEGER NOT NULL,
                    original_officer_id {fk_type},
                    original_officer_name TEXT DEFAULT '',
                    replacement_officer_id {fk_type} NOT NULL,
                    replacement_officer_name TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    replaced_by TEXT DEFAULT '',
                    created_at {ts_type} NOT NULL
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS wa_reminder_config (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    business_name TEXT NOT NULL,
                    business_phone TEXT NOT NULL,
                    provider TEXT NOT NULL DEFAULT 'wa_web',
                    api_url TEXT DEFAULT '',
                    phone_number_id TEXT DEFAULT '',
                    api_token TEXT DEFAULT '',
                    auto_send_enabled INTEGER NOT NULL DEFAULT 0,
                    auto_send_time TEXT NOT NULL DEFAULT '16:00',
                    followup_enabled INTEGER NOT NULL DEFAULT 1,
                    followup_time TEXT NOT NULL DEFAULT '19:00',
                    chatbot_enabled INTEGER NOT NULL DEFAULT 1,
                    webhook_verify_token TEXT NOT NULL DEFAULT 'pasti-jaksel-wa-bot-2026',
                    message_template TEXT NOT NULL,
                    updated_at {ts_type} NOT NULL
                )
                """
            )
            ensure_wa_config_columns(cur)
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS duty_confirmations (
                    duty_date TEXT NOT NULL,
                    officer_id {fk_type} NOT NULL,
                    status TEXT NOT NULL DEFAULT 'Menunggu Konfirmasi',
                    note TEXT DEFAULT '',
                    source TEXT DEFAULT 'wa_chatbot',
                    updated_at {ts_type} NOT NULL,
                    PRIMARY KEY (duty_date, officer_id)
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS wa_chatbot_messages (
                    id {id_pk},
                    direction TEXT NOT NULL,
                    phone TEXT NOT NULL,
                    officer_id {fk_type},
                    officer_name TEXT DEFAULT '',
                    duty_date TEXT DEFAULT '',
                    intent TEXT DEFAULT '',
                    message_text TEXT NOT NULL,
                    channel TEXT DEFAULT 'wa_chatbot',
                    created_at {ts_type} NOT NULL
                )
                """
            )
            cur.execute(
                f"""
                CREATE TABLE IF NOT EXISTS wa_reminder_logs (
                    id {id_pk},
                    duty_date TEXT NOT NULL,
                    officer_id {fk_type},
                    officer_name TEXT NOT NULL,
                    officer_whatsapp TEXT NOT NULL,
                    sender_whatsapp TEXT NOT NULL,
                    channel TEXT NOT NULL,
                    status TEXT NOT NULL,
                    detail TEXT DEFAULT '',
                    message_text TEXT NOT NULL,
                    sent_by TEXT DEFAULT 'Admin',
                    created_at {ts_type} NOT NULL
                )
                """
            )

            # Indexes for fast lookups on both PostgreSQL and SQLite
            cur.execute("CREATE INDEX IF NOT EXISTS idx_guestbook_created_at ON guestbook (created_at DESC)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_guestbook_ticket_code ON guestbook (ticket_code)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_service_ratings_created_at ON service_ratings (created_at DESC)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_queue_history_served_date ON queue_history (served_date)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_wa_reminder_logs_date_off ON wa_reminder_logs (duty_date, officer_id, created_at DESC)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_wa_chatbot_messages_date_off ON wa_chatbot_messages (duty_date, officer_id, intent)")

            now_ms_cfg = int(time.time() * 1000)
            if cur.execute("SELECT COUNT(*) AS cnt FROM wa_reminder_config WHERE id = 1").fetchone()["cnt"] == 0:
                cur.execute(
                    """
                    INSERT OR IGNORE INTO wa_reminder_config
                    (id, business_name, business_phone, provider, api_url, phone_number_id, api_token, auto_send_enabled, auto_send_time, message_template, updated_at)
                    VALUES (1, ?, ?, 'wa_web', '', '', '', 0, '16:00', ?, ?)
                    """,
                    (DEFAULT_WA_BUSINESS_NAME, DEFAULT_WA_BUSINESS_PHONE, DEFAULT_WA_REMINDER_TEMPLATE, now_ms_cfg),
                )

            if cur.execute("SELECT COUNT(*) AS cnt FROM rating_indicators").fetchone()["cnt"] == 0:
                cur.executemany(
                    "INSERT INTO rating_indicators (sort_order, title, description, active) VALUES (?, ?, ?, ?)",
                    DEFAULT_INDICATORS,
                )

            if cur.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"] == 0:
                cur.executemany(
                    "INSERT OR IGNORE INTO users (username, password, full_name, nip, email, roles_json, active) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    DEFAULT_USERS,
                )

            now_ms = int(time.time() * 1000)
            if cur.execute("SELECT COUNT(*) AS cnt FROM officers").fetchone()["cnt"] == 0:
                for fn, nip, em, pos, wa, roles_json in DEFAULT_OFFICERS:
                    cur.execute(
                        "INSERT OR IGNORE INTO officers (full_name, nip, email, position, whatsapp, roles_json, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)",
                        (fn, nip, em, pos, wa, roles_json, now_ms),
                    )

            # Seed today's default 2-officer assignment if missing
            today_str = now_wib().strftime("%Y-%m-%d")
            if cur.execute("SELECT COUNT(*) AS cnt FROM duty_schedules WHERE duty_date = ?", (today_str,)).fetchone()["cnt"] == 0:
                off_rows = cur.execute("SELECT id FROM officers ORDER BY id ASC LIMIT 2").fetchall()
                o1 = off_rows[0]["id"] if len(off_rows) >= 1 else None
                o2 = off_rows[1]["id"] if len(off_rows) >= 2 else None
                if o1 or o2:
                    cur.execute(
                        "INSERT OR IGNORE INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at) VALUES (?, ?, ?, ?)",
                        (today_str, o1, o2, now_ms),
                    )

            # Seed tomorrow's default 2-officer assignment if missing
            tomorrow_str = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            if cur.execute("SELECT COUNT(*) AS cnt FROM duty_schedules WHERE duty_date = ?", (tomorrow_str,)).fetchone()["cnt"] == 0:
                all_off_rows = cur.execute("SELECT id FROM officers WHERE active = 1 ORDER BY id ASC").fetchall()
                if len(all_off_rows) >= 4:
                    t1, t2 = all_off_rows[2]["id"], all_off_rows[3]["id"]
                elif len(all_off_rows) >= 2:
                    t1, t2 = all_off_rows[0]["id"], all_off_rows[1]["id"]
                elif len(all_off_rows) == 1:
                    t1, t2 = all_off_rows[0]["id"], None
                else:
                    t1, t2 = None, None
                if t1 or t2:
                    cur.execute(
                        "INSERT OR IGNORE INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at) VALUES (?, ?, ?, ?)",
                        (tomorrow_str, t1, t2, now_ms),
                    )

            seed_historical_dummy_data(cur)
            ensure_varied_seeded_ratings(cur)
            commit_db(conn)
            sync_today_officers_to_state(conn)
            commit_db(conn)
        finally:
            conn.close()
            _BLOB_PUSH_SUPPRESSED -= 1
    global DB_READY
    DB_READY = True


def ensure_db_ready():
    if is_postgres_enabled():
        if not DB_READY:
            init_db()
        return
    if is_blob_persistence_enabled():
        pull_db_from_blob()
        return
    if not DB_READY or not os.path.exists(DB_PATH):
        init_db()


def check_and_reset_1700_loop():
    """Background watcher checking every 15s for 17:00 WIB daily queue reset and auto WA reminders."""
    tick = 0
    while True:
        time.sleep(15)
        tick += 1
        try:
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    row = conn.execute("SELECT value FROM app_state WHERE key = 'queue_state'").fetchone()
                    if row:
                        state_obj = json.loads(row["value"])
                        updated, changed = apply_1700_reset_if_needed(state_obj)
                        if changed:
                            conn.execute(
                                "UPDATE app_state SET value = ?, updated_at = ? WHERE key = 'queue_state'",
                                (json.dumps(updated, ensure_ascii=False), int(time.time() * 1000)),
                            )
                            commit_db(conn)
                            sys.stdout.write(f"[PASTI-JAKSEL] Antrian direset otomatis untuk siklus {updated['cycleKey']}\n")
                            sys.stdout.flush()
                    if tick % 4 == 0:
                        run_auto_wa_reminder_check(conn)
                finally:
                    conn.close()
        except Exception:
            pass


def start_reset_watcher():
    t = threading.Thread(target=check_and_reset_1700_loop, daemon=True)
    t.start()


def get_schedule_for_date(conn, date_str):
    row = conn.execute(
        """
        SELECT ds.duty_date, ds.officer1_id, ds.officer2_id, ds.updated_at,
               o1.full_name AS officer1_name, o1.nip AS officer1_nip, o1.photo_data AS officer1_photo,
               o2.full_name AS officer2_name, o2.nip AS officer2_nip, o2.photo_data AS officer2_photo
        FROM duty_schedules ds
        LEFT JOIN officers o1 ON ds.officer1_id = o1.id
        LEFT JOIN officers o2 ON ds.officer2_id = o2.id
        WHERE ds.duty_date = ?
        """,
        (date_str,),
    ).fetchone()
    return row_to_dict(row) if row else {
        "duty_date": date_str,
        "officer1_id": None,
        "officer2_id": None,
        "officer1_name": "",
        "officer1_nip": "",
        "officer1_photo": "",
        "officer2_name": "",
        "officer2_nip": "",
        "officer2_photo": "",
    }


def upsert_completed_history(conn, state_obj):
    queue = state_obj.get("queue") or []
    for t in queue:
        if t.get("status") == "completed" and t.get("id"):
            completed_ms = int(t.get("completedAt") or time.time() * 1000)
            served_date = datetime.fromtimestamp(completed_ms / 1000.0).strftime("%Y-%m-%d")
            conn.execute(
                """
                INSERT OR IGNORE INTO queue_history
                (ticket_id, ticket_code, service, service_name, duration_sec, status, served_date, completed_at)
                VALUES (?, ?, ?, ?, ?, 'completed', ?, ?)
                """,
                (
                    str(t["id"]),
                    str(t.get("code", "")),
                    str(t.get("service", "")),
                    str(t.get("serviceName", "")),
                    int(t.get("durationSec") or 0),
                    served_date,
                    completed_ms,
                ),
            )


class KioskRequestHandler(SimpleHTTPRequestHandler):
    """Serve static assets and JSON/Excel REST API routes."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def log_message(self, format, *args):
        sys.stdout.write(f"[PASTI-JAKSEL] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

    def send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, status_code, content_type, raw_bytes, filename=None):
        self.send_response(status_code)
        self.send_header("Content-Type", content_type)
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(len(raw_bytes)))
        self.end_headers()
        self.wfile.write(raw_bytes)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_get(parsed.path, parse_qs(parsed.query))
            return
        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_post(parsed.path)
            return
        self.send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_PUT(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_put(parsed.path)
            return
        self.send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_delete(parsed.path)
            return
        self.send_json(404, {"error": "Endpoint tidak ditemukan"})

    def get_public_origin(self):
        proto = (self.headers.get("X-Forwarded-Proto") or ("https" if IS_VERCEL else "http")).split(",")[0].strip()
        host = (self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or f"{get_lan_ip()}:{SERVER_PORT}").split(",")[0].strip()
        return f"{proto}://{host}"

    def handle_api_get(self, path, query):
        ensure_db_ready()
        if path == "/api/server-info":
            lan_ip = get_lan_ip()
            public_origin = self.get_public_origin()
            self.send_json(
                200,
                {
                    "deploymentMode": "vercel" if IS_VERCEL else "local",
                    "lanIp": lan_ip,
                    "port": SERVER_PORT,
                    "lanUrl": public_origin if IS_VERCEL else f"http://{lan_ip}:{SERVER_PORT}",
                    "localUrl": public_origin if IS_VERCEL else f"http://localhost:{SERVER_PORT}",
                    "publicOrigin": public_origin,
                    "storageBackend": (
                        "neon-postgres"
                        if is_postgres_enabled()
                        else ("vercel-blob" if is_blob_persistence_enabled() else "sqlite-local")
                    ),
                    "cycleKey": get_queue_cycle_key(),
                },
            )
            return

        if path == "/api/cron/wa-reminder":
            cron_secret = os.environ.get("CRON_SECRET", "").strip()
            if cron_secret:
                auth_header = (self.headers.get("Authorization") or "").strip()
                if auth_header != f"Bearer {cron_secret}":
                    self.send_json(401, {"ok": False, "error": "Unauthorized cron request."})
                    return
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    results = run_wa_chatbot_automation(conn, force=False, allow_simulate=False, stage="auto")
                finally:
                    conn.close()
            self.send_json(
                200,
                {
                    "ok": True,
                    "ranAtWib": now_wib().strftime("%Y-%m-%d %H:%M:%S WIB"),
                    "results": results,
                },
            )
            return

        if path == "/api/state":
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    row = conn.execute("SELECT value FROM app_state WHERE key = 'queue_state'").fetchone()
                    if not row:
                        self.send_json(200, {"state": None})
                        return
                    state_obj = json.loads(row["value"])
                    updated, changed = apply_1700_reset_if_needed(state_obj)
                    if changed:
                        conn.execute(
                            "UPDATE app_state SET value = ?, updated_at = ? WHERE key = 'queue_state'",
                            (json.dumps(updated, ensure_ascii=False), int(time.time() * 1000)),
                        )
                        commit_db(conn)
                    self.send_json(200, {"state": updated})
                finally:
                    conn.close()
            return

        if path == "/api/dashboard/stats":
            now = now_wib()
            today_str = now.strftime("%Y-%m-%d")
            week_dates = [(now - timedelta(days=d)).strftime("%Y-%m-%d") for d in range(6, -1, -1)]
            day_names = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    state_row = conn.execute("SELECT value FROM app_state WHERE key = 'queue_state'").fetchone()
                    state_obj = json.loads(state_row["value"]) if state_row else build_default_state_dict()
                    state_obj, _ = apply_1700_reset_if_needed(state_obj)
                    live_queue = state_obj.get("queue") or []
                    today_waiting = sum(1 for t in live_queue if t.get("status") == "waiting")

                    # Today served & service breakdown from queue_history
                    hist_rows = conn.execute(
                        "SELECT * FROM queue_history WHERE served_date >= ?",
                        (week_dates[0],),
                    ).fetchall()
                    today_by_svc = {"A": 0, "B": 0, "C": 0}
                    day_counts = {d: 0 for d in week_dates}
                    dur_sum = 0
                    dur_cnt = 0

                    for r in hist_rows:
                        sd = r["served_date"]
                        if sd in day_counts:
                            day_counts[sd] += 1
                        if sd == today_str and r["service"] in today_by_svc:
                            today_by_svc[r["service"]] += 1
                        if int(r["duration_sec"] or 0) > 0:
                            dur_sum += int(r["duration_sec"])
                            dur_cnt += 1

                    today_served = sum(today_by_svc.values())
                    week_total = sum(day_counts.values())
                    avg_duration_sec = round(dur_sum / dur_cnt) if dur_cnt else 0

                    weekly_trend = []
                    for d in week_dates:
                        dt_obj = datetime.strptime(d, "%Y-%m-%d")
                        weekly_trend.append(
                            {
                                "date": d,
                                "label": f"{day_names[dt_obj.weekday()]} {dt_obj.strftime('%d/%m')}",
                                "count": day_counts[d],
                            }
                        )

                    # Guestbook demographic aggregations (last 7 days + all)
                    gb_rows = conn.execute("SELECT purpose, gender, age, occupation FROM guestbook").fetchall()
                    purpose_map = {}
                    gender_map = {"Laki-laki": 0, "Perempuan": 0}
                    occ_map = {}
                    age_map = {"< 20 th": 0, "20 - 30 th": 0, "31 - 45 th": 0, "> 45 th": 0}

                    for g in gb_rows:
                        p = (g["purpose"] or "Lainnya").strip()
                        purpose_map[p] = purpose_map.get(p, 0) + 1
                        gen = (g["gender"] or "").strip()
                        if gen in gender_map:
                            gender_map[gen] += 1
                        elif gen:
                            gender_map[gen] = gender_map.get(gen, 0) + 1
                        occ = (g["occupation"] or "Tidak Disebutkan").strip()
                        occ_map[occ] = occ_map.get(occ, 0) + 1
                        age_val = g["age"]
                        if age_val is not None:
                            try:
                                a = int(age_val)
                                if a < 20:
                                    age_map["< 20 th"] += 1
                                elif a <= 30:
                                    age_map["20 - 30 th"] += 1
                                elif a <= 45:
                                    age_map["31 - 45 th"] += 1
                                else:
                                    age_map["> 45 th"] += 1
                            except (TypeError, ValueError):
                                pass

                    rating_row = conn.execute("SELECT AVG(average_score) AS avg_r, COUNT(*) AS cnt FROM service_ratings").fetchone()
                    avg_rating = round(float(rating_row["avg_r"] or 0), 2)
                    rating_count = int(rating_row["cnt"] or 0)

                    today_sched = get_schedule_for_date(conn, today_str)
                    today_officers = [n for n in (today_sched.get("officer1_name"), today_sched.get("officer2_name")) if n]

                    def to_sorted_list(m):
                        return [{"label": k, "count": v} for k, v in sorted(m.items(), key=lambda x: -x[1])]

                    self.send_json(
                        200,
                        {
                            "todayServed": today_served,
                            "todayWaiting": today_waiting,
                            "weekTotal": week_total,
                            "totalVisitors": len(gb_rows),
                            "avgDurationSec": avg_duration_sec,
                            "avgRating": avg_rating,
                            "ratingCount": rating_count,
                            "todayByService": today_by_svc,
                            "weeklyTrend": weekly_trend,
                            "byPurpose": to_sorted_list(purpose_map),
                            "byGender": [{"label": k, "count": v} for k, v in gender_map.items()],
                            "byOccupation": to_sorted_list(occ_map),
                            "byAgeGroup": [{"label": k, "count": v} for k, v in age_map.items()],
                            "todayOfficers": today_officers,
                            "cycleKey": get_queue_cycle_key(),
                            "nextResetTime": "17:00 WIB",
                        },
                    )
                finally:
                    conn.close()
            return

        if path == "/api/guestbook":
            q = (query.get("q", [""])[0] or "").strip()
            today_start_ms = int(now_wib().replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    if q:
                        like = f"%{q.lower()}%"
                        rows = conn.execute(
                            """
                            SELECT * FROM guestbook
                            WHERE LOWER(full_name) LIKE ? OR LOWER(whatsapp) LIKE ? OR LOWER(address) LIKE ? OR LOWER(purpose) LIKE ?
                               OR LOWER(ticket_code) LIKE ? OR LOWER(occupation) LIKE ? OR LOWER(gender) LIKE ?
                            ORDER BY created_at DESC, id DESC
                            """,
                            (like, like, like, like, like, like, like),
                        ).fetchall()
                    else:
                        rows = conn.execute("SELECT * FROM guestbook ORDER BY created_at DESC, id DESC").fetchall()
                    total_row = conn.execute("SELECT COUNT(*) AS cnt FROM guestbook").fetchone()
                    today_row = conn.execute("SELECT COUNT(*) AS cnt FROM guestbook WHERE created_at >= ?", (today_start_ms,)).fetchone()
                    self.send_json(
                        200,
                        {
                            "entries": [row_to_dict(r) for r in rows],
                            "total": total_row["cnt"],
                            "todayCount": today_row["cnt"],
                        },
                    )
                finally:
                    conn.close()
            return

        if path == "/api/guestbook/export.csv":
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    rows = conn.execute("SELECT * FROM guestbook ORDER BY created_at DESC, id DESC").fetchall()
                finally:
                    conn.close()
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(
                [
                    "No",
                    "Waktu Kunjungan",
                    "Nomor Antrian",
                    "Nama Lengkap",
                    "Jenis Kelamin",
                    "Usia",
                    "Pekerjaan",
                    "Nomor WhatsApp",
                    "Alamat",
                    "Jenis Keperluan",
                ]
            )
            for idx, r in enumerate(rows, start=1):
                ts = datetime.fromtimestamp((r["created_at"] or 0) / 1000.0).strftime("%Y-%m-%d %H:%M:%S")
                writer.writerow(
                    [
                        idx,
                        ts,
                        r["ticket_code"] or "-",
                        r["full_name"],
                        r["gender"] or "-",
                        r["age"] if r["age"] is not None else "-",
                        r["occupation"] or "-",
                        r["whatsapp"],
                        r["address"],
                        r["purpose"],
                    ]
                )
            csv_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
            self.send_bytes(200, "text/csv; charset=utf-8", csv_bytes, "database_pengunjung_pasti_jaksel.csv")
            return

        if path == "/api/officers":
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    rows = conn.execute("SELECT * FROM officers WHERE active = 1 ORDER BY id ASC").fetchall()
                    self.send_json(200, {"officers": [officer_to_dict(r) for r in rows]})
                finally:
                    conn.close()
            return

        if path == "/api/schedule":
            month_str = (query.get("month", [""])[0] or now_wib().strftime("%Y-%m")).strip()
            today_str = now_wib().strftime("%Y-%m-%d")
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    rows = conn.execute(
                        """
                        SELECT ds.duty_date, ds.officer1_id, ds.officer2_id, ds.updated_at,
                               o1.full_name AS officer1_name, o1.nip AS officer1_nip, o1.photo_data AS officer1_photo,
                               o2.full_name AS officer2_name, o2.nip AS officer2_nip, o2.photo_data AS officer2_photo
                        FROM duty_schedules ds
                        LEFT JOIN officers o1 ON ds.officer1_id = o1.id
                        LEFT JOIN officers o2 ON ds.officer2_id = o2.id
                        WHERE ds.duty_date LIKE ?
                        ORDER BY ds.duty_date ASC
                        """,
                        (month_str + "%",),
                    ).fetchall()
                    schedules = {r["duty_date"]: row_to_dict(r) for r in rows}
                    today_sched = get_schedule_for_date(conn, today_str)
                    rep_rows = conn.execute(
                        "SELECT * FROM duty_replacements ORDER BY created_at DESC, id DESC LIMIT 30"
                    ).fetchall()
                    self.send_json(
                        200,
                        {
                            "month": month_str,
                            "todayDate": today_str,
                            "schedules": schedules,
                            "today": today_sched,
                            "replacements": [row_to_dict(r) for r in rep_rows],
                        },
                    )
                finally:
                    conn.close()
            return

        if path == "/api/schedule/template.xlsx":
            month_str = (query.get("month", [""])[0] or now_wib().strftime("%Y-%m")).strip()
            try:
                year_num, month_num = [int(x) for x in month_str.split("-")[:2]]
            except Exception:
                now = now_wib()
                year_num, month_num = now.year, now.month
                month_str = f"{year_num:04d}-{month_num:02d}"

            days_in_month = calendar.monthrange(year_num, month_num)[1]
            day_names_id = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    officers = [
                        row_to_dict(r)
                        for r in conn.execute("SELECT * FROM officers WHERE active = 1 ORDER BY id ASC").fetchall()
                    ]
                    sched_rows = conn.execute(
                        """
                        SELECT ds.duty_date, o1.nip AS o1_nip, o1.full_name AS o1_name,
                               o2.nip AS o2_nip, o2.full_name AS o2_name
                        FROM duty_schedules ds
                        LEFT JOIN officers o1 ON ds.officer1_id = o1.id
                        LEFT JOIN officers o2 ON ds.officer2_id = o2.id
                        WHERE ds.duty_date LIKE ?
                        """,
                        (month_str + "%",),
                    ).fetchall()
                    sched_map = {r["duty_date"]: row_to_dict(r) for r in sched_rows}
                finally:
                    conn.close()

            wb = Workbook()
            ws = wb.active
            ws.title = "Jadwal_Piket"
            header_fill = PatternFill("solid", fgColor="0284C7")
            header_font = Font(bold=True, color="FFFFFF")
            thin = Side(border_style="thin", color="CBD5E1")
            border = Border(left=thin, right=thin, top=thin, bottom=thin)

            headers = ["Tanggal (YYYY-MM-DD)", "Hari", "Petugas 1 (NIP atau Nama)", "Petugas 2 (NIP atau Nama)"]
            ws.append(headers)
            for col_idx in range(1, 5):
                cell = ws.cell(row=1, column=col_idx)
                cell.fill = header_fill
                cell.font = header_font
                cell.alignment = Alignment(horizontal="center", vertical="center")
                cell.border = border

            for day in range(1, days_in_month + 1):
                dt_obj = datetime(year_num, month_num, day)
                d_str = dt_obj.strftime("%Y-%m-%d")
                existing = sched_map.get(d_str, {})
                p1 = existing.get("o1_nip") or existing.get("o1_name") or ""
                p2 = existing.get("o2_nip") or existing.get("o2_name") or ""
                ws.append([d_str, day_names_id[dt_obj.weekday()], p1, p2])
                for col_idx in range(1, 5):
                    ws.cell(row=day + 1, column=col_idx).border = border

            ws.column_dimensions["A"].width = 24
            ws.column_dimensions["B"].width = 14
            ws.column_dimensions["C"].width = 34
            ws.column_dimensions["D"].width = 34

            ws2 = wb.create_sheet("Daftar_Petugas")
            ws2.append(["NIP", "Nama Lengkap", "Jabatan", "Email", "WhatsApp"])
            for col_idx in range(1, 6):
                c = ws2.cell(row=1, column=col_idx)
                c.fill = PatternFill("solid", fgColor="16A34A")
                c.font = header_font
            for off in officers:
                ws2.append([off["nip"], off["full_name"], off["position"], off["email"], off["whatsapp"]])
            ws2.column_dimensions["A"].width = 24
            ws2.column_dimensions["B"].width = 28
            ws2.column_dimensions["C"].width = 28
            ws2.column_dimensions["D"].width = 28
            ws2.column_dimensions["E"].width = 18

            out_buf = io.BytesIO()
            wb.save(out_buf)
            xlsx_bytes = out_buf.getvalue()
            self.send_bytes(
                200,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsx_bytes,
                f"template_jadwal_piket_{month_str}.xlsx",
            )
            return

        if path == "/api/indicators":
            active_only = query.get("active", ["0"])[0] == "1"
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    if active_only:
                        rows = conn.execute("SELECT * FROM rating_indicators WHERE active = 1 ORDER BY sort_order ASC, id ASC").fetchall()
                    else:
                        rows = conn.execute("SELECT * FROM rating_indicators ORDER BY sort_order ASC, id ASC").fetchall()
                    self.send_json(200, {"indicators": [row_to_dict(r) for r in rows]})
                finally:
                    conn.close()
            return

        if path == "/api/ratings":
            date_from = (query.get("from", [""])[0] or "").strip()
            date_to = (query.get("to", [""])[0] or "").strip()
            q = (query.get("q", [""])[0] or "").strip().lower()
            page_raw = query.get("page", [""])[0]
            size_raw = query.get("pageSize", [""])[0]

            where_clauses = []
            params = []
            if date_from:
                try:
                    from_ms = int(datetime.strptime(date_from, "%Y-%m-%d").timestamp() * 1000)
                    where_clauses.append("created_at >= ?")
                    params.append(from_ms)
                except ValueError:
                    pass
            if date_to:
                try:
                    to_dt = datetime.strptime(date_to, "%Y-%m-%d").replace(hour=23, minute=59, second=59, microsecond=999000)
                    where_clauses.append("created_at <= ?")
                    params.append(int(to_dt.timestamp() * 1000))
                except ValueError:
                    pass
            if q:
                like = f"%{q}%"
                where_clauses.append("(LOWER(visitor_name) LIKE ? OR LOWER(ticket_code) LIKE ? OR LOWER(comment) LIKE ? OR LOWER(officer_name) LIKE ?)")
                params.extend([like, like, like, like])

            where_sql = (" WHERE " + " AND ".join(where_clauses)) if where_clauses else ""

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    ind_rows = conn.execute("SELECT * FROM rating_indicators ORDER BY sort_order ASC, id ASC").fetchall()
                    rating_rows = conn.execute(
                        f"SELECT * FROM service_ratings{where_sql} ORDER BY created_at DESC, id DESC",
                        tuple(params),
                    ).fetchall()
                finally:
                    conn.close()

            indicators = [row_to_dict(r) for r in ind_rows]
            ind_totals = {str(ind["id"]): {"sum": 0.0, "count": 0} for ind in indicators}
            all_ratings = []
            overall_sum = 0.0

            for r in rating_rows:
                item = row_to_dict(r)
                try:
                    scores = json.loads(item["scores_json"] or "{}")
                except ValueError:
                    scores = {}
                item["scores"] = scores
                all_ratings.append(item)
                overall_sum += float(item["average_score"] or 0)
                for ind_id_str, val in scores.items():
                    if ind_id_str not in ind_totals:
                        ind_totals[ind_id_str] = {"sum": 0.0, "count": 0}
                    try:
                        ind_totals[ind_id_str]["sum"] += float(val)
                        ind_totals[ind_id_str]["count"] += 1
                    except (TypeError, ValueError):
                        pass

            total_items = len(all_ratings)
            overall_avg = round(overall_sum / total_items, 2) if total_items else 0.0
            by_indicator = []
            for ind in indicators:
                stat = ind_totals.get(str(ind["id"]), {"sum": 0.0, "count": 0})
                avg = round(stat["sum"] / stat["count"], 2) if stat["count"] else 0.0
                by_indicator.append(
                    {
                        "id": ind["id"],
                        "title": ind["title"],
                        "active": ind["active"],
                        "average": avg,
                        "count": stat["count"],
                    }
                )

            if size_raw and size_raw.isdigit() and int(size_raw) > 0:
                page_size = int(size_raw)
                page = max(1, int(page_raw)) if page_raw and page_raw.isdigit() else 1
                total_pages = max(1, (total_items + page_size - 1) // page_size)
                page = min(page, total_pages)
                start = (page - 1) * page_size
                paged_ratings = all_ratings[start : start + page_size]
            else:
                page = 1
                page_size = total_items or 10
                total_pages = 1
                paged_ratings = all_ratings

            self.send_json(
                200,
                {
                    "ratings": paged_ratings,
                    "summary": {
                        "count": total_items,
                        "overallAverage": overall_avg,
                        "byIndicator": by_indicator,
                    },
                    "pagination": {
                        "page": page,
                        "pageSize": page_size,
                        "totalItems": total_items,
                        "totalPages": total_pages,
                    },
                },
            )
            return

        if path == "/api/wa-bot/webhook":
            mode = (query.get("hub.mode", [""])[0] or "").strip()
            token = (query.get("hub.verify_token", [""])[0] or "").strip()
            challenge = (query.get("hub.challenge", [""])[0] or "").strip()
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cfg = get_wa_config(conn)
                    expected = str(cfg.get("webhook_verify_token") or DEFAULT_WA_VERIFY_TOKEN).strip()
                finally:
                    conn.close()
            if mode == "subscribe" and token and token == expected:
                body = challenge.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_json(403, {"error": "Webhook verify token tidak cocok."})
            return

        if path == "/api/wa-bot/status":
            tomorrow_default = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            date_str = (query.get("date", [tomorrow_default])[0] or tomorrow_default).strip()[:10]
            try:
                datetime.strptime(date_str, "%Y-%m-%d")
            except ValueError:
                date_str = tomorrow_default
            day_name, date_label, hours = format_date_id(date_str)
            webhook_url = f"{self.get_public_origin()}/api/wa-bot/webhook"
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cfg = get_wa_config(conn)
                    officers = get_officers_for_reminder_date(conn, date_str, cfg)
                    msgs = conn.execute(
                        "SELECT * FROM wa_chatbot_messages ORDER BY id DESC LIMIT 40"
                    ).fetchall()
                    confirmed = sum(1 for o in officers if o["confirmation_status"] == "Terkonfirmasi Hadir")
                    absent = sum(1 for o in officers if o["confirmation_status"] == "Berhalangan")
                    pending = max(0, len(officers) - confirmed - absent)
                    absent_alerts = [
                        {
                            "officer_id": o["officer_id"],
                            "full_name": o["full_name"],
                            "duty_date": date_str,
                            "note": o["confirmation_note"],
                        }
                        for o in officers
                        if o["confirmation_status"] == "Berhalangan"
                    ]
                    self.send_json(
                        200,
                        {
                            "config": serialize_wa_config(cfg),
                            "webhookUrl": webhook_url,
                            "targetDate": date_str,
                            "targetDayName": day_name,
                            "targetDateFormatted": date_label,
                            "serviceHours": hours,
                            "summary": {
                                "total": len(officers),
                                "confirmed": confirmed,
                                "absent": absent,
                                "pending": pending,
                            },
                            "absentAlerts": absent_alerts,
                            "officers": officers,
                            "messages": list(reversed([row_to_dict(m) for m in msgs])),
                        },
                    )
                finally:
                    conn.close()
            return

        if path == "/api/wa-bot/public-schedule":
            today_str = now_wib().strftime("%Y-%m-%d")
            tomorrow_str = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            t_day, t_label, t_hours = format_date_id(tomorrow_str)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cfg = get_wa_config(conn)
                    today_s = get_schedule_for_date(conn, today_str)
                    tom_s = get_schedule_for_date(conn, tomorrow_str)
                    st_row = conn.execute("SELECT value FROM app_state WHERE key = 'queue_state'").fetchone()
                    st_obj = json.loads(st_row["value"]) if st_row else build_default_state_dict()
                    self.send_json(
                        200,
                        {
                            "businessName": cfg.get("business_name") or DEFAULT_WA_BUSINESS_NAME,
                            "businessPhone": cfg.get("business_phone") or DEFAULT_WA_BUSINESS_PHONE,
                            "todayDate": today_str,
                            "todayOfficers": [n for n in (today_s.get("officer1_name"), today_s.get("officer2_name")) if n],
                            "tomorrowDate": tomorrow_str,
                            "tomorrowLabel": f"{t_day}, {t_label}",
                            "tomorrowHours": t_hours,
                            "tomorrowOfficers": [n for n in (tom_s.get("officer1_name"), tom_s.get("officer2_name")) if n],
                            "loketName": st_obj.get("loketName") or "LOKET 1",
                        },
                    )
                finally:
                    conn.close()
            return

        if path == "/api/wa-reminders":
            tomorrow_default = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            date_str = (query.get("date", [tomorrow_default])[0] or tomorrow_default).strip()[:10]
            try:
                datetime.strptime(date_str, "%Y-%m-%d")
            except ValueError:
                date_str = tomorrow_default
            day_name, date_label, hours = format_date_id(date_str)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cfg = get_wa_config(conn)
                    officers = get_officers_for_reminder_date(conn, date_str, cfg)
                    logs = conn.execute(
                        "SELECT * FROM wa_reminder_logs ORDER BY created_at DESC, id DESC LIMIT 40"
                    ).fetchall()
                    self.send_json(
                        200,
                        {
                            "config": serialize_wa_config(cfg),
                            "targetDate": date_str,
                            "targetDayName": day_name,
                            "targetDateFormatted": date_label,
                            "serviceHours": hours,
                            "officers": officers,
                            "logs": [row_to_dict(r) for r in logs],
                        },
                    )
                finally:
                    conn.close()
            return

        if path == "/api/ratings/monthly-recap":
            month_str = (query.get("month", [""])[0] or now_wib().strftime("%Y-%m")).strip()
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    recap = compute_monthly_best_officers(conn, month_str)
                    self.send_json(200, recap)
                finally:
                    conn.close()
            return

        if path == "/api/ratings/monthly-recap.csv":
            month_str = (query.get("month", [""])[0] or now_wib().strftime("%Y-%m")).strip()
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    recap = compute_monthly_best_officers(conn, month_str)
                finally:
                    conn.close()
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow([
                "Peringkat",
                "Nama Petugas",
                "NIP",
                "Jabatan",
                "Hari Piket",
                "Jumlah Penilaian",
                "Skor Bintang 5",
                "Rata-rata Skor (1-5)",
                "Tingkat Kepuasan (%)",
                "Indeks Kinerja Berbobot",
                "Predikat",
            ])
            for item in recap["rankings"]:
                writer.writerow([
                    item["rank"] if item["rank"] is not None else "-",
                    item["full_name"],
                    item["nip"],
                    item["position"],
                    item["duty_days"],
                    item["rating_count"],
                    item["five_star_count"],
                    f"{item['avg_score']:.2f}",
                    f"{item['satisfaction_pct']:.1f}",
                    f"{item['weighted_score']:.2f}",
                    item["predicate"],
                ])
            csv_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
            self.send_bytes(200, "text/csv; charset=utf-8", csv_bytes, f"rekap_petugas_terbaik_{recap['month']}.csv")
            return

        if path == "/api/tts/status":
            self.send_json(
                200,
                {
                    "ok": True,
                    "engine": "edge-neural-ai" if EDGE_TTS_AVAILABLE else "fallback",
                    "defaultVoice": DEFAULT_TTS_VOICE,
                    "voices": AI_TTS_VOICES,
                },
            )
            return

        self.send_json(404, {"error": "API endpoint tidak ditemukan"})

    def handle_api_post(self, path):
        ensure_db_ready()
        try:
            data = self.read_json_body()
        except ValueError:
            self.send_json(400, {"error": "Payload JSON tidak valid"})
            return

        if path == "/api/auth/login":
            username = str(data.get("username", "")).strip().lower()
            password = str(data.get("password", "")).strip()
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    row = conn.execute(
                        "SELECT * FROM users WHERE LOWER(username) = ? AND active = 1",
                        (username,),
                    ).fetchone()
                finally:
                    conn.close()
            if not row or row["password"] != password:
                self.send_json(401, {"ok": False, "error": "Username atau kata sandi salah."})
                return
            roles = json.loads(row["roles_json"])
            self.send_json(
                200,
                {
                    "ok": True,
                    "user": {
                        "id": row["id"],
                        "username": row["username"],
                        "full_name": row["full_name"],
                        "nip": row["nip"],
                        "email": row["email"],
                        "roles": roles,
                    },
                },
            )
            return

        if path == "/api/guestbook":
            full_name = str(data.get("full_name", "")).strip()
            whatsapp = str(data.get("whatsapp", "")).strip()
            address = str(data.get("address", "")).strip()
            purpose = str(data.get("purpose", "")).strip()
            gender = str(data.get("gender", "")).strip()
            occupation = str(data.get("occupation", "")).strip()
            age_raw = data.get("age")
            signature_data = str(data.get("signature_data", "")).strip()
            ticket_code = str(data.get("ticket_code", "")).strip().upper()
            service_name = str(data.get("service_name", "")).strip()

            try:
                age_val = int(age_raw) if age_raw not in (None, "") else None
            except (TypeError, ValueError):
                age_val = None

            if not all([full_name, whatsapp, address, purpose, gender, occupation, signature_data]) or age_val is None:
                self.send_json(400, {"error": "Seluruh data biodata (termasuk jenis kelamin, usia, pekerjaan, dan tanda tangan) wajib diisi."})
                return

            now_ms = int(time.time() * 1000)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cur = conn.cursor()
                    cur.execute(
                        """
                        INSERT INTO guestbook
                        (ticket_code, service_name, full_name, whatsapp, address, purpose, gender, age, occupation, signature_data, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (ticket_code, service_name, full_name, whatsapp, address, purpose, gender, age_val, occupation, signature_data, now_ms),
                    )
                    commit_db(conn)
                    row = conn.execute("SELECT * FROM guestbook WHERE id = ?", (cur.lastrowid,)).fetchone()
                    self.send_json(201, {"ok": True, "entry": row_to_dict(row)})
                finally:
                    conn.close()
            return

        if path == "/api/officers":
            try:
                v = validate_officer_payload(data, existing=None, has_linked_user=False)
            except ValueError as exc:
                self.send_json(400, {"error": str(exc)})
                return
            now_ms = int(time.time() * 1000)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    dup_nip = conn.execute("SELECT id FROM officers WHERE nip = ?", (v["nip"],)).fetchone()
                    if dup_nip:
                        self.send_json(400, {"error": "NIP petugas sudah terdaftar."})
                        return
                    dup_user = conn.execute(
                        "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
                        (v["username"],),
                    ).fetchone()
                    if dup_user:
                        self.send_json(400, {"error": "Username sudah digunakan oleh akun lain. Gunakan username berbeda."})
                        return
                    cur = conn.cursor()
                    cur.execute(
                        "INSERT INTO officers (full_name, nip, email, position, whatsapp, username, roles_json, photo_data, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
                        (
                            v["full_name"],
                            v["nip"],
                            v["email"],
                            v["position"],
                            v["whatsapp"],
                            v["username"],
                            v["roles_json"],
                            v["photo_data"],
                            now_ms,
                        ),
                    )
                    conn.execute(
                        "INSERT INTO users (username, password, full_name, nip, email, roles_json, active) VALUES (?, ?, ?, ?, ?, ?, 1)",
                        (
                            v["username"],
                            v["password"],
                            v["full_name"],
                            v["nip"],
                            v["email"],
                            v["roles_json"],
                        ),
                    )
                    commit_db(conn)
                    row = conn.execute("SELECT * FROM officers WHERE id = ?", (cur.lastrowid,)).fetchone()
                    self.send_json(201, {"ok": True, "officer": officer_to_dict(row)})
                except DB_INTEGRITY_ERRORS:
                    conn.rollback()
                    self.send_json(400, {"error": "NIP atau username sudah terdaftar."})
                finally:
                    conn.close()
            return

        if path == "/api/schedule/replace-today":
            slot = int(data.get("slot", 1) or 1)
            rep_id_raw = data.get("replacement_officer_id")
            reason = str(data.get("reason", "")).strip()
            replaced_by = str(data.get("replaced_by", "Admin")).strip()
            if slot not in (1, 2) or not rep_id_raw or not reason:
                self.send_json(400, {"error": "Slot petugas (1/2), petugas pengganti, dan alasan penggantian wajib diisi."})
                return
            rep_id = int(rep_id_raw)
            today_str = now_wib().strftime("%Y-%m-%d")
            now_ms = int(time.time() * 1000)

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    rep_off = conn.execute("SELECT * FROM officers WHERE id = ?", (rep_id,)).fetchone()
                    if not rep_off:
                        self.send_json(404, {"error": "Petugas pengganti tidak ditemukan."})
                        return

                    cur_sched = conn.execute("SELECT * FROM duty_schedules WHERE duty_date = ?", (today_str,)).fetchone()
                    o1_id = cur_sched["officer1_id"] if cur_sched else None
                    o2_id = cur_sched["officer2_id"] if cur_sched else None
                    orig_id = o1_id if slot == 1 else o2_id
                    orig_name = ""
                    if orig_id:
                        orig_row = conn.execute("SELECT full_name FROM officers WHERE id = ?", (orig_id,)).fetchone()
                        orig_name = orig_row["full_name"] if orig_row else ""

                    if slot == 1:
                        o1_id = rep_id
                    else:
                        o2_id = rep_id

                    conn.execute(
                        """
                        INSERT INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(duty_date) DO UPDATE SET
                            officer1_id = excluded.officer1_id,
                            officer2_id = excluded.officer2_id,
                            updated_at = excluded.updated_at
                        """,
                        (today_str, o1_id, o2_id, now_ms),
                    )
                    cur = conn.cursor()
                    cur.execute(
                        """
                        INSERT INTO duty_replacements
                        (duty_date, slot, original_officer_id, original_officer_name, replacement_officer_id, replacement_officer_name, reason, replaced_by, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (today_str, slot, orig_id, orig_name, rep_id, rep_off["full_name"], reason, replaced_by, now_ms),
                    )
                    sync_today_officers_to_state(conn)
                    commit_db(conn)
                    today_updated = get_schedule_for_date(conn, today_str)
                    rep_record = row_to_dict(
                        conn.execute("SELECT * FROM duty_replacements WHERE id = ?", (cur.lastrowid,)).fetchone()
                    )
                    self.send_json(200, {"ok": True, "today": today_updated, "replacement": rep_record})
                finally:
                    conn.close()
            return

        if path == "/api/schedule/import-xlsx":
            content_b64 = str(data.get("contentBase64", "")).strip()
            if not content_b64:
                self.send_json(400, {"error": "File Excel kosong atau tidak terbaca."})
                return
            if "," in content_b64:
                content_b64 = content_b64.split(",", 1)[1]
            try:
                raw_bytes = base64.b64decode(content_b64)
                wb = load_workbook(io.BytesIO(raw_bytes), data_only=True)
                ws = wb["Jadwal_Piket"] if "Jadwal_Piket" in wb.sheetnames else wb.active
            except Exception as exc:
                self.send_json(400, {"error": f"Gagal membaca file Excel (.xlsx): {exc}"})
                return

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    officers = conn.execute("SELECT * FROM officers WHERE active = 1").fetchall()
                    lookup = {}
                    for o in officers:
                        lookup[str(o["nip"]).strip().lower()] = o["id"]
                        lookup[str(o["full_name"]).strip().lower()] = o["id"]

                    imported = 0
                    skipped = 0
                    warnings = []
                    now_ms = int(time.time() * 1000)

                    for row_idx, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
                        if not row or not row[0]:
                            continue
                        raw_date = row[0]
                        if isinstance(raw_date, datetime):
                            date_str = raw_date.strftime("%Y-%m-%d")
                        else:
                            date_str = str(raw_date).strip()[:10]
                        try:
                            datetime.strptime(date_str, "%Y-%m-%d")
                        except ValueError:
                            skipped += 1
                            warnings.append(f"Baris {row_idx}: format tanggal '{raw_date}' tidak valid.")
                            continue

                        p1_raw = str(row[2] if len(row) > 2 and row[2] is not None else "").strip()
                        p2_raw = str(row[3] if len(row) > 3 and row[3] is not None else "").strip()
                        if not p1_raw and not p2_raw:
                            continue

                        o1_id = lookup.get(p1_raw.lower()) if p1_raw else None
                        o2_id = lookup.get(p2_raw.lower()) if p2_raw else None
                        if p1_raw and not o1_id:
                            warnings.append(f"Baris {row_idx} ({date_str}): Petugas 1 '{p1_raw}' tidak ditemukan.")
                        if p2_raw and not o2_id:
                            warnings.append(f"Baris {row_idx} ({date_str}): Petugas 2 '{p2_raw}' tidak ditemukan.")
                        if not o1_id and not o2_id:
                            skipped += 1
                            continue

                        conn.execute(
                            """
                            INSERT INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at)
                            VALUES (?, ?, ?, ?)
                            ON CONFLICT(duty_date) DO UPDATE SET
                                officer1_id = excluded.officer1_id,
                                officer2_id = excluded.officer2_id,
                                updated_at = excluded.updated_at
                            """,
                            (date_str, o1_id, o2_id, now_ms),
                        )
                        imported += 1

                    sync_today_officers_to_state(conn)
                    commit_db(conn)
                    self.send_json(
                        200,
                        {"ok": True, "importedCount": imported, "skippedCount": skipped, "warnings": warnings[:15]},
                    )
                finally:
                    conn.close()
            return

        if path == "/api/indicators":
            title = str(data.get("title", "")).strip()
            if not title:
                self.send_json(400, {"error": "Judul indikator wajib diisi."})
                return
            description = str(data.get("description", "")).strip()
            sort_order = int(data.get("sort_order", 1) or 1)
            active = 1 if data.get("active", True) else 0
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cur = conn.cursor()
                    cur.execute(
                        "INSERT INTO rating_indicators (sort_order, title, description, active) VALUES (?, ?, ?, ?)",
                        (sort_order, title, description, active),
                    )
                    commit_db(conn)
                    row = conn.execute("SELECT * FROM rating_indicators WHERE id = ?", (cur.lastrowid,)).fetchone()
                    self.send_json(201, {"ok": True, "indicator": row_to_dict(row)})
                finally:
                    conn.close()
            return

        if path == "/api/ratings":
            scores = data.get("scores")
            if not isinstance(scores, dict) or len(scores) == 0:
                self.send_json(400, {"error": "Nilai penilaian indikator harus diisi."})
                return
            clean_scores = {}
            vals = []
            for k, v in scores.items():
                try:
                    num = int(v)
                except (TypeError, ValueError):
                    self.send_json(400, {"error": "Nilai skor tidak valid."})
                    return
                if num < 1 or num > 5:
                    self.send_json(400, {"error": "Nilai skor harus antara 1 sampai 5."})
                    return
                clean_scores[str(k)] = num
                vals.append(num)

            avg_score = round(sum(vals) / len(vals), 2)
            ticket_code = str(data.get("ticket_code", "")).strip().upper()
            visitor_name = str(data.get("visitor_name", "")).strip()
            officer_name = str(data.get("officer_name", "")).strip()
            comment = str(data.get("comment", "")).strip()
            now_ms = int(time.time() * 1000)

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cur = conn.cursor()
                    cur.execute(
                        """
                        INSERT INTO service_ratings
                        (ticket_code, visitor_name, officer_name, scores_json, average_score, comment, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (ticket_code, visitor_name, officer_name, json.dumps(clean_scores), avg_score, comment, now_ms),
                    )
                    commit_db(conn)
                    row = conn.execute("SELECT * FROM service_ratings WHERE id = ?", (cur.lastrowid,)).fetchone()
                    self.send_json(201, {"ok": True, "rating": row_to_dict(row)})
                finally:
                    conn.close()
            return

        if path == "/api/wa-bot/webhook":
            phone, text, channel = extract_webhook_message(data)
            duty_hint = str(data.get("duty_date") or "").strip()[:10]
            if not phone or not text:
                self.send_json(200, {"ok": True, "ignored": True, "reason": "Tidak ada pesan teks masuk."})
                return
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    res = process_wa_chatbot_inbound(
                        conn,
                        phone,
                        text,
                        channel=channel,
                        duty_date_hint=duty_hint,
                        auto_dispatch_reply=(channel != "simulator"),
                    )
                finally:
                    conn.close()
            self.send_json(200, res)
            return

        if path == "/api/wa-bot/run-automation":
            tomorrow_default = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            duty_date = str(data.get("duty_date") or tomorrow_default).strip()[:10]
            stage = str(data.get("stage") or "h1").strip().lower()
            if stage not in ("auto", "h1", "followup"):
                stage = "h1"
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    results = run_wa_chatbot_automation(
                        conn,
                        force=True,
                        target_date=duty_date,
                        allow_simulate=True,
                        stage=stage,
                    )
                finally:
                    conn.close()
            self.send_json(200, {"ok": True, "duty_date": duty_date, "stage": stage, "results": results})
            return

        if path == "/api/wa-reminders/send":
            tomorrow_default = (now_wib() + timedelta(days=1)).strftime("%Y-%m-%d")
            duty_date = str(data.get("duty_date") or tomorrow_default).strip()[:10]
            try:
                datetime.strptime(duty_date, "%Y-%m-%d")
            except ValueError:
                self.send_json(400, {"error": "Format tanggal piket harus YYYY-MM-DD."})
                return
            mode = str(data.get("mode") or "wa_web").strip()
            target_off = data.get("officer_id", "all")
            custom_msg = str(data.get("custom_message") or "").strip()
            sent_by = str(data.get("sent_by") or "Admin").strip()
            now_ms = int(time.time() * 1000)

            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cfg = get_wa_config(conn)
                    officers = get_officers_for_reminder_date(conn, duty_date, cfg)
                    if not officers:
                        self.send_json(404, {"error": f"Belum ada petugas terjadwal pada tanggal {duty_date}."})
                        return
                    if str(target_off) != "all":
                        try:
                            target_id = int(target_off)
                        except (TypeError, ValueError):
                            self.send_json(400, {"error": "ID petugas tidak valid."})
                            return
                        officers = [o for o in officers if o["officer_id"] == target_id]
                        if not officers:
                            self.send_json(404, {"error": "Petugas tidak ditemukan pada jadwal tanggal tersebut."})
                            return

                    results = []
                    sender_phone = cfg.get("business_phone") or DEFAULT_WA_BUSINESS_PHONE
                    for off in officers:
                        msg_text = custom_msg if (custom_msg and len(officers) == 1) else off["message_preview"]
                        if mode == "api":
                            ok, detail = dispatch_wa_api_message(cfg, off["whatsapp"], msg_text)
                            status_lbl = "Terkirim" if ok else "Gagal"
                            channel_lbl = "API Meta Cloud" if cfg.get("provider") == "meta_cloud_api" else "API Gateway WA Bisnis"
                        else:
                            ok = bool(off["whatsapp_normalized"])
                            status_lbl = "Dibuka di WA Bisnis" if ok else "Gagal"
                            detail = "Siap dikirim melalui WhatsApp Bisnis Web/Aplikasi." if ok else "Nomor WhatsApp petugas belum valid."
                            channel_lbl = "WA Bisnis Web/App"

                        wa_url = build_wa_me_url(off["whatsapp_normalized"], msg_text)
                        conn.execute(
                            """
                            INSERT INTO wa_reminder_logs
                            (duty_date, officer_id, officer_name, officer_whatsapp, sender_whatsapp, channel, status, detail, message_text, sent_by, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                duty_date,
                                off["officer_id"],
                                off["full_name"],
                                off["whatsapp"],
                                sender_phone,
                                channel_lbl,
                                status_lbl,
                                detail,
                                msg_text,
                                sent_by,
                                now_ms,
                            ),
                        )
                        results.append(
                            {
                                "officer_id": off["officer_id"],
                                "full_name": off["full_name"],
                                "whatsapp": off["whatsapp"],
                                "ok": ok,
                                "status": status_lbl,
                                "detail": detail,
                                "wa_url": wa_url,
                            }
                        )
                    commit_db(conn)
                    self.send_json(200, {"ok": any(r["ok"] for r in results), "results": results})
                finally:
                    conn.close()
            return

        if path == "/api/tts":
            text = data.get("text", "")
            voice = data.get("voice", DEFAULT_TTS_VOICE)
            rate = data.get("rate", "-4%")
            try:
                audio_bytes, engine, used_voice, is_hit = synthesize_ai_tts_mp3(text, voice, rate)
            except ValueError as exc:
                self.send_json(400, {"ok": False, "error": str(exc)})
                return
            except Exception as exc:
                self.send_json(503, {"ok": False, "error": str(exc)})
                return
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(len(audio_bytes)))
            self.send_header("X-TTS-Engine", engine)
            self.send_header("X-TTS-Voice", used_voice)
            self.send_header("X-TTS-Cache", "hit" if is_hit else "miss")
            self.end_headers()
            self.wfile.write(audio_bytes)
            return

        self.send_json(404, {"error": "API endpoint tidak ditemukan"})

    def handle_api_put(self, path):
        ensure_db_ready()
        try:
            data = self.read_json_body()
        except ValueError:
            self.send_json(400, {"error": "Payload JSON tidak valid"})
            return

        if path == "/api/state":
            state_obj = data.get("state", data)
            if not isinstance(state_obj, dict):
                self.send_json(400, {"error": "State harus berupa objek JSON."})
                return
            state_obj, _ = apply_1700_reset_if_needed(state_obj)
            now_ms = int(time.time() * 1000)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    upsert_completed_history(conn, state_obj)
                    conn.execute(
                        """
                        INSERT INTO app_state (key, value, updated_at)
                        VALUES ('queue_state', ?, ?)
                        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                        """,
                        (json.dumps(state_obj, ensure_ascii=False), now_ms),
                    )
                    commit_db(conn)
                finally:
                    conn.close()
            self.send_json(200, {"ok": True, "cycleKey": state_obj.get("cycleKey")})
            return

        if path.startswith("/api/officers/"):
            id_str = path.rsplit("/", 1)[-1]
            if not id_str.isdigit():
                self.send_json(400, {"error": "ID petugas tidak valid."})
                return
            off_id = int(id_str)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    existing = conn.execute("SELECT * FROM officers WHERE id = ?", (off_id,)).fetchone()
                    if not existing:
                        self.send_json(404, {"error": "Petugas tidak ditemukan."})
                        return

                    ex_user = str(existing["username"] or "").strip().lower()
                    linked_user = None
                    if ex_user:
                        linked_user = conn.execute(
                            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1",
                            (ex_user,),
                        ).fetchone()
                    if not linked_user and existing["nip"]:
                        linked_user = conn.execute(
                            "SELECT * FROM users WHERE nip = ? AND (LOWER(username) != 'admin' OR ? = 'admin') LIMIT 1",
                            (existing["nip"], ex_user),
                        ).fetchone()
                    if not linked_user and existing["email"]:
                        linked_user = conn.execute(
                            "SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND (LOWER(username) != 'admin' OR ? = 'admin') LIMIT 1",
                            (existing["email"], ex_user),
                        ).fetchone()

                    try:
                        v = validate_officer_payload(data, existing=existing, has_linked_user=bool(linked_user))
                    except ValueError as exc:
                        self.send_json(400, {"error": str(exc)})
                        return

                    dup_nip = conn.execute(
                        "SELECT id FROM officers WHERE nip = ? AND id != ?",
                        (v["nip"], off_id),
                    ).fetchone()
                    if dup_nip:
                        self.send_json(400, {"error": "NIP petugas sudah digunakan petugas lain."})
                        return

                    if v["username"]:
                        if linked_user:
                            dup_user = conn.execute(
                                "SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?",
                                (v["username"], linked_user["id"]),
                            ).fetchone()
                        else:
                            dup_user = conn.execute(
                                "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
                                (v["username"],),
                            ).fetchone()
                        if dup_user:
                            self.send_json(400, {"error": "Username sudah digunakan oleh akun lain."})
                            return

                    conn.execute(
                        """
                        UPDATE officers
                        SET full_name = ?, nip = ?, email = ?, position = ?, whatsapp = ?, username = ?, roles_json = ?, photo_data = ?
                        WHERE id = ?
                        """,
                        (
                            v["full_name"],
                            v["nip"],
                            v["email"],
                            v["position"],
                            v["whatsapp"],
                            v["username"],
                            v["roles_json"],
                            v["photo_data"],
                            off_id,
                        ),
                    )
                    if linked_user:
                        next_username = v["username"] or linked_user["username"]
                        if v["password"]:
                            conn.execute(
                                "UPDATE users SET username = ?, password = ?, full_name = ?, nip = ?, email = ?, roles_json = ? WHERE id = ?",
                                (next_username, v["password"], v["full_name"], v["nip"], v["email"], v["roles_json"], linked_user["id"]),
                            )
                        else:
                            conn.execute(
                                "UPDATE users SET username = ?, full_name = ?, nip = ?, email = ?, roles_json = ? WHERE id = ?",
                                (next_username, v["full_name"], v["nip"], v["email"], v["roles_json"], linked_user["id"]),
                            )
                    elif v["username"] and v["password"]:
                        conn.execute(
                            "INSERT INTO users (username, password, full_name, nip, email, roles_json, active) VALUES (?, ?, ?, ?, ?, ?, 1)",
                            (v["username"], v["password"], v["full_name"], v["nip"], v["email"], v["roles_json"]),
                        )

                    sync_today_officers_to_state(conn)
                    commit_db(conn)
                    updated = conn.execute("SELECT * FROM officers WHERE id = ?", (off_id,)).fetchone()
                    self.send_json(200, {"ok": True, "officer": officer_to_dict(updated)})
                except DB_INTEGRITY_ERRORS:
                    conn.rollback()
                    self.send_json(400, {"error": "NIP atau username sudah digunakan petugas lain."})
                finally:
                    conn.close()
            return

        if path.startswith("/api/schedule/"):
            date_str = path.rsplit("/", 1)[-1]
            try:
                datetime.strptime(date_str, "%Y-%m-%d")
            except ValueError:
                self.send_json(400, {"error": "Format tanggal harus YYYY-MM-DD."})
                return
            o1 = int(data["officer1_id"]) if data.get("officer1_id") else None
            o2 = int(data["officer2_id"]) if data.get("officer2_id") else None
            now_ms = int(time.time() * 1000)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    conn.execute(
                        """
                        INSERT INTO duty_schedules (duty_date, officer1_id, officer2_id, updated_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(duty_date) DO UPDATE SET
                            officer1_id = excluded.officer1_id,
                            officer2_id = excluded.officer2_id,
                            updated_at = excluded.updated_at
                        """,
                        (date_str, o1, o2, now_ms),
                    )
                    if date_str == now_wib().strftime("%Y-%m-%d"):
                        sync_today_officers_to_state(conn)
                    commit_db(conn)
                    sched = get_schedule_for_date(conn, date_str)
                    self.send_json(200, {"ok": True, "schedule": sched})
                finally:
                    conn.close()
            return

        if path.startswith("/api/indicators/"):
            id_str = path.rsplit("/", 1)[-1]
            if not id_str.isdigit():
                self.send_json(400, {"error": "ID indikator tidak valid."})
                return
            ind_id = int(id_str)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    existing = conn.execute("SELECT * FROM rating_indicators WHERE id = ?", (ind_id,)).fetchone()
                    if not existing:
                        self.send_json(404, {"error": "Indikator tidak ditemukan."})
                        return
                    title = str(data.get("title", existing["title"])).strip() or existing["title"]
                    description = str(data.get("description", existing["description"])).strip()
                    sort_order = int(data.get("sort_order", existing["sort_order"]) or existing["sort_order"])
                    active_val = data.get("active", existing["active"])
                    active = 1 if bool(int(active_val) if isinstance(active_val, (int, str)) and str(active_val).isdigit() else active_val) else 0
                    conn.execute(
                        "UPDATE rating_indicators SET title = ?, description = ?, sort_order = ?, active = ? WHERE id = ?",
                        (title, description, sort_order, active, ind_id),
                    )
                    commit_db(conn)
                    updated = conn.execute("SELECT * FROM rating_indicators WHERE id = ?", (ind_id,)).fetchone()
                    self.send_json(200, {"ok": True, "indicator": row_to_dict(updated)})
                finally:
                    conn.close()
            return

        if path == "/api/wa-reminders/config":
            now_ms = int(time.time() * 1000)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    existing = get_wa_config(conn)
                    b_name = str(data.get("business_name", existing["business_name"])).strip() or DEFAULT_WA_BUSINESS_NAME
                    b_phone = str(data.get("business_phone", existing["business_phone"])).strip()
                    if not normalize_wa_number(b_phone):
                        self.send_json(400, {"error": "Nomor WhatsApp Bisnis BPS Jaksel tidak valid."})
                        return
                    provider = str(data.get("provider", existing["provider"])).strip()
                    if provider not in ("wa_web", "meta_cloud_api", "custom_gateway"):
                        provider = "wa_web"
                    api_url = str(data.get("api_url", existing["api_url"])).strip()
                    phone_number_id = str(data.get("phone_number_id", existing["phone_number_id"])).strip()
                    if data.get("clear_api_token"):
                        api_token = ""
                    else:
                        new_tok = str(data.get("api_token") or "").strip()
                        api_token = new_tok if new_tok else (existing["api_token"] or "")
                    auto_enabled = 1 if data.get("auto_send_enabled") else 0
                    auto_time = str(data.get("auto_send_time", existing["auto_send_time"])).strip() or "16:00"
                    if not re.match(r"^\d{2}:\d{2}$", auto_time):
                        auto_time = "16:00"
                    followup_enabled = 1 if data.get("followup_enabled", existing.get("followup_enabled", 1)) else 0
                    followup_time = str(data.get("followup_time", existing.get("followup_time") or "19:00")).strip() or "19:00"
                    if not re.match(r"^\d{2}:\d{2}$", followup_time):
                        followup_time = "19:00"
                    chatbot_enabled = 1 if data.get("chatbot_enabled", existing.get("chatbot_enabled", 1)) else 0
                    verify_token = str(data.get("webhook_verify_token", existing.get("webhook_verify_token") or DEFAULT_WA_VERIFY_TOKEN)).strip() or DEFAULT_WA_VERIFY_TOKEN
                    msg_tpl = str(data.get("message_template", existing["message_template"])).strip() or DEFAULT_WA_REMINDER_TEMPLATE

                    conn.execute(
                        """
                        INSERT INTO wa_reminder_config
                        (id, business_name, business_phone, provider, api_url, phone_number_id, api_token, auto_send_enabled, auto_send_time, followup_enabled, followup_time, chatbot_enabled, webhook_verify_token, message_template, updated_at)
                        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET
                            business_name = excluded.business_name,
                            business_phone = excluded.business_phone,
                            provider = excluded.provider,
                            api_url = excluded.api_url,
                            phone_number_id = excluded.phone_number_id,
                            api_token = excluded.api_token,
                            auto_send_enabled = excluded.auto_send_enabled,
                            auto_send_time = excluded.auto_send_time,
                            followup_enabled = excluded.followup_enabled,
                            followup_time = excluded.followup_time,
                            chatbot_enabled = excluded.chatbot_enabled,
                            webhook_verify_token = excluded.webhook_verify_token,
                            message_template = excluded.message_template,
                            updated_at = excluded.updated_at
                        """,
                        (b_name, b_phone, provider, api_url, phone_number_id, api_token, auto_enabled, auto_time, followup_enabled, followup_time, chatbot_enabled, verify_token, msg_tpl, now_ms),
                    )
                    commit_db(conn)
                    updated = get_wa_config(conn)
                    self.send_json(200, {"ok": True, "config": serialize_wa_config(updated)})
                finally:
                    conn.close()
            return

        self.send_json(404, {"error": "API endpoint tidak ditemukan"})

    def handle_api_delete(self, path):
        ensure_db_ready()
        if path.startswith("/api/guestbook/"):
            id_str = path.rsplit("/", 1)[-1]
            if not id_str.isdigit():
                self.send_json(400, {"error": "ID tidak valid."})
                return
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cur = conn.execute("DELETE FROM guestbook WHERE id = ?", (int(id_str),))
                    commit_db(conn)
                    if cur.rowcount == 0:
                        self.send_json(404, {"error": "Data pengunjung tidak ditemukan."})
                        return
                finally:
                    conn.close()
            self.send_json(200, {"ok": True})
            return

        if path.startswith("/api/officers/"):
            id_str = path.rsplit("/", 1)[-1]
            if not id_str.isdigit():
                self.send_json(400, {"error": "ID petugas tidak valid."})
                return
            off_id = int(id_str)
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    existing = conn.execute("SELECT * FROM officers WHERE id = ?", (off_id,)).fetchone()
                    if not existing:
                        self.send_json(404, {"error": "Petugas tidak ditemukan."})
                        return
                    conn.execute("UPDATE duty_schedules SET officer1_id = NULL WHERE officer1_id = ?", (off_id,))
                    conn.execute("UPDATE duty_schedules SET officer2_id = NULL WHERE officer2_id = ?", (off_id,))
                    conn.execute("DELETE FROM officers WHERE id = ?", (off_id,))
                    ex_user = str(existing["username"] or "").strip().lower()
                    ex_nip = str(existing["nip"] or "").strip()
                    if ex_user and ex_user != "admin":
                        conn.execute("DELETE FROM users WHERE LOWER(username) = LOWER(?) AND LOWER(username) != 'admin'", (ex_user,))
                    elif ex_nip:
                        conn.execute("DELETE FROM users WHERE nip = ? AND LOWER(username) != 'admin'", (ex_nip,))
                    sync_today_officers_to_state(conn)
                    commit_db(conn)
                finally:
                    conn.close()
            self.send_json(200, {"ok": True})
            return

        if path.startswith("/api/indicators/"):
            id_str = path.rsplit("/", 1)[-1]
            if not id_str.isdigit():
                self.send_json(400, {"error": "ID tidak valid."})
                return
            with DB_LOCK:
                conn = get_db_connection()
                try:
                    cur = conn.execute("DELETE FROM rating_indicators WHERE id = ?", (int(id_str),))
                    commit_db(conn)
                    if cur.rowcount == 0:
                        self.send_json(404, {"error": "Indikator tidak ditemukan."})
                        return
                finally:
                    conn.close()
            self.send_json(200, {"ok": True})
            return

        self.send_json(404, {"error": "API endpoint tidak ditemukan"})


def main():
    global SERVER_PORT
    SERVER_PORT = int(os.environ.get("PORT", sys.argv[1] if len(sys.argv) > 1 else 8080))
    init_db()
    start_reset_watcher()
    lan_ip = get_lan_ip()
    server = ThreadingHTTPServer(("0.0.0.0", SERVER_PORT), KioskRequestHandler)
    print("============================================================")
    print(" PASTI JAKSEL - BPS Jakarta Selatan Kiosk & Database Server")
    print(f" Kiosk    : http://localhost:{SERVER_PORT}/index.html")
    print(f" Display  : http://localhost:{SERVER_PORT}/display.html")
    print(f" Operator : http://localhost:{SERVER_PORT}/operator.html")
    print(f" Admin    : http://localhost:{SERVER_PORT}/admin.html")
    print(f" Visitor  : http://{lan_ip}:{SERVER_PORT}/visitor.html")
    print(f" Database : {'Neon PostgreSQL' if is_postgres_enabled() else DB_PATH}")
    print(" Reset Antrian Otomatis: Setiap hari pukul 17:00 WIB")
    print("============================================================")
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
