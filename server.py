#!/usr/bin/env python3
"""
YouTube Downloader Backend (yt-dlp + Flask)
Run: python server.py
Then open: http://localhost:5000
"""

import os
import re
import sys
import threading
import subprocess
import json
import mimetypes
from pathlib import Path
from flask import Flask, request, jsonify, send_file, after_this_request, Response
from flask_cors import CORS

# Force UTF-8 output for Windows console support
try:
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    if hasattr(sys.stderr, 'reconfigure'):
        sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass


app = Flask(__name__, static_folder=".")
CORS(app)

DOWNLOAD_DIR = str(Path.home() / "Downloads" / "KDownload")
try:
    os.makedirs(DOWNLOAD_DIR, exist_ok=True)
except Exception:
    DOWNLOAD_DIR = str(Path(__file__).resolve().parent / "downloads")
    os.makedirs(DOWNLOAD_DIR, exist_ok=True)

# Track active downloads: { task_id: { status, progress, filename, error } }
tasks = {}
task_lock = threading.Lock()

import shutil

import urllib.parse

# Resolve yt-dlp command. If yt-dlp executable isn't on path, try python module.
YT_DLP_CMD = ["yt-dlp"]
if not shutil.which("yt-dlp"):
    try:
        import yt_dlp
        YT_DLP_CMD = [sys.executable, "-m", "yt_dlp"]
    except ImportError:
        pass

# Resolve ffmpeg executable absolute path
_APP_DIR = os.path.dirname(sys.executable) if getattr(sys, "frozen", False) else os.path.dirname(os.path.abspath(__file__))
_ENV_FFMPEG = os.environ.get("FFMPEG_PATH", "").strip()
FFMPEG_PATH = None
for _cand in [
    _ENV_FFMPEG,
    os.path.join(_APP_DIR, "ffmpeg.exe"),
    os.path.join(_APP_DIR, "..", "ffmpeg.exe"),
    shutil.which("ffmpeg"),
    os.path.abspath("ffmpeg.exe") if os.path.exists("ffmpeg.exe") else None,
]:
    if _cand and os.path.isfile(_cand):
        FFMPEG_PATH = os.path.abspath(_cand)
        break

FFMPEG_DIR = os.path.dirname(FFMPEG_PATH) if FFMPEG_PATH else None

YTDLP_COMMON_OPTS = {
    "nocheckcertificate": True,
    "quiet": True,
    "no_warnings": True,
    "noplaylist": True,
}
if shutil.which("node"):
    YTDLP_COMMON_OPTS["js_runtimes"] = {"node": {}}
    YTDLP_COMMON_OPTS["remote_components"] = ["ejs:github"]

# ── Cookie / auth support ────────────────────────────────────────────────────
# Place a Netscape-format cookies file at this path to bypass IP restrictions
# (TikTok Short Drama, region-locked Facebook, Instagram login-wall, etc.)
# Export cookies using the browser extension "Get cookies.txt LOCALLY".
_PROJECT_ROOT = os.environ.get("KDOWNLOAD_DATA_DIR") or _APP_DIR
COOKIES_FILE = os.path.join(_PROJECT_ROOT, "cookies.txt")
TIKTOK_COOKIES_FILE = os.path.join(_PROJECT_ROOT, "tiktok_cookies.txt")


def _apply_cookies(ydl_opts: dict, url: str = "") -> dict:
    """Inject cookies file into yt-dlp opts when available."""
    # TikTok-specific cookies file takes priority for TikTok URLs
    if "tiktok.com" in url.lower() and os.path.exists(TIKTOK_COOKIES_FILE):
        ydl_opts["cookiefile"] = TIKTOK_COOKIES_FILE
    elif os.path.exists(COOKIES_FILE):
        ydl_opts["cookiefile"] = COOKIES_FILE
    return ydl_opts


def _is_ip_blocked_error(err: Exception) -> bool:
    """Return True when the error is a TikTok / platform IP-block message."""
    s = str(err).lower()
    return any(phrase in s for phrase in [
        "ip address is blocked", "10204", "blocked from accessing",
        "geo restrict", "not available in your country",
        "this content is not available", "account is private",
    ])


def extract_clean_url(text: str) -> str:
    """Extract standard URL if surrounded by extra text or mobile share wrappers."""
    if not text:
        return ""
    text = str(text).strip()
    match = re.search(r'https?://[^\s<>"]+', text)
    if match:
        return match.group(0).rstrip(".,;)>'\"]")
    return text


import ssl
import html as html_lib
import urllib.parse
import urllib.request
import urllib.error

resolved_cache = {}
resolved_cache_lock = threading.Lock()

DIRECT_VIDEO_EXTENSIONS = (
    ".mp4", ".m3u8", ".webm", ".mov", ".mkv", ".flv", ".ts", ".avi",
    ".mp3", ".m4a", ".aac", ".ogg", ".wav"
)


def extract_clean_url(text: str) -> str:
    """Extract standard URL if surrounded by extra text or mobile share wrappers."""
    if not text:
        return ""
    text = str(text).strip()
    match = re.search(r'https?://[^\s<>"]+', text)
    if match:
        return match.group(0).rstrip(".,;)>'\"]")
    return text


def follow_redirects(url: str, max_hops: int = 5) -> str:
    """Follow HTTP 301/302 redirects to find the canonical destination URL."""
    clean = extract_clean_url(url)
    if not clean:
        return url
    
    ctx = ssl._create_unverified_context()
    current_url = clean
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "*/*",
    }
    
    for _ in range(max_hops):
        try:
            req = urllib.request.Request(current_url, headers=headers, method="HEAD")
            with urllib.request.urlopen(req, timeout=6, context=ctx) as resp:
                final_url = resp.geturl()
                if final_url and final_url != current_url:
                    current_url = final_url
                break
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308):
                loc = e.headers.get("Location")
                if loc:
                    current_url = urllib.parse.urljoin(current_url, loc)
                    continue
            break
        except Exception:
            try:
                req = urllib.request.Request(current_url, headers=headers, method="GET")
                with urllib.request.urlopen(req, timeout=6, context=ctx) as resp:
                    final_url = resp.geturl()
                    if final_url:
                        current_url = final_url
                    break
            except Exception:
                break
    return current_url


def check_direct_video_url(url: str) -> dict | None:
    """Check if URL points directly to an audio or video file stream."""
    clean = extract_clean_url(url)
    parsed = urllib.parse.urlparse(clean)
    path_lower = parsed.path.lower()
    
    is_direct_ext = any(path_lower.endswith(ext) for ext in DIRECT_VIDEO_EXTENSIONS)
    if not is_direct_ext and "?" in clean:
        path_without_query = clean.split("?")[0].lower()
        is_direct_ext = any(path_without_query.endswith(ext) for ext in DIRECT_VIDEO_EXTENSIONS)
    
    if is_direct_ext:
        stem = Path(parsed.path).stem or "web_video"
        stem = urllib.parse.unquote(stem)
        return {
            "stream_url": clean,
            "title": stem.replace("_", " ").strip().title() or "Direct Video Stream",
            "thumbnail": "",
            "platform": "Direct Video Link",
            "headers": {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
            "page_url": clean,
            "duration": "?",
            "uploader": parsed.netloc,
        }
    return None


def normalize_tiktok_url(url: str) -> list[str]:
    """Normalize any TikTok URL format (short drama, mobile share, embed, series) into candidate URLs that extractors natively support."""
    clean = extract_clean_url(url)
    if not clean:
        return []

    # Strip query parameters for ID regex matching
    base_url = clean.split("?")[0].rstrip("/")
    candidates = []

    # Special handling for /shortdrama/episode/{series_id}/{ep_num}
    # Note: series_id is a drama collection ID, NOT an individual video/aweme ID.
    # Do NOT construct fake @tiktok/video/{series_id} URLs because TikTok blocks them.
    shortdrama_m = re.search(r'/shortdrama/(?:episode|series)/(\d{15,25})(?:/(\d+))?', base_url)
    if shortdrama_m:
        series_id = shortdrama_m.group(1)
        ep_num = shortdrama_m.group(2) or "1"
        candidates.append(f"https://www.tiktok.com/shortdrama/episode/{series_id}/{ep_num}")
    else:
        # Look for 15-25 digit numeric ID (TikTok item/episode/video ID)
        m = re.search(r'/(?:episode|video|v|embed|series|photo)/(\d{15,25})', base_url)
        if not m:
            m = re.search(r'/(\d{17,21})(?:/|$)', base_url)
        if not m:
            m = re.search(r'(\d{18,20})', clean)

        if m:
            item_id = m.group(1)
            # Prioritize canonical @tiktok/video URL (fully supported by yt-dlp & TikWM)
            candidates.append(f"https://www.tiktok.com/@tiktok/video/{item_id}")
            candidates.append(f"https://www.tiktok.com/embed/{item_id}")
            candidates.append(f"https://www.tiktok.com/video/{item_id}")

    if clean not in candidates:
        candidates.append(clean)

    return candidates


def deep_find_tiktok_media(obj, streams=None, metadata=None):
    """Recursively search any TikTok JSON payload (standard video, short drama, series, etc.) for stream URLs and metadata."""
    if streams is None:
        streams = []
    if metadata is None:
        metadata = {}

    if isinstance(obj, dict):
        # Look for title / description / series name
        if not metadata.get("title"):
            for t_key in ["title", "desc", "episode_name", "drama_name", "series_title", "series_name", "name"]:
                t_val = obj.get(t_key)
                if isinstance(t_val, str) and t_val.strip() and not t_val.startswith("http"):
                    metadata["title"] = t_val.strip()
                    break

        # Look for cover / thumbnail
        if not metadata.get("thumbnail"):
            for c_key in ["cover", "origin_cover", "cover_url", "poster", "poster_url", "dynamic_cover"]:
                c_val = obj.get(c_key)
                if isinstance(c_val, str) and (c_val.startswith("http://") or c_val.startswith("https://")):
                    metadata["thumbnail"] = c_val
                    break
                elif isinstance(c_val, dict):
                    for u_k in ["urlList", "url_list", "UrlList"]:
                        u_list = c_val.get(u_k)
                        if isinstance(u_list, list) and u_list and isinstance(u_list[0], str):
                            metadata["thumbnail"] = u_list[0]
                            break

        # Look for author / creator
        if not metadata.get("uploader"):
            for a_key in ["author", "authorInfo", "creator", "user"]:
                a_val = obj.get(a_key)
                if isinstance(a_val, dict):
                    name = a_val.get("nickname") or a_val.get("uniqueId") or a_val.get("name")
                    if name:
                        metadata["uploader"] = name
                        break
                elif isinstance(a_val, str) and a_val.strip():
                    metadata["uploader"] = a_val.strip()
                    break

        # Look for duration
        if not metadata.get("duration"):
            for d_key in ["duration", "video_duration"]:
                d_val = obj.get(d_key)
                if isinstance(d_val, (int, float)) and d_val > 0:
                    d_int = int(d_val)
                    metadata["duration"] = f"{d_int // 60}:{d_int % 60:02d}"
                    break

        # Look for video stream URLs
        for key in [
            "playAddr", "downloadAddr", "play_addr", "playUrl", "play_url",
            "videoUrl", "video_url", "main_url", "backup_url", "url"
        ]:
            val = obj.get(key)
            if isinstance(val, str) and (val.startswith("http://") or val.startswith("https://")):
                if any(h in val for h in ["tiktok", "byteoversea", "ibytedtos", "akamaized.net", "tos-", "video", "mime_type"]):
                    streams.append(val)
            elif isinstance(val, dict):
                for list_key in ["urlList", "url_list", "UrlList"]:
                    for u in val.get(list_key, []):
                        if isinstance(u, str) and (u.startswith("http://") or u.startswith("https://")):
                            streams.append(u)

        # Look for bitrateInfo / bitrate_list
        for b_key in ["bitrateInfo", "bitrate_list", "BitrateList", "bitrate"]:
            b_list = obj.get(b_key)
            if isinstance(b_list, list):
                for b_item in b_list:
                    deep_find_tiktok_media(b_item, streams, metadata)

        for v in obj.values():
            deep_find_tiktok_media(v, streams, metadata)

    elif isinstance(obj, list):
        for item in obj:
            deep_find_tiktok_media(item, streams, metadata)

    return streams, metadata


def resolve_tiktok_fallback(url: str) -> dict | None:
    """Fallback extraction for all TikTok URLs: standard videos, short dramas (/shortdrama/episode/...), and series."""
    clean_url = follow_redirects(url)
    ctx = ssl._create_unverified_context()
    
    candidates = normalize_tiktok_url(clean_url)
    if clean_url not in candidates:
        candidates.append(clean_url)

    is_shortdrama = "shortdrama" in clean_url.lower()

    # Build a Cookie header string from tiktok_cookies.txt if available (Netscape format)
    extra_cookie_header = ""
    _cookie_src = TIKTOK_COOKIES_FILE if os.path.exists(TIKTOK_COOKIES_FILE) else (COOKIES_FILE if os.path.exists(COOKIES_FILE) else "")
    if _cookie_src:
        try:
            cookie_parts = []
            with open(_cookie_src, "r", encoding="utf-8", errors="ignore") as _cf:
                for _line in _cf:
                    _line = _line.strip()
                    if _line and not _line.startswith("#"):
                        parts = _line.split("\t")
                        if len(parts) >= 7:
                            cookie_parts.append(f"{parts[5]}={parts[6]}")
            if cookie_parts:
                extra_cookie_header = "; ".join(cookie_parts)
        except Exception:
            pass

    # 1. Try multiple third-party TikTok download APIs (no IP restriction)
    def _fetch_tiktok_oembed(target_url: str) -> dict:
        """Fast (~200ms) official TikTok oEmbed lookup for title, author, and cover thumbnail."""
        try:
            enc_oe = urllib.parse.quote(target_url, safe="")
            req = urllib.request.Request(
                f"https://www.tiktok.com/oembed?url={enc_oe}",
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"},
            )
            with urllib.request.urlopen(req, timeout=2.5, context=ctx) as r:
                return json.loads(r.read().decode("utf-8", errors="ignore"))
        except Exception:
            return {}

    def _build_tiktok_result(stream, title, cover, author, sec, is_sd, referer="https://www.tiktok.com/", oembed_url=None, dur_str=None):
        # Enrich missing title / cover / author from TikTok oEmbed if needed
        if (not title or title == "TikTok Video" or not cover or not author or author == "TikTok Creator"):
            oe = _fetch_tiktok_oembed(oembed_url or clean_url)
            if oe:
                if (not title or title == "TikTok Video") and oe.get("title"):
                    title = oe["title"].strip()
                if not cover and oe.get("thumbnail_url"):
                    cover = oe["thumbnail_url"]
                if (not author or author == "TikTok Creator") and oe.get("author_name"):
                    author = oe["author_name"].strip()

        duration = dur_str if (dur_str and dur_str != "?") else (f"{sec // 60}:{sec % 60:02d}" if sec else "?")
        thumb_out = cover or ""
        if thumb_out and thumb_out.startswith("http") and ("tikcdn.io/ssstik/" in thumb_out or "tiktokcdn" in thumb_out):
            # Fetch thumbnail bytes server-side with required Referer and inline as base64 data URI so it never fails in browsers
            try:
                import base64
                t_ref = "https://ssstik.io/" if "tikcdn.io" in thumb_out else "https://www.tiktok.com/"
                t_req = urllib.request.Request(thumb_out, headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
                    "Referer": t_ref,
                })
                with urllib.request.urlopen(t_req, timeout=5, context=ctx) as tr:
                    img_bytes = tr.read(512 * 1024)
                    img_ct = tr.headers.get("Content-Type", "image/jpeg").split(";")[0].strip()
                    if img_bytes and len(img_bytes) > 200:
                        if "heic" in img_ct.lower() or img_bytes[:4] == b"\xff\xd8\xff\xe0":
                            img_ct = "image/jpeg"
                        b64_str = base64.b64encode(img_bytes).decode("ascii")
                        thumb_out = f"data:{img_ct};base64,{b64_str}"
            except Exception:
                thumb_out = f"/api/thumb?url={urllib.parse.quote(thumb_out, safe='')}"
        return {
            "stream_url": stream,
            "can_preview": bool(stream),
            "title": (title or "TikTok Video")[:120],
            "thumbnail": thumb_out,
            "platform": "TikTok Short Drama" if is_sd else "TikTok",
            "duration": duration,
            "uploader": author or "TikTok Creator",
            "headers": {
                "Referer": referer,
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            },
            "page_url": clean_url,
            "url": clean_url,
        }

    def _extract_ssstik_stream(target_video_url: str, timeout: int = 10) -> dict:
        """Extract direct watermark-free MP4 stream + title, author, cover, duration from SSSTik."""
        empty = {"stream": None, "title": "", "author": "", "cover": "", "duration": ""}
        try:
            sss_url = "https://ssstik.io/abc?url=dl"
            post_data = urllib.parse.urlencode({"id": target_video_url, "locale": "en", "tt": "aW1hZ2Vz"}).encode()
            req = urllib.request.Request(sss_url, data=post_data, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
                "Accept": "*/*",
                "Referer": "https://ssstik.io/",
                "Origin": "https://ssstik.io",
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "HX-Request": "true",
            })
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as res:
                sss_html = res.read().decode("utf-8", errors="ignore")

            # Author from <h2>
            h2_m = re.search(r'<h2[^>]*>(.*?)</h2>', sss_html, re.I | re.DOTALL)
            author_ = html_lib.unescape(re.sub(r'<[^>]+>', '', h2_m.group(1)).strip()) if h2_m else ""

            # Title / caption from <p class="ssr-caption">, <p class="maintext">, or <p class="...desc...">
            title_ = ""
            for tp in [
                r'<p[^>]*class=["\'][^"\']*ssr-caption[^"\']*["\'][^>]*>(.*?)</p>',
                r'<p[^>]*class=["\'][^"\']*maintext[^"\']*["\'][^>]*>(.*?)</p>',
                r'<p[^>]*class=["\'][^"\']*desc[^"\']*["\'][^>]*>(.*?)</p>',
            ]:
                tm = re.search(tp, sss_html, re.I | re.DOTALL)
                if tm:
                    cand_t = html_lib.unescape(re.sub(r'<[^>]+>', '', tm.group(1)).strip())
                    if cand_t:
                        title_ = cand_t
                        break

            # Cover thumbnail from background-image: url(https://tikcdn.io/ssstik/p/...)
            cover_ = ""
            bg_m = re.search(r'background-image:\s*url\(["\']?(https?://[^)"\'\s]+)["\']?\)', sss_html, re.I)
            if bg_m:
                cover_ = bg_m.group(1).replace("&amp;", "&").strip()

            # Duration (e.g. 01:53)
            dur_m = re.search(r'\b(\d{1,2}:\d{2})\b', sss_html)
            dur_ = dur_m.group(1) if dur_m else ""

            # Match all <a href="..."> links and prioritize watermark-free tikcdn.io video stream (exclude /p/ cover images)
            links = re.findall(r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', sss_html, re.S | re.I)
            stream = None
            for href, label in links:
                href_clean = href.replace("&amp;", "&").strip()
                if not href_clean.startswith("http"):
                    continue
                if "/ssstik/p/" in href_clean:
                    continue
                lbl = re.sub(r'<[^>]+>', '', label).strip().lower()
                if "without watermark" in lbl or ("tikcdn.io/ssstik/" in href_clean and "mp3" not in lbl):
                    stream = href_clean
                    break
            if not stream:
                vm = re.search(r'href=["\']?(https?://[^"\'>\s]+\.mp4[^"\'>\s]*)', sss_html)
                if vm:
                    stream = vm.group(1).replace("&amp;", "&")
            return {"stream": stream, "title": title_, "author": author_, "cover": cover_, "duration": dur_}
        except Exception:
            return empty

    # 0. Dedicated TikTok Short Drama resolver via TikTok's official /api/drama/episode/item_list/ API
    sd_meta = {}
    if is_shortdrama:
        sd_m = re.search(r"/shortdrama/(?:episode|series)/(\d{15,25})(?:/(\d+))?", clean_url.split("?")[0])
        if sd_m:
            drama_id = sd_m.group(1)
            ep_num = int(sd_m.group(2) or 1)
            cursor = max(0, ep_num - 1)
            try:
                drama_api = (
                    f"https://www.tiktok.com/api/drama/episode/item_list/"
                    f"?dramaID={drama_id}&cursor={cursor}&count=5&aid=1988&language=en&region=US"
                )
                req = urllib.request.Request(drama_api, headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
                    "Referer": clean_url,
                    "Accept": "application/json, text/plain, */*",
                    "Accept-Language": "en-US,en;q=0.9",
                })
                with urllib.request.urlopen(req, timeout=10, context=ctx) as res:
                    d_json = json.loads(res.read().decode("utf-8", errors="ignore"))
                item_list = d_json.get("itemList") or []
                target_item = None
                for it in item_list:
                    dvd = (it.get("dramaInfo") or {}).get("DramaVideoData") or {}
                    if dvd.get("EpisodeNumber") == ep_num:
                        target_item = it
                        break
                if not target_item and item_list:
                    target_item = item_list[0]

                if target_item and target_item.get("id"):
                    item_id = str(target_item["id"])
                    author_obj = target_item.get("author") or {}
                    unique_id = author_obj.get("uniqueId") or "tiktok"
                    nickname = author_obj.get("nickname") or unique_id or "TikTok Creator"
                    drama_info = target_item.get("dramaInfo") or {}
                    dvd = drama_info.get("DramaVideoData") or {}
                    base_title = (
                        drama_info.get("dramaName")
                        or dvd.get("TranslatedDescription")
                        or target_item.get("desc")
                        or "TikTok Short Drama"
                    ).strip()
                    full_title = f"{base_title} - Ep {ep_num}" if f"ep {ep_num}" not in base_title.lower() else base_title
                    vid_obj = target_item.get("video") or {}
                    cover = vid_obj.get("cover") or vid_obj.get("originCover") or ""
                    sec = int(vid_obj.get("duration") or 0)
                    real_video_url = f"https://www.tiktok.com/@{unique_id}/video/{item_id}"
                    sd_meta = {"title": full_title, "cover": cover, "author": nickname, "sec": sec, "real_url": real_video_url}

                    # Extract direct watermark-free MP4 stream + cover thumbnail for the resolved episode video ID
                    sss_res = _extract_ssstik_stream(real_video_url, timeout=12)
                    if sss_res.get("stream"):
                        return _build_tiktok_result(
                            sss_res["stream"],
                            full_title or sss_res.get("title", ""),
                            cover or sss_res.get("cover", ""),
                            nickname or sss_res.get("author", ""),
                            sec,
                            True,
                            referer="https://ssstik.io/",
                            oembed_url=real_video_url,
                            dur_str=sss_res.get("duration", ""),
                        )
                    # If SSSTik didn't return a stream, add the real video URL to candidates for remaining fallbacks
                    if real_video_url not in candidates:
                        candidates.insert(0, real_video_url)
            except Exception:
                pass

    # Try at most 2 candidates to ensure instant response times
    all_try_urls = [clean_url] + [c for c in candidates if c != clean_url][:1]

    for try_url in all_try_urls:
        enc = urllib.parse.quote(try_url, safe="")

        # ── API 1: TikWM ──────────────────────────────────────────────────
        try:
            api_url = f"https://www.tikwm.com/api/?url={enc}"
            req = urllib.request.Request(api_url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Accept": "application/json",
                "Referer": "https://www.tikwm.com/",
            })
            with urllib.request.urlopen(req, timeout=3, context=ctx) as res:
                data = json.loads(res.read().decode("utf-8", errors="ignore"))
            if data.get("code") == 0 and data.get("data"):
                d = data["data"]
                stream = d.get("play") or d.get("wmplay") or d.get("hdplay")
                if stream and stream.startswith("http"):
                    author = d.get("author", {}).get("nickname", "") if isinstance(d.get("author"), dict) else str(d.get("author", ""))
                    title_ = d.get("title") or ""
                    if is_shortdrama and not title_:
                        ep_m = re.search(r"/shortdrama/(?:episode|series)/([0-9]+)", clean_url)
                        title_ = f"TikTok Short Drama Episode {ep_m.group(1)}" if ep_m else "TikTok Short Drama"
                    return _build_tiktok_result(stream, title_, d.get("cover") or d.get("origin_cover"), author, d.get("duration", 0), is_shortdrama)
        except Exception:
            pass

        # ── API 2: TikTok Downloader (tiksave/snaptik style) ─────────────
        try:
            snap_url = f"https://snaptik.app/abc2.php?url={enc}"
            req = urllib.request.Request(snap_url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Accept": "application/json, text/plain, */*",
                "Referer": "https://snaptik.app/",
                "X-Requested-With": "XMLHttpRequest",
            })
            with urllib.request.urlopen(req, timeout=3, context=ctx) as res:
                snap_data = json.loads(res.read().decode("utf-8", errors="ignore"))
            # snaptik returns {data: {..}, error:0}
            if snap_data.get("error") == 0:
                snap_d = snap_data.get("data") or snap_data
                stream = snap_d.get("video") or snap_d.get("videoHD") or snap_d.get("videoSD")
                if stream and stream.startswith("http"):
                    return _build_tiktok_result(stream, snap_d.get("title", ""), snap_d.get("thumbnail", ""), snap_d.get("author", ""), 0, is_shortdrama)
        except Exception:
            pass

        # ── API 3: SSSTik ─────────────────────────────────────────────────
        sss_res = _extract_ssstik_stream(try_url, timeout=8)
        if sss_res.get("stream"):
            return _build_tiktok_result(
                sss_res["stream"],
                sd_meta.get("title") or sss_res.get("title", ""),
                sd_meta.get("cover") or sss_res.get("cover", ""),
                sd_meta.get("author") or sss_res.get("author", ""),
                sd_meta.get("sec") or 0,
                is_shortdrama,
                referer="https://ssstik.io/",
                oembed_url=sd_meta.get("real_url") or try_url,
                dur_str=sss_res.get("duration", ""),
            )

        # ── API 4: Musicaldown ────────────────────────────────────────────
        try:
            md_url = "https://musicaldown.com/download"
            post_data = urllib.parse.urlencode({"Id": try_url, "Request": "dl", "lang": "en"}).encode()
            req = urllib.request.Request(md_url, data=post_data, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Accept": "*/*",
                "Referer": "https://musicaldown.com/en/",
                "Origin": "https://musicaldown.com",
                "Content-Type": "application/x-www-form-urlencoded",
            })
            with urllib.request.urlopen(req, timeout=3, context=ctx) as res:
                md_html = res.read().decode("utf-8", errors="ignore")
            vm = re.search(r'href=["\']?(https://[^"\'>\s]+(?:tiktok|musicaldown)[^"\'>\s]*\.mp4[^"\'>\s]*)', md_html)
            if not vm:
                vm = re.search(r'<a[^>]+class=["\'][^"\']*download[^"\']*["\'][^>]*href=["\']?(https://[^"\'>\s]+)', md_html)
            if vm:
                stream = vm.group(1).replace("&amp;", "&")
                return _build_tiktok_result(stream, "", "", "", 0, is_shortdrama)
        except Exception:
            pass

    # 2. TikTok mobile-app API simulation for Short Drama (uses internal API endpoint)
    if is_shortdrama:
        shortdrama_m = re.search(r"/shortdrama/(?:episode|series)/(\d{15,25})(?:/(\d+))?", clean_url.split("?")[0])
        if shortdrama_m:
            series_id = shortdrama_m.group(1)
            ep_num = shortdrama_m.group(2) or "1"
            # TikTok internal short drama API endpoint (no login required for some regions)
            for api_endpoint in [
                f"https://api22-normal-c-useast1a.tiktokv.com/aweme/v1/aweme/detail/?aweme_id={series_id}&device_type=iPhone15&os_version=16.6&app_name=trill",
                f"https://api16-normal-c-useast1a.tiktokv.com/aweme/v1/aweme/detail/?aweme_id={series_id}",
                f"https://api19-core-c-useast1a.tiktokv.com/aweme/v1/feed/?aweme_id={series_id}&pull_type=2",
            ]:
                try:
                    req = urllib.request.Request(api_endpoint, headers={
                        "User-Agent": "com.ss.android.ugc.trill/2023.02.03 (Linux; U; Android 12; en_US; Pixel 7; Build/SQ3A.220705.004; Cronet/58.0.2991.0)",
                        "Accept": "application/json",
                        "Accept-Language": "en-US",
                        "X-Tt-Token": "",
                    })
                    with urllib.request.urlopen(req, timeout=8, context=ctx) as res:
                        api_data = json.loads(res.read().decode("utf-8", errors="ignore"))

                    # Handle both /aweme/detail/ and /feed/ response shapes
                    aweme = None
                    if isinstance(api_data.get("aweme_detail"), dict):
                        aweme = api_data["aweme_detail"]
                    elif isinstance(api_data.get("aweme_list"), list) and api_data["aweme_list"]:
                        aweme = api_data["aweme_list"][0]

                    if aweme:
                        video_obj = aweme.get("video", {})
                        # Try play_addr → url_list first, then download_addr
                        url_list = (
                            (video_obj.get("play_addr") or {}).get("url_list")
                            or (video_obj.get("download_addr") or {}).get("url_list")
                            or (video_obj.get("play_addr_lowbr") or {}).get("url_list")
                            or []
                        )
                        stream = next((u for u in url_list if isinstance(u, str) and u.startswith("http")), None)
                        if stream:
                            author_obj = aweme.get("author", {})
                            author_name = author_obj.get("nickname") or author_obj.get("unique_id") or "TikTok Creator"
                            desc = aweme.get("desc") or f"TikTok Short Drama Episode {ep_num}"
                            sec = int(video_obj.get("duration", 0)) // 1000  # duration is in ms
                            cover_list = (aweme.get("video", {}).get("cover") or {}).get("url_list", [])
                            cover = next((u for u in cover_list if isinstance(u, str) and u.startswith("http")), "")
                            return _build_tiktok_result(stream, desc, cover, author_name, sec, True)
                except Exception:
                    pass

    # 3. HTML parsing across desktop and mobile User-Agents
    user_agents = [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
    ]

    target_pages = [clean_url]
    for c in candidates:
        if c not in target_pages:
            target_pages.append(c)

    for page_target in target_pages:
        for ua in user_agents:
            try:
                req_headers = {
                    "User-Agent": ua,
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
                    "Accept-Language": "en-US,en;q=0.9",
                    "Sec-Fetch-Dest": "document",
                    "Sec-Fetch-Mode": "navigate",
                    "Sec-Fetch-Site": "none",
                }
                if extra_cookie_header:
                    req_headers["Cookie"] = extra_cookie_header
                req = urllib.request.Request(page_target, headers=req_headers)
                with urllib.request.urlopen(req, timeout=8, context=ctx) as res:
                    html = res.read().decode('utf-8', errors='ignore')

                    # A. Extract state payloads
                    payload_patterns = [
                        r'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>',
                        r'<script id="SIGI_STATE"[^>]*>(.*?)</script>',
                        r'window\s*\[\s*[\'"]SIGI_STATE[\'"]\s*\]\s*=\s*({.+?});',
                        r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>',
                    ]

                    all_streams = []
                    meta = {}

                    for pat in payload_patterns:
                        m = re.search(pat, html, re.DOTALL)
                        if m:
                            try:
                                json_data = json.loads(m.group(1).strip())
                                s_list, m_dict = deep_find_tiktok_media(json_data)
                                all_streams.extend(s_list)
                                if not meta.get("title") and m_dict.get("title"):
                                    meta["title"] = m_dict["title"]
                                if not meta.get("thumbnail") and m_dict.get("thumbnail"):
                                    meta["thumbnail"] = m_dict["thumbnail"]
                                if not meta.get("duration") and m_dict.get("duration"):
                                    meta["duration"] = m_dict["duration"]
                                if not meta.get("uploader") and m_dict.get("uploader"):
                                    meta["uploader"] = m_dict["uploader"]
                            except Exception:
                                continue

                    # B. Scan unescaped HTML directly for video CDN stream URLs
                    if not all_streams:
                        clean_html = html.replace(r'\/', '/').replace('&amp;', '&').replace('\\u0026', '&')
                        cdn_matches = re.findall(
                            r'https?://[a-zA-Z0-9_\-\.]+(?:tiktok(?:v|cdn|-us)?|byteoversea|ibytedtos|akamaized\.net)[^\s"\'<>\\]+?(?:mime_type=video|/video/tos/|tos-[a-z0-9\-]+-ve-|playAddr)[^\s"\'<>\\]*',
                            clean_html
                        )
                        all_streams.extend(cdn_matches)

                    # C. Check HTML5 video elements or og:video tags
                    if not all_streams:
                        for tag_p in [
                            r'<meta[^>]+property=["\']og:video(?::secure_url)?["\'][^>]+content=["\']([^"\']+)["\']',
                            r'<video[^>]+src=["\']([^"\']+)["\']',
                            r'<source[^>]+src=["\']([^"\']+)["\']',
                        ]:
                            vm = re.search(tag_p, html, re.I)
                            if vm and vm.group(1).startswith("http"):
                                all_streams.append(vm.group(1))
                                break

                    if all_streams:
                        stream_url = all_streams[0]

                        # Title resolution
                        title = meta.get("title")
                        if not title:
                            tm = re.search(r'<title>(.*?)</title>', html, re.I)
                            if tm:
                                raw_t = html_lib.unescape(tm.group(1).strip())
                                raw_t = re.sub(r'\s*\|\s*TikTok.*$', '', raw_t).strip()
                                if raw_t:
                                    title = raw_t

                        if not title and is_shortdrama:
                            ep_m = re.search(r'/shortdrama/(?:episode|series)/([0-9]+)', clean_url)
                            ep_id = ep_m.group(1) if ep_m else ""
                            title = f"TikTok Short Drama Episode {ep_id}".strip()

                        # Thumbnail resolution
                        thumb = meta.get("thumbnail") or ""
                        if not thumb:
                            im = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
                            if im:
                                thumb = html_lib.unescape(im.group(1))

                        return {
                            "stream_url": stream_url,
                            "title": (title or "TikTok Video")[:120],
                            "thumbnail": thumb,
                            "platform": "TikTok Short Drama" if is_shortdrama else "TikTok",
                            "duration": meta.get("duration", "?"),
                            "uploader": meta.get("uploader", "TikTok Creator"),
                            "headers": {
                                "Referer": "https://www.tiktok.com/",
                                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                            },
                            "page_url": clean_url,
                        }
            except Exception:
                continue

    return None


def resolve_facebook_fallback(url: str) -> dict | None:
    """Fallback extraction for Facebook videos and reels from embedded script data."""
    clean_url = follow_redirects(url)
    ctx = ssl._create_unverified_context()
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Sec-Fetch-Mode": "navigate",
    }
    
    try:
        req = urllib.request.Request(clean_url, headers=headers)
        with urllib.request.urlopen(req, timeout=10, context=ctx) as res:
            html = res.read().decode('utf-8', errors='ignore')
            
            stream_url = None
            for pattern in [
                r'"browser_native_hd_url":\s*"([^"]+)"',
                r'"playable_url_quality_hd":\s*"([^"]+)"',
                r'"browser_native_sd_url":\s*"([^"]+)"',
                r'"playable_url":\s*"([^"]+)"',
                r'"hd_src":\s*"([^"]+)"',
                r'"sd_src":\s*"([^"]+)"',
                r'hd_src_no_ratelimit:\s*"([^"]+)"',
                r'sd_src_no_ratelimit:\s*"([^"]+)"',
            ]:
                match = re.search(pattern, html)
                if match:
                    raw = match.group(1).replace(r'\/', '/').replace('\\u0025', '%')
                    raw = re.sub(r'\\u0026', '&', raw)
                    if raw.startswith("http"):
                        stream_url = raw
                        break
            
            if stream_url:
                title = "Facebook Video"
                t_match = re.search(r'<title>(.*?)</title>', html, re.I | re.DOTALL)
                if t_match:
                    t_clean = html_lib.unescape(t_match.group(1).strip())
                    t_clean = re.sub(r'\s*\|\s*Facebook.*$', '', t_clean)
                    if t_clean:
                        title = t_clean
                
                thumb = ""
                img_m = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
                if img_m:
                    thumb = html_lib.unescape(img_m.group(1))
                    
                return {
                    "stream_url": stream_url,
                    "title": title[:120],
                    "thumbnail": thumb,
                    "platform": "Facebook",
                    "headers": {"User-Agent": headers["User-Agent"], "Referer": "https://www.facebook.com/"},
                    "page_url": clean_url,
                }
    except Exception:
        pass
    return None


def resolve_instagram_fallback(url: str) -> dict | None:
    """Fallback extraction for Instagram posts and reels via public embed data."""
    clean_url = follow_redirects(url)
    ctx = ssl._create_unverified_context()
    
    shortcode = None
    m = re.search(r'/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)', clean_url)
    if m:
        shortcode = m.group(1)
        
    embed_urls = []
    if shortcode:
        embed_urls.append(f"https://www.instagram.com/p/{shortcode}/embed/captioned/")
        embed_urls.append(f"https://www.instagram.com/reel/{shortcode}/embed/")
    embed_urls.append(clean_url)
    
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": "https://www.instagram.com/",
    }
    
    for e_url in embed_urls:
        try:
            req = urllib.request.Request(e_url, headers=headers)
            with urllib.request.urlopen(req, timeout=8, context=ctx) as res:
                html = res.read().decode('utf-8', errors='ignore')
                
                vm = re.search(r'<video[^>]+src=["\']([^"\']+)["\']', html)
                if not vm:
                    vm = re.search(r'"video_url":\s*"([^"]+)"', html)
                if not vm:
                    vm = re.search(r'<meta[^>]+property=["\']og:video(?::secure_url)?["\'][^>]+content=["\']([^"\']+)["\']', html)
                    
                if vm:
                    stream_url = vm.group(1).replace(r'\/', '/').replace(r'\u0026', '&')
                    if stream_url.startswith("http"):
                        title = f"Instagram Reel {shortcode}" if shortcode else "Instagram Video"
                        tm = re.search(r'<title>(.*?)</title>', html, re.I)
                        if tm:
                            raw_t = html_lib.unescape(tm.group(1).strip())
                            raw_t = re.sub(r'\s*•\s*Instagram.*$', '', raw_t)
                            if raw_t:
                                title = raw_t
                        
                        thumb = ""
                        im = re.search(r'<img[^>]+class=["\']EmbeddedMediaImage["\'][^>]+src=["\']([^"\']+)["\']', html)
                        if not im:
                            im = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', html)
                        if im:
                            thumb = html_lib.unescape(im.group(1))
                            
                        return {
                            "stream_url": stream_url,
                            "title": title[:120],
                            "thumbnail": thumb,
                            "platform": "Instagram",
                            "headers": {"User-Agent": headers["User-Agent"], "Referer": "https://www.instagram.com/"},
                            "page_url": clean_url,
                        }
        except Exception:
            continue
    return None


def resolve_webpage_media(url: str, depth: int = 0) -> dict | None:
    """Extract embedded media streams (m3u8, mp4, MacCMS player, HTML5, etc.) from arbitrary web pages."""
    clean_url = extract_clean_url(url)
    if not clean_url:
        return None

    # Check direct link first
    direct = check_direct_video_url(clean_url)
    if direct:
        return direct

    ctx = ssl._create_unverified_context()
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Referer': clean_url,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    }

    try:
        req = urllib.request.Request(clean_url, headers=headers)
        with urllib.request.urlopen(req, timeout=12, context=ctx) as res:
            content_type = res.headers.get("Content-Type", "").lower()
            if any(t in content_type for t in ["video/", "audio/", "application/vnd.apple.mpegurl", "application/x-mpegurl"]):
                # Stream was returned directly!
                return {
                    'stream_url': clean_url,
                    'title': Path(urllib.parse.urlparse(clean_url).path).stem or "Web Video",
                    'thumbnail': '',
                    'platform': 'Direct Media Stream',
                    'headers': {'Referer': clean_url, 'User-Agent': headers['User-Agent']},
                    'page_url': clean_url,
                }
            page_html = res.read().decode('utf-8', errors='ignore')
    except Exception:
        return None

    domain = urllib.parse.urlparse(clean_url).netloc
    platform = domain.replace("www.", "").capitalize()

    # Extract title
    title = None
    t_match = re.search(r'<title>(.*?)</title>', page_html, re.I | re.DOTALL)
    if t_match:
        raw_t = t_match.group(1).strip()
        raw_t = re.split(r'[-–—|]\s*(?:Donghua|Watch|Streaming|Episode|Free|Online)', raw_t, maxsplit=1, flags=re.I)[0].strip()
        title = html_lib.unescape(raw_t)

    # Extract thumbnail
    thumbnail = ""
    img_m = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', page_html, re.I)
    if not img_m:
        img_m = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']', page_html, re.I)
    if img_m:
        thumbnail = img_m.group(1)

    stream_url = None
    headers_for_stream = {'Referer': clean_url, 'User-Agent': headers['User-Agent']}

    # 1. MacCMS player_aaaa detection (used by donghuafun and many streaming sites)
    m_player = re.search(r'var\s+player_[a-zA-Z0-9_]+\s*=\s*({.+?})</script>', page_html)
    if m_player:
        try:
            p_data = json.loads(m_player.group(1))
            vod_name = p_data.get('vod_data', {}).get('vod_name')
            nid = p_data.get('nid', '')
            if vod_name:
                name_clean = html_lib.unescape(vod_name)
                title = f"{name_clean} EP{nid}" if nid else name_clean

            raw_stream = p_data.get('url', '')
            if raw_stream.startswith('http://') or raw_stream.startswith('https://'):
                stream_url = raw_stream
            else:
                current_id = p_data.get('id')
                if current_id and nid:
                    sid_matches = set(re.findall(rf'/index\.php/vod/play/id/{current_id}/sid/(\d+)/nid/{nid}\.html', page_html))
                    current_sid = str(p_data.get('sid', '1'))
                    other_sids = [s for s in sid_matches if s != current_sid]
                    for osid in sorted(other_sids):
                        alt_url = f"https://{domain}/index.php/vod/play/id/{current_id}/sid/{osid}/nid/{nid}.html"
                        try:
                            alt_req = urllib.request.Request(alt_url, headers=headers)
                            with urllib.request.urlopen(alt_req, timeout=5, context=ctx) as ares:
                                ahtml = ares.read().decode('utf-8', errors='ignore')
                                am = re.search(r'var\s+player_[a-zA-Z0-9_]+\s*=\s*({.+?})</script>', ahtml)
                                if am:
                                    adata = json.loads(am.group(1))
                                    a_url = adata.get('url', '')
                                    if a_url.startswith('http://') or a_url.startswith('https://'):
                                        stream_url = a_url
                                        headers_for_stream['Referer'] = alt_url
                                        break
                        except Exception:
                            continue
        except Exception:
            pass

    # 2. OpenGraph / Twitter video meta tags
    if not stream_url:
        for p in [
            r'<meta[^>]+property=["\']og:video(?::secure_url|:url)?["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:video(?::secure_url|:url)?["\']',
            r'<meta[^>]+name=["\']twitter:player:stream["\'][^>]+content=["\']([^"\']+)["\']',
        ]:
            og_v = re.search(p, page_html, re.I)
            if og_v and og_v.group(1).startswith("http"):
                cand_og = og_v.group(1)
                cand_lower = cand_og.lower()
                has_media_marker = any(m in cand_lower for m in [".mp4", ".m3u8", ".webm", ".mov", "mime_type=video"])
                is_embed_page = (
                    any(b in cand_lower for b in ["/embed/", "youtube.com/", "youtu.be/", "player.vimeo.com/"])
                    or cand_lower.split("?")[0].endswith((".html", ".htm", ".php"))
                )
                if not is_embed_page or has_media_marker:
                    stream_url = cand_og
                    break

    # 3. Check HTML5 video & source elements
    if not stream_url:
        for p in [
            r'<video[^>]+src=["\']([^"\']+)["\']',
            r'<source[^>]+src=["\']([^"\']+)["\']',
            r'<video[^>]+data-src=["\']([^"\']+)["\']',
            r'<video[^>]+data-url=["\']([^"\']+)["\']',
        ]:
            v_match = re.search(p, page_html, re.I)
            if v_match:
                stream_url = urllib.parse.urljoin(clean_url, v_match.group(1))
                break

    # 4. Check player configurations (DPlayer, JWPlayer, ArtPlayer, VideoJS, Plyr)
    if not stream_url:
        for p in [
            r'url\s*:\s*["\'](https?://[^"\']+\.(?:m3u8|mp4|webm)[^"\']*)["\']',
            r'file\s*:\s*["\'](https?://[^"\']+\.(?:m3u8|mp4|webm)[^"\']*)["\']',
            r'src\s*:\s*["\'](https?://[^"\']+\.(?:m3u8|mp4|webm)[^"\']*)["\']',
            r'"contentUrl"\s*:\s*["\'](https?://[^"\']+)["\']',
        ]:
            pm = re.search(p, page_html, re.I)
            if pm:
                stream_url = pm.group(1)
                break

    # 5. Check direct m3u8 or mp4 matches in script contents
    if not stream_url:
        m3u8_matches = re.findall(r'["\'](https?://[^"\']+\.(?:m3u8|mp4)(?:\?[^"\']*)?)["\']', page_html)
        if m3u8_matches:
            stream_url = m3u8_matches[0]

    # 6. Check iframes for known video links or embed players (depth limit 1)
    if not stream_url and depth == 0:
        iframes = re.findall(r'<iframe[^>]+src=["\']([^"\']+)["\']', page_html, re.I)
        for ifr in iframes:
            full_ifr = urllib.parse.urljoin(clean_url, ifr)
            if any(k in full_ifr.lower() for k in ['.m3u8', '.mp4', 'dailymotion', 'vimeo', 'youtube', 'rumble', 'embed', 'player', 'stream']):
                nested = resolve_webpage_media(full_ifr, depth=1)
                if nested and nested.get('stream_url'):
                    if title:
                        nested['title'] = title
                    if thumbnail and not nested.get('thumbnail'):
                        nested['thumbnail'] = thumbnail
                    return nested

    if stream_url:
        return {
            'stream_url': stream_url,
            'title': title or "Web Video",
            'thumbnail': thumbnail,
            'platform': platform,
            'headers': headers_for_stream,
            'page_url': clean_url,
        }
    return None


def resolve_suno_fallback(url: str) -> dict | None:
    """Extract audio from Suno AI music pages.
    URL formats: suno.com/s/{id}  |  suno.com/song/{uuid}
    CDN pattern: cdn1.suno.ai/{uuid}.mp3  |  cloudfront.net/.../{uuid}.m4a
    Strategies:
      1. Follow redirects and extract 36-char song UUID
      2. Direct CDN MP3 check (cdn1.suno.ai / cdn2.suno.ai)
      3. Scrape page HTML for title, cover, and streaming media URLs
      4. Detect Suno DRM protection (Eden / 1.0.0 encoding) and provide actionable info
    """
    clean_url = follow_redirects(url)
    ctx = ssl._create_unverified_context()

    # ── Extract clip UUID from URL or page redirect ──────────────────────
    clip_id = None
    uuid_m = re.search(r'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', clean_url, re.I)
    if uuid_m:
        clip_id = uuid_m.group(1).lower()

    hdrs = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        "Accept": "*/*",
        "Referer": "https://suno.com/",
        "Origin": "https://suno.com",
    }

    def _make_result(audio_url, title, image_url="", uploader="Suno AI", dur=0, error=None):
        d = f"{int(dur)//60}:{int(dur)%60:02d}" if dur else "?"
        res = {
            "stream_url": audio_url,
            "title": (title or "Suno AI Song")[:120],
            "thumbnail": image_url or "",
            "platform": "Suno AI",
            "duration": d,
            "uploader": uploader or "Suno AI",
            "headers": {"Referer": "https://suno.com/", "User-Agent": hdrs["User-Agent"]},
            "page_url": clean_url,
        }
        if error:
            res["error"] = error
        return res

    # ── Strategy 1: Direct CDN MP3 (for public unencrypted tracks) ────────
    if clip_id:
        for cdn_host in ["cdn1.suno.ai", "cdn2.suno.ai"]:
            cdn_mp3 = f"https://{cdn_host}/{clip_id}.mp3"
            try:
                req = urllib.request.Request(cdn_mp3, headers=hdrs, method="HEAD")
                with urllib.request.urlopen(req, timeout=6, context=ctx) as r:
                    if r.status == 200:
                        return _make_result(cdn_mp3, f"Suno Song {clip_id[:8]}")
            except Exception:
                pass

    # ── Strategy 2: Scrape page HTML for title, artwork, and streams ─────
    try:
        page_hdrs = {**hdrs, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9"}
        req = urllib.request.Request(clean_url, headers=page_hdrs)
        with urllib.request.urlopen(req, timeout=12, context=ctx) as r:
            final_page_url = r.geturl()
            html = r.read().decode("utf-8", errors="ignore")

        # Update clip_id if redirect revealed UUID
        if not clip_id:
            m_uuid = re.search(r'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', final_page_url, re.I)
            if m_uuid:
                clip_id = m_uuid.group(1).lower()

        # Parse title
        t_m = re.search(r'<title>(.*?)</title>', html, re.I)
        page_title = ""
        if t_m:
            page_title = html_lib.unescape(t_m.group(1)).split("|")[0].strip()
            # Remove trailing author info from title if present
            page_title = re.sub(r'\s+by\s+[^|]+$', '', page_title).strip()

        # Parse cover image
        img_m = re.search(r'(https://cdn\d*\.suno\.(?:ai|com)/image(?:_large)?_[A-Za-z0-9_-]+\.(?:jpeg|jpg|png|webp))', html)
        image_url = img_m.group(1).rstrip('\\').strip() if img_m else ""

        # Scan for direct audio URLs
        audio_patterns = [
            r'(https://[a-z0-9]+\.cloudfront\.net/[^"\'\s\\]+\.(?:m4a|mp3|aac|ogg|wav))',
            r'(https://cdn\d*\.suno\.(?:ai|com)/[^"\'\s\\]+\.(?:m4a|mp3|aac|ogg|wav))',
            r'(https://audiopipe\.suno\.ai/[^"\'\s\\]+)',
        ]
        found_audios = []
        for p in audio_patterns:
            for m_aud in re.findall(p, html):
                cleaned = m_aud.rstrip('\\').strip()
                if cleaned not in found_audios and not cleaned.endswith('sil-100.mp3'):
                    found_audios.append(cleaned)

        # Check if track uses Suno Eden DRM (1.0.0 encoding)
        has_drm = ('"encoding":"1.0.0"' in html or 'm4a-opus' in html or 'eden' in html.lower())

        # Test found audios
        for aud in found_audios:
            try:
                test_req = urllib.request.Request(aud, headers=hdrs)
                test_req.add_header("Range", "bytes=0-1024")
                with urllib.request.urlopen(test_req, timeout=5, context=ctx) as tr:
                    if tr.status in (200, 206):
                        initial_bytes = tr.read(16)
                        # Ensure not encrypted garbage if DRM flagged
                        if not has_drm or initial_bytes.startswith(b'ftyp') or initial_bytes.startswith(b'ID3') or initial_bytes.startswith(b'\xff\xfb'):
                            return _make_result(aud, page_title, image_url)
            except Exception:
                pass

        # If clip_id is known, retry CDN direct MP3
        if clip_id:
            for cdn_host in ["cdn1.suno.ai", "cdn2.suno.ai"]:
                cdn_mp3 = f"https://{cdn_host}/{clip_id}.mp3"
                try:
                    req2 = urllib.request.Request(cdn_mp3, headers=hdrs, method="HEAD")
                    with urllib.request.urlopen(req2, timeout=5, context=ctx) as r2:
                        if r2.status == 200:
                            return _make_result(cdn_mp3, page_title or f"Suno Song {clip_id[:8]}", image_url)
                except Exception:
                    pass

        # If page was successfully parsed but stream is DRM-protected
        if has_drm:
            err_msg = (
                "Suno AI protects this track with Eden DRM and blocks direct CDN downloads (HTTP 403). "
                "To download it, open the song on suno.com and click '...' (More Actions) → Download."
            )
            return _make_result("", page_title or "Suno AI Protected Track", image_url, error=err_msg)

    except Exception:
        pass

    return _make_result(
        "",
        "Suno AI Track",
        "",
        error=(
            "Suno AI blocks direct third-party downloads (CDN HTTP 403 / Eden DRM). "
            "To download your track, open it on suno.com and click '...' (More Actions) → Download."
        ),
    )


def resolve_any_media(url: str) -> dict | None:
    """Master fallback resolver: Direct links, TikTok, Facebook, Instagram, Suno, and any web video."""
    clean = extract_clean_url(url)
    if not clean:
        return None

    # 1. Direct video/audio stream check
    direct = check_direct_video_url(clean)
    if direct:
        return direct

    lower = clean.lower()

    # 2. TikTok
    if "tiktok.com" in lower:
        tt = resolve_tiktok_fallback(clean)
        if tt:
            return tt

    # 3. Facebook
    if "facebook.com" in lower or "fb.watch" in lower or "fb.com" in lower:
        fb = resolve_facebook_fallback(clean)
        if fb:
            return fb

    # 4. Instagram
    if "instagram.com" in lower or "instagr.am" in lower:
        ig = resolve_instagram_fallback(clean)
        if ig:
            return ig

    # 5. Suno AI music
    if "suno.com" in lower or "suno.ai" in lower:
        suno = resolve_suno_fallback(clean)
        if suno:
            return suno

    # YouTube must only use yt-dlp (never generic HTML scraping)
    if "youtube.com" in lower or "youtu.be" in lower:
        return None

    # 6. Generic Web video resolver
    return resolve_webpage_media(clean)


def download_with_ffmpeg(task_id: str, stream_url: str, title: str, mode: str, quality: str, headers: dict = None):
    """Download HLS (.m3u8) or direct video streams with FFmpeg and track progress."""
    with task_lock:
        tasks[task_id]["status"] = "downloading"
        tasks[task_id]["progress"] = "0%"

    try:
        safe_title = re.sub(r'[\\/*?:"<>|]', '_', title).strip() or "video"
        safe_title = safe_title[:120]
        ext = "mp3" if mode == "mp3" else "mp4"
        out_filename = f"{safe_title}.{ext}"
        out_filepath = os.path.join(DOWNLOAD_DIR, out_filename)

        cmd = [FFMPEG_PATH or "ffmpeg.exe", "-y"]
        if headers:
            header_lines = "".join(f"{k}: {v}\r\n" for k, v in headers.items())
            cmd += ["-headers", header_lines]
        else:
            cmd += ["-headers", "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n"]

        cmd += ["-i", stream_url]

        if mode == "mp3":
            bitrate = "320k" if quality == "0" else ("192k" if quality == "2" else ("128k" if quality == "5" else "64k"))
            cmd += ["-vn", "-acodec", "libmp3lame", "-b:a", bitrate]
        else:
            # -c:v copy preserves original quality instantly; -c:a aac ensures universal audio compatibility
            cmd += ["-c:v", "copy", "-c:a", "aac", "-movflags", "+faststart"]

        cmd += ["-progress", "pipe:1", out_filepath]

        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, cwd=DOWNLOAD_DIR)

        for line in proc.stdout:
            line = line.strip()
            if line.startswith("out_time="):
                time_str = line.split("=")[-1]
                hms = time_str.split(".")[0]
                with task_lock:
                    tasks[task_id]["progress"] = f"Saving {hms}"
            elif line.startswith("progress=end"):
                break

        proc.wait()

        # If stream copy failed (e.g. incompatible stream container), retry once with transcode
        if proc.returncode != 0 and (not os.path.exists(out_filepath) or os.path.getsize(out_filepath) == 0):
            print(f"⚠️ Stream copy failed for {stream_url}, retrying with transcode...")
            retry_cmd = [FFMPEG_PATH or "ffmpeg.exe", "-y"]
            if headers:
                retry_cmd += ["-headers", "".join(f"{k}: {v}\r\n" for k, v in headers.items())]
            retry_cmd += ["-i", stream_url]
            if mode == "mp3":
                retry_cmd += ["-vn", "-acodec", "libmp3lame", "-b:a", "192k"]
            else:
                retry_cmd += ["-c:v", "libx264", "-preset", "fast", "-crf", "23", "-c:a", "aac", "-movflags", "+faststart"]
            retry_cmd += ["-progress", "pipe:1", out_filepath]

            proc2 = subprocess.run(retry_cmd, capture_output=True, text=True, cwd=DOWNLOAD_DIR)
            if proc2.returncode != 0 and (not os.path.exists(out_filepath) or os.path.getsize(out_filepath) == 0):
                if os.path.exists(out_filepath) and os.path.getsize(out_filepath) == 0:
                    try:
                        os.remove(out_filepath)
                    except Exception:
                        pass
                stderr_lines = [ln.strip() for ln in (proc2.stderr or "").splitlines() if ln.strip()]
                last_line = stderr_lines[-1] if stderr_lines else ""
                if proc2.returncode == 3199971767 or "invalid data found" in last_line.lower():
                    raise Exception("Invalid or unsupported media stream (FFmpeg could not read video data)")
                detail = f" ({last_line})" if last_line else ""
                raise Exception(f"FFmpeg exited with code {proc2.returncode}{detail}")

        with task_lock:
            tasks[task_id].update({
                "status": "done",
                "progress": "100%",
                "filename": out_filename,
                "filepath": out_filepath,
            })
    except Exception as e:
        with task_lock:
            tasks[task_id].update({"status": "error", "error": f"Download failed: {str(e)}"})


def run_download(task_id: str, url: str, mode: str, quality: str):
    """Run yt-dlp with smart format selection, or fallback to specialized/FFmpeg stream downloaders."""
    clean_url = follow_redirects(extract_clean_url(url))
    with task_lock:
        tasks[task_id]["status"] = "downloading"
        tasks[task_id]["progress"] = "0%"

    candidates = normalize_tiktok_url(clean_url) if "tiktok.com" in clean_url.lower() else [clean_url]
    if clean_url not in candidates:
        candidates.append(clean_url)

    # 1. Check if any candidate was already resolved to a direct stream (or is direct media)
    cached = None
    with resolved_cache_lock:
        for c in candidates + [url]:
            if c in resolved_cache:
                cached = resolved_cache[c]
                break

    direct = check_direct_video_url(clean_url)
    if direct:
        cached = direct

    if cached and cached.get("stream_url"):
        download_with_ffmpeg(
            task_id,
            cached["stream_url"],
            cached.get("title", "video"),
            mode,
            quality,
            cached.get("headers"),
        )
        return

    # 1.5. Check specialized fallbacks first for TikTok
    if "tiktok.com" in clean_url.lower():
        for cand in candidates:
            tt_res = resolve_tiktok_fallback(cand)
            if tt_res and tt_res.get("stream_url"):
                with resolved_cache_lock:
                    resolved_cache[clean_url] = tt_res
                    resolved_cache[cand] = tt_res
                download_with_ffmpeg(
                    task_id,
                    tt_res["stream_url"],
                    tt_res.get("title", "TikTok Video"),
                    mode,
                    quality,
                    tt_res.get("headers"),
                )
                return

    # 1.6. Suno AI fast-path (yt-dlp doesn't support Suno — go direct)
    if "suno.com" in clean_url.lower() or "suno.ai" in clean_url.lower():
        suno_res = resolve_suno_fallback(clean_url)
        if suno_res:
            if suno_res.get("error"):
                with task_lock:
                    tasks[task_id].update({"status": "error", "error": suno_res["error"]})
                return
            if suno_res.get("stream_url"):
                with resolved_cache_lock:
                    resolved_cache[clean_url] = suno_res
                download_with_ffmpeg(
                    task_id,
                    suno_res["stream_url"],
                    suno_res.get("title", "Suno AI Song"),
                    mode,
                    quality,
                    suno_res.get("headers"),
                )
                return

    # 2. Try yt-dlp across candidates
    last_err = None
    for cand in candidates:
        try:
            import yt_dlp

            downloaded_filepath = [None]

            def progress_hook(d):
                if d.get("status") == "downloading":
                    pct = None
                    raw = d.get("_percent_str", "")
                    if raw:
                        clean = "".join(c for c in raw if c.isdigit() or c in ".%").strip().rstrip("%")
                        if clean:
                            try:
                                float(clean)
                                pct = clean
                            except ValueError:
                                pass
                    if not pct:
                        total = d.get("total_bytes") or d.get("total_bytes_estimate")
                        downloaded = d.get("downloaded_bytes")
                        if total and downloaded and total > 0:
                            pct = str(round(downloaded / total * 100, 1))
                    if pct:
                        with task_lock:
                            tasks[task_id]["progress"] = pct + "%"
                elif d.get("status") == "finished":
                    fn = d.get("filename")
                    if fn:
                        downloaded_filepath[0] = fn

            ydl_opts = dict(YTDLP_COMMON_OPTS)
            ydl_opts.update({
                "outtmpl": os.path.join(DOWNLOAD_DIR, "%(title).55s.%(ext)s"),
                "progress_hooks": [progress_hook],
                "windowsfilenames": True,
                "format_sort": ["res", "ext:mp4:m4a", "codec:h264:m4a"],
                "retries": 5,
                "fragment_retries": 5,
                "socket_timeout": 30,
                "concurrent_fragment_downloads": 4,
            })

            if FFMPEG_DIR:
                ydl_opts["ffmpeg_location"] = FFMPEG_DIR

            _apply_cookies(ydl_opts, cand)

            if mode == "mp3":
                audio_q = quality if quality in ["0", "2", "5", "9"] else "0"
                ydl_opts.update({
                    "extract_audio": True,
                    "audio_format": "mp3",
                    "audio_quality": audio_q,
                    "format": "bestaudio/best",
                    "postprocessors": [{
                        "key": "FFmpegExtractAudio",
                        "preferredcodec": "mp3",
                        "preferredquality": "320" if audio_q == "0" else ("192" if audio_q == "2" else ("128" if audio_q == "5" else "64")),
                    }],
                })
            else:
                if quality == "best":
                    ydl_opts["format"] = "bestvideo*+bestaudio/best"
                else:
                    ydl_opts["format"] = (
                        f"bestvideo*[height<=?{quality}]+bestaudio/best[height<=?{quality}]/"
                        f"best[height<=?{quality}]/bestvideo*+bestaudio/best"
                    )
                ydl_opts["merge_output_format"] = "mp4"
                ydl_opts["postprocessors"] = [{
                    "key": "FFmpegVideoRemuxer",
                    "preferedformat": "mp4",
                }]

            def _execute_ytdlp(opts_dict):
                with yt_dlp.YoutubeDL(opts_dict) as ydl:
                    info = ydl.extract_info(cand, download=True)

                    item = info
                    if "entries" in info and info["entries"]:
                        item = next((e for e in info["entries"] if e), info)

                    filepath = ydl.prepare_filename(item)
                    target_ext = ".mp3" if mode == "mp3" else ".mp4"
                    base_path = os.path.splitext(filepath)[0]
                    expected_filepath = base_path + target_ext

                    final_filepath = None
                    if os.path.exists(expected_filepath):
                        final_filepath = expected_filepath
                    elif os.path.exists(filepath):
                        final_filepath = filepath
                    elif downloaded_filepath[0] and os.path.exists(downloaded_filepath[0]):
                        final_filepath = downloaded_filepath[0]
                    else:
                        actual_req = item.get("requested_downloads")
                        if actual_req and actual_req[0].get("filepath") and os.path.exists(actual_req[0].get("filepath")):
                            final_filepath = actual_req[0].get("filepath")
                        else:
                            base_name = os.path.basename(base_path)
                            if os.path.exists(DOWNLOAD_DIR):
                                for f in os.listdir(DOWNLOAD_DIR):
                                    if f.startswith(base_name[:30]):
                                        candidate = os.path.join(DOWNLOAD_DIR, f)
                                        if os.path.isfile(candidate):
                                            final_filepath = candidate
                                            break

                    if not final_filepath:
                        final_filepath = expected_filepath

                    filename = os.path.basename(final_filepath)
                    with task_lock:
                        tasks[task_id].update({
                            "status": "done",
                            "progress": "100%",
                            "filename": filename,
                            "filepath": final_filepath,
                        })

            try:
                _execute_ytdlp(ydl_opts)
                return
            except Exception as primary_err:
                print(f"❌ [yt-dlp] Download failed for {cand}: {primary_err}")
                is_yt = "youtube.com" in cand.lower() or "youtu.be" in cand.lower()
                if is_yt:
                    downloaded_filepath[0] = None
                    fallback_opts = dict(ydl_opts)
                    fallback_opts["extractor_args"] = {"youtube": {"player_client": ["android", "web", "ios"]}}
                    if mode != "mp3":
                        fallback_opts["format"] = "best[ext=mp4]/best"
                        fallback_opts.pop("merge_output_format", None)
                        fallback_opts.pop("postprocessors", None)
                    try:
                        print(f"🔄 [yt-dlp] Retrying YouTube fallback clients for {cand} (mode={mode})...")
                        _execute_ytdlp(fallback_opts)
                        return
                    except Exception as fb_err:
                        print(f"❌ [yt-dlp] Fallback failed for {cand}: {fb_err}")
                        raise fb_err
                raise primary_err
        except Exception as e:
            last_err = e
            continue

    # 3. Fallback to master media resolver
    for cand in candidates + [clean_url]:
        fallback_res = resolve_any_media(cand)
        if fallback_res and fallback_res.get("stream_url"):
            with resolved_cache_lock:
                resolved_cache[clean_url] = fallback_res
                resolved_cache[cand] = fallback_res
            download_with_ffmpeg(
                task_id,
                fallback_res["stream_url"],
                fallback_res.get("title", "video"),
                mode,
                quality,
                fallback_res.get("headers"),
            )
            return

    err_msg = str(last_err or "Could not extract or download video stream.")
    err_msg = re.sub(r"^ERROR:\s*", "", err_msg)
    err_msg = re.sub(r"\[[^\]]+\]\s*", "", err_msg)
    err_msg = re.sub(r"\(caused by [^)]+\)", "", err_msg)

    # Friendly messages for common platform restrictions
    if last_err and _is_ip_blocked_error(last_err):
        is_tt = "tiktok.com" in clean_url.lower()
        cookie_hint = ""
        if is_tt:
            cookie_hint = (
                " To bypass this, export your TikTok cookies from Chrome "
                "(use the 'Get cookies.txt LOCALLY' extension) and save the file as "
                "'tiktok_cookies.txt' in the app folder, then try again."
            )
        elif "facebook.com" in clean_url.lower() or "fb." in clean_url.lower():
            cookie_hint = " Try exporting your Facebook browser cookies as 'cookies.txt' into the app folder."
        elif "instagram.com" in clean_url.lower():
            cookie_hint = " Try exporting your Instagram browser cookies as 'cookies.txt' into the app folder."
        err_msg = f"This content is geo-restricted or requires login.{cookie_hint}"

    elif "shortdrama" in clean_url.lower() and "tiktok.com" in clean_url.lower():
        err_msg = (
            "TikTok Short Drama episodes cannot be downloaded directly from the browser address bar URL. "
            "💡 Easy Solution: On the TikTok video player, click the Share button (arrow icon ↗ next to Like/Comment) "
            "→ 'Copy link', then paste that copied link here to download immediately!"
        )

    with task_lock:
        tasks[task_id].update({"status": "error", "error": err_msg.strip()})


def fast_verify_oembed(url: str) -> dict | None:
    """Instantly fetch title, author, thumbnail via fast public oEmbed endpoints in ~200ms."""
    lower = url.lower()
    ctx = ssl._create_unverified_context()
    hdrs = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"}

    # 1. YouTube oEmbed (~200ms)
    if "youtube.com" in lower or "youtu.be" in lower:
        try:
            enc = urllib.parse.quote(url, safe="")
            oe = f"https://www.youtube.com/oembed?url={enc}&format=json"
            req = urllib.request.Request(oe, headers=hdrs)
            with urllib.request.urlopen(req, timeout=2.5, context=ctx) as r:
                d = json.loads(r.read())
            v_m = re.search(r'(?:v=|youtu\.be/|shorts/)([a-zA-Z0-9_-]{11})', url)
            vid = v_m.group(1) if v_m else ""
            thumb = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg" if vid else (d.get("thumbnail_url") or "")
            return {
                "title": d.get("title") or "YouTube Video",
                "duration": "?",
                "thumbnail": thumb,
                "uploader": d.get("author_name") or "YouTube Creator",
                "platform": "YouTube",
                "url": url,
            }
        except Exception:
            pass

    # 2. Vimeo oEmbed (~250ms)
    if "vimeo.com" in lower:
        try:
            enc = urllib.parse.quote(url, safe="")
            oe = f"https://vimeo.com/api/oembed.json?url={enc}"
            req = urllib.request.Request(oe, headers=hdrs)
            with urllib.request.urlopen(req, timeout=2.5, context=ctx) as r:
                d = json.loads(r.read())
            sec = int(d.get("duration", 0))
            dur = f"{sec // 60}:{sec % 60:02d}" if sec else "?"
            return {
                "title": d.get("title") or "Vimeo Video",
                "duration": dur,
                "thumbnail": d.get("thumbnail_url") or "",
                "uploader": d.get("author_name") or "Vimeo Creator",
                "platform": "Vimeo",
                "url": url,
            }
        except Exception:
            pass

    # 3. SoundCloud oEmbed (~200ms)
    if "soundcloud.com" in lower:
        try:
            enc = urllib.parse.quote(url, safe="")
            oe = f"https://soundcloud.com/oembed?url={enc}&format=json"
            req = urllib.request.Request(oe, headers=hdrs)
            with urllib.request.urlopen(req, timeout=2.5, context=ctx) as r:
                d = json.loads(r.read())
            return {
                "title": d.get("title") or "SoundCloud Track",
                "duration": "?",
                "thumbnail": d.get("thumbnail_url") or "",
                "uploader": d.get("author_name") or "SoundCloud Artist",
                "platform": "SoundCloud",
                "url": url,
            }
        except Exception:
            pass

    return None


def get_info(url: str) -> dict:
    """Fetch video metadata: title, duration, thumbnail, and detected platform from any link."""
    raw_clean = extract_clean_url(url)
    if not raw_clean:
        return {"error": "Invalid or empty URL provided"}

    # Only follow redirects for known shorteners to avoid 2-6s latency penalty on standard URLs
    short_markers = ["youtu.be/", "vm.tiktok.com/", "vt.tiktok.com/", "fb.watch/", "t.co/", "bit.ly/", "tinyurl.com/", "/s/", "/share/"]
    if any(m in raw_clean.lower() for m in short_markers):
        clean_url = follow_redirects(raw_clean)
    else:
        clean_url = raw_clean

    candidates = normalize_tiktok_url(clean_url) if "tiktok.com" in clean_url.lower() else [clean_url]
    if clean_url not in candidates:
        candidates.append(clean_url)

    # 1. First check resolved cache across all candidates (instant, 0ms)
    with resolved_cache_lock:
        for c in candidates + [url, raw_clean]:
            if c in resolved_cache:
                cached = resolved_cache[c]
                return {
                    "title": cached.get("title", "Online Video"),
                    "duration": cached.get("duration", "?"),
                    "thumbnail": cached.get("thumbnail", ""),
                    "uploader": cached.get("uploader", ""),
                    "platform": cached.get("platform", "Web Video"),
                    "url": clean_url,
                    "can_preview": bool(cached.get("stream_url")),
                }

    # 2. Check direct media files (instant detection, 0ms)
    direct = check_direct_video_url(clean_url)
    if direct:
        with resolved_cache_lock:
            resolved_cache[clean_url] = direct
        return {
            "title": direct.get("title", "Direct Video Stream"),
            "duration": "?",
            "thumbnail": "",
            "uploader": direct.get("uploader", ""),
            "platform": "Direct Video Link",
            "url": clean_url,
        }

    # 2.3. Blazing fast instant oEmbed verification (< 300ms for YouTube, Vimeo, SoundCloud)
    fast_meta = fast_verify_oembed(clean_url)
    if fast_meta:
        with resolved_cache_lock:
            resolved_cache[clean_url] = fast_meta
        return fast_meta

    # 2.5. Fast-path for TikTok links
    if "tiktok.com" in clean_url.lower():
        tt_res = resolve_tiktok_fallback(clean_url)
        if tt_res:
            with resolved_cache_lock:
                resolved_cache[clean_url] = tt_res
            return tt_res

    # 2.7. Suno AI fast-path (before yt-dlp which doesn't support Suno)
    if "suno.com" in clean_url.lower() or "suno.ai" in clean_url.lower():
        suno_res = resolve_suno_fallback(clean_url)
        if suno_res:
            if suno_res.get("error"):
                return {"error": suno_res["error"]}
            with resolved_cache_lock:
                resolved_cache[clean_url] = suno_res
            return suno_res

    # 3. Optimized yt-dlp extraction (fast metadata mode, tight socket timeout)
    for cand in [clean_url] + [c for c in candidates if c != clean_url][:1]:
        try:
            import yt_dlp
            opts = dict(YTDLP_COMMON_OPTS)
            opts.update({
                "quiet": True,
                "no_warnings": True,
                "noplaylist": True,
                "skip_download": True,
                "socket_timeout": 5,
                "retries": 1,
                "lazy_playlist": True,
            })
            if FFMPEG_DIR:
                opts["ffmpeg_location"] = FFMPEG_DIR
            _apply_cookies(opts, cand)

            with yt_dlp.YoutubeDL(opts) as ydl:
                data = ydl.extract_info(cand, download=False)

            if data:
                item = data
                if "entries" in data and data["entries"]:
                    item = next((e for e in data["entries"] if e), data)

                raw_title = item.get("title") or ""
                parsed_path = urllib.parse.urlparse(clean_url).path
                fallback_name = Path(parsed_path).stem if parsed_path else "Online Video"
                title = raw_title if raw_title and not raw_title.startswith("http") else fallback_name

                duration = item.get("duration_string")
                if not duration and item.get("duration"):
                    try:
                        sec_int = int(item["duration"])
                        mins, secs = divmod(sec_int, 60)
                        hours, mins = divmod(mins, 60)
                        duration = f"{hours}:{mins:02d}:{secs:02d}" if hours else f"{mins}:{secs:02d}"
                    except Exception:
                        duration = "?"

                thumbnail = item.get("thumbnail") or ""
                if not thumbnail and item.get("thumbnails"):
                    try:
                        thumbnail = item.get("thumbnails")[-1].get("url", "")
                    except Exception:
                        pass

                uploader = item.get("uploader") or item.get("channel") or item.get("creator") or item.get("uploader_id") or ""

                extractor_key = item.get("extractor_key") or data.get("extractor_key") or ""
                extractor_id = (item.get("extractor") or data.get("extractor") or "").lower()

                domain = urllib.parse.urlparse(clean_url).netloc.lower()
                platform = "Web Video"
                if "youtube" in extractor_id or "youtu.be" in domain or "youtube.com" in domain:
                    platform = "YouTube"
                elif "tiktok" in extractor_id or "tiktok.com" in domain:
                    platform = "TikTok"
                elif "facebook" in extractor_id or "fb" in extractor_id or "facebook.com" in domain or "fb.watch" in domain or "fb.com" in domain:
                    platform = "Facebook"
                elif "instagram" in extractor_id or "instagram.com" in domain or "instagr.am" in domain:
                    platform = "Instagram"
                elif "twitter" in extractor_id or "x.com" in domain or "twitter.com" in domain:
                    platform = "X / Twitter"
                elif "reddit" in extractor_id or "reddit.com" in domain:
                    platform = "Reddit"
                elif "vimeo" in extractor_id or "vimeo.com" in domain:
                    platform = "Vimeo"
                elif "twitch" in extractor_id or "twitch.tv" in domain:
                    platform = "Twitch"
                elif "bilibili" in extractor_id or "bilibili.com" in domain or "b23.tv" in domain:
                    platform = "Bilibili"
                elif "dailymotion" in extractor_id or "dailymotion.com" in domain:
                    platform = "Dailymotion"
                elif "pinterest" in extractor_id or "pinterest.com" in domain or "pin.it" in domain:
                    platform = "Pinterest"
                elif "threads" in extractor_id or "threads.net" in domain:
                    platform = "Threads"
                elif "suno" in extractor_id or "suno.com" in domain or "suno.ai" in domain:
                    platform = "Suno AI"
                elif "soundcloud" in extractor_id or "soundcloud.com" in domain:
                    platform = "SoundCloud"
                elif any(ext in parsed_path.lower() for ext in DIRECT_VIDEO_EXTENSIONS):
                    platform = "Direct Video Link"
                elif "generic" in extractor_id:
                    platform = domain.replace("www.", "").capitalize() if domain else "Web Video"
                elif extractor_key:
                    platform = extractor_key

                result = {
                    "title": title,
                    "duration": duration or "?",
                    "thumbnail": thumbnail or "",
                    "uploader": uploader or "Online Creator",
                    "platform": platform,
                    "url": clean_url,
                }
                with resolved_cache_lock:
                    resolved_cache[clean_url] = result
                    resolved_cache[cand] = result
                return result
        except Exception as ex:
            if _is_ip_blocked_error(ex):
                # Surface a helpful message immediately — no point trying other candidates
                is_tt = "tiktok.com" in clean_url.lower()
                if is_tt and "shortdrama" in clean_url.lower():
                    return {
                        "error": (
                            "TikTok Short Drama episodes cannot be downloaded directly from the browser address bar URL. "
                            "💡 Easy Solution: On the TikTok video player, click the Share button (arrow icon ↗ next to Like/Comment) "
                            "→ 'Copy link', then paste that copied link here to download immediately!"
                        )
                    }
                cookie_hint = " Try placing a 'tiktok_cookies.txt' (TikTok) or 'cookies.txt' (other sites) in the app folder." if is_tt else ""
                return {"error": f"This content is geo-restricted or requires a login.{cookie_hint}"}
            continue

    # 4. Fallback to master resolver across candidates
    for cand in candidates + [clean_url]:
        resolved = resolve_any_media(cand)
        if resolved:
            with resolved_cache_lock:
                resolved_cache[clean_url] = resolved
                resolved_cache[cand] = resolved
            return {
                "title": resolved.get("title", "Online Video"),
                "duration": resolved.get("duration", "?"),
                "thumbnail": resolved.get("thumbnail", ""),
                "uploader": resolved.get("uploader", ""),
                "platform": resolved.get("platform", "Web Video"),
                "url": clean_url,
            }

    if "shortdrama" in clean_url.lower() and "tiktok.com" in clean_url.lower():
        return {
            "error": (
                "TikTok Short Drama episodes cannot be downloaded directly from the browser address bar URL. "
                "💡 Easy Solution: On the TikTok video player, click the Share button (arrow icon ↗ next to Like/Comment) "
                "→ 'Copy link', then paste that copied link here to download immediately!"
            )
        }
    return {"error": "Could not find or extract video from this link. Please ensure the link is public and contains video content."}


# ── Routes ──────────────────────────────────────────────────────────────────

@app.errorhandler(Exception)
def handle_exception(e):
    """Ensure all unhandled Python exceptions return clean JSON instead of HTML error pages."""
    return jsonify({"error": f"Python internal error: {str(e)}"}), 500


@app.route("/favicon.ico")
def favicon():
    return "", 204


def _fmt_ts(seconds: float) -> str:
    sec = max(0, int(seconds))
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def _parse_ts_str(ts_str: str) -> float:
    parts = ts_str.strip().replace(",", ".").split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        elif len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        return float(parts[0])
    except Exception:
        return 0.0


def _parse_subtitle_payload(raw_text: str, ext: str = "") -> list[dict]:
    """Parse json3, vtt, srt, or xml/srv3 subtitle content into [{start, duration, timestamp, text}]."""
    segments = []
    if not raw_text or not raw_text.strip():
        return segments

    stripped = raw_text.strip()

    # 1. JSON3 format (YouTube)
    if ext == "json3" or (stripped.startswith("{") and '"events"' in stripped):
        try:
            data = json.loads(stripped)
            for ev in data.get("events", []):
                segs = ev.get("segs")
                if not segs:
                    continue
                txt = "".join(s.get("utf8", "") for s in segs).replace("\n", " ").strip()
                txt = re.sub(r"\s+", " ", txt)
                if not txt:
                    continue
                start_sec = float(ev.get("tStartMs", 0)) / 1000.0
                dur_sec = float(ev.get("dDurationMs", 3000)) / 1000.0
                if segments and segments[-1]["text"] == txt:
                    continue
                segments.append({
                    "start": round(start_sec, 2),
                    "duration": round(dur_sec, 2),
                    "timestamp": _fmt_ts(start_sec),
                    "text": txt,
                })
            if segments:
                return segments
        except Exception:
            pass

    # 2. WebVTT / SRT format
    if "-->" in stripped:
        lines = stripped.splitlines()
        i = 0
        n = len(lines)
        ts_pattern = re.compile(
            r"((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{2,3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{2,3})"
        )
        while i < n:
            m = ts_pattern.search(lines[i])
            if m:
                start_sec = _parse_ts_str(m.group(1))
                end_sec = _parse_ts_str(m.group(2))
                dur_sec = max(0.5, end_sec - start_sec)
                i += 1
                text_lines = []
                while i < n and lines[i].strip() and not ts_pattern.search(lines[i]):
                    line_clean = lines[i].strip()
                    if not line_clean.isdigit():
                        text_lines.append(line_clean)
                    i += 1
                raw_cue = " ".join(text_lines)
                # Strip VTT inline tags like <00:00:01.200><c>word</c>
                raw_cue = re.sub(r"<[^>]+>", "", raw_cue)
                raw_cue = html_lib.unescape(raw_cue).strip()
                raw_cue = re.sub(r"\s+", " ", raw_cue)
                if raw_cue:
                    if segments and segments[-1]["text"] == raw_cue:
                        pass
                    elif segments and raw_cue.startswith(segments[-1]["text"]) and (start_sec - segments[-1]["start"]) < 4.0:
                        segments[-1]["text"] = raw_cue
                    else:
                        segments.append({
                            "start": round(start_sec, 2),
                            "duration": round(dur_sec, 2),
                            "timestamp": _fmt_ts(start_sec),
                            "text": raw_cue,
                        })
            else:
                i += 1
        if segments:
            return segments

    # 3. XML / TTML / srv1 / srv3
    if "<text" in stripped or "<p " in stripped:
        for m in re.finditer(r'<(?:text|p)\b([^>]*)>(.*?)</(?:text|p)>', stripped, re.S | re.I):
            attrs, inner = m.group(1), m.group(2)
            txt = html_lib.unescape(re.sub(r"<[^>]+>", " ", inner)).strip()
            txt = re.sub(r"\s+", " ", txt)
            if not txt:
                continue
            sm = re.search(r'\b(?:start|t|begin)=["\']([^"\']+)["\']', attrs)
            dm = re.search(r'\b(?:dur|d)=["\']([^"\']+)["\']', attrs)
            start_val = sm.group(1) if sm else "0"
            dur_val = dm.group(1) if dm else "3"
            if ":" in start_val:
                start_sec = _parse_ts_str(start_val)
            else:
                val = float(re.sub(r"[^\d.]", "", start_val) or 0)
                start_sec = val / 1000.0 if ("t=" in attrs and val > 1000) else val
            dur_sec = float(re.sub(r"[^\d.]", "", dur_val) or 3)
            if "d=" in attrs and dur_sec > 100:
                dur_sec /= 1000.0
            if segments and segments[-1]["text"] == txt:
                continue
            segments.append({
                "start": round(start_sec, 2),
                "duration": round(dur_sec, 2),
                "timestamp": _fmt_ts(start_sec),
                "text": txt,
            })

    return segments


_WHISPER_MODEL_CACHE = {}
_WHISPER_LOCK = threading.Lock()


def _transcribe_stream_with_whisper(stream_url: str, headers: dict = None, lang_pref: str = "") -> dict | None:
    """Download audio from stream_url and transcribe spoken dialogue into timestamped segments using OpenAI Whisper."""
    if not stream_url:
        return None
    try:
        import whisper
        import torch
        import numpy as np
    except ImportError:
        return None

    ctx = ssl._create_unverified_context()
    req_headers = dict(headers or {})
    if "User-Agent" not in req_headers:
        req_headers["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"

    try:
        # 1. Stream first 75s of audio directly via FFmpeg with upstream headers
        ffmpeg_bin = FFMPEG_PATH or "ffmpeg"
        header_lines = "".join(f"{k}: {v}\r\n" for k, v in req_headers.items())
        cmd = [
            ffmpeg_bin, "-nostdin", "-threads", "0",
            "-headers", header_lines,
            "-i", stream_url,
            "-t", "75",
            "-vn", "-f", "s16le", "-ac", "1", "-acodec", "pcm_s16le", "-ar", "16000",
            "pipe:1",
        ]
        proc = subprocess.run(cmd, capture_output=True, timeout=45)
        if not proc.stdout or len(proc.stdout) < 8000:
            return None

        audio_np = np.frombuffer(proc.stdout, np.int16).flatten().astype(np.float32) / 32768.0
        if len(audio_np) < 8000:
            return None

        # 2. Load cached Whisper 'tiny' model using a writable cache directory (works for www-data on Ubuntu)
        with _WHISPER_LOCK:
            torch.set_num_threads(os.cpu_count() or 4)
            model_name = "tiny"
            home_cache = Path.home() / ".cache" / "whisper"
            if (home_cache / f"{model_name}.pt").exists():
                dl_root = str(home_cache)
            else:
                dl_root = os.path.join(DOWNLOAD_DIR, ".whisper_cache")
                os.makedirs(dl_root, exist_ok=True)
            if model_name not in _WHISPER_MODEL_CACHE:
                _WHISPER_MODEL_CACHE[model_name] = whisper.load_model(model_name, download_root=dl_root)
            model = _WHISPER_MODEL_CACHE[model_name]

            transcribe_kwargs = {
                "fp16": False,
                "beam_size": 1,
                "best_of": 1,
                "condition_on_previous_text": False,
            }
            if lang_pref == "en-translate":
                transcribe_kwargs["task"] = "translate"
            elif lang_pref and lang_pref not in ("auto", "caption", "whisper"):
                transcribe_kwargs["language"] = lang_pref.split("-")[0]

            res = model.transcribe(audio_np, **transcribe_kwargs)

        raw_segs = res.get("segments") or []
        segments = []
        for s in raw_segs:
            txt = (s.get("text") or "").strip()
            if not txt:
                continue
            start_s = float(s.get("start", 0.0))
            end_s = float(s.get("end", start_s + 3.0))
            segments.append({
                "start": round(start_s, 2),
                "duration": round(max(0.5, end_s - start_s), 2),
                "timestamp": _fmt_ts(start_s),
                "text": txt,
            })

        if not segments:
            return None

        detected_lang = res.get("language") or "auto"
        active_code = "en-translate" if lang_pref == "en-translate" else detected_lang
        avail_langs = [
            {"code": detected_lang, "name": f"AI Speech ({detected_lang.upper()})", "auto": True},
            {"code": "en-translate", "name": "AI Translate → English", "auto": True},
        ]
        return {
            "language": active_code,
            "available_languages": avail_langs,
            "segments": segments,
            "full_text": "\n".join(s["text"] for s in segments),
        }
    except Exception as e:
        print(f"⚠️ [Whisper] Audio transcription error: {e}")
        return None


def get_transcript(url: str, lang_pref: str = "") -> dict:
    """Extract timestamped transcript/subtitles or caption text for any video link."""
    raw_clean = extract_clean_url(url)
    if not raw_clean:
        return {"error": "Invalid or empty URL provided"}

    short_markers = ["youtu.be/", "vm.tiktok.com/", "vt.tiktok.com/", "fb.watch/", "t.co/", "bit.ly/", "tinyurl.com/", "/s/", "/share/"]
    clean_url = follow_redirects(raw_clean) if any(m in raw_clean.lower() for m in short_markers) else raw_clean
    ctx = ssl._create_unverified_context()
    ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"

    # 1. Special handling for TikTok Short Drama (/shortdrama/episode/{drama_id}/{ep_num})
    sd_fallback_notes = []
    sd_title = ""
    sd_author = ""
    sd_cover = ""
    sd_duration = "?"
    target_extract_url = clean_url

    if "tiktok.com" in clean_url.lower() and "shortdrama" in clean_url.lower():
        sd_m = re.search(r"/shortdrama/(?:episode|series)/(\d{15,25})(?:/(\d+))?", clean_url.split("?")[0])
        if sd_m:
            drama_id = sd_m.group(1)
            ep_num = int(sd_m.group(2) or 1)
            cursor = max(0, ep_num - 1)
            try:
                drama_api = (
                    f"https://www.tiktok.com/api/drama/episode/item_list/"
                    f"?dramaID={drama_id}&cursor={cursor}&count=5&aid=1988&language=en&region=US"
                )
                req = urllib.request.Request(drama_api, headers={
                    "User-Agent": ua,
                    "Referer": clean_url,
                    "Accept": "application/json, text/plain, */*",
                })
                with urllib.request.urlopen(req, timeout=10, context=ctx) as res:
                    d_json = json.loads(res.read().decode("utf-8", errors="ignore"))
                item_list = d_json.get("itemList") or []
                target_item = next(
                    (it for it in item_list if ((it.get("dramaInfo") or {}).get("DramaVideoData") or {}).get("EpisodeNumber") == ep_num),
                    item_list[0] if item_list else None,
                )
                if target_item and target_item.get("id"):
                    item_id = str(target_item["id"])
                    author_obj = target_item.get("author") or {}
                    unique_id = author_obj.get("uniqueId") or "tiktok"
                    sd_author = author_obj.get("nickname") or unique_id or "TikTok Creator"
                    drama_info = target_item.get("dramaInfo") or {}
                    dvd = drama_info.get("DramaVideoData") or {}
                    base_title = (
                        drama_info.get("dramaName")
                        or dvd.get("TranslatedDescription")
                        or target_item.get("desc")
                        or "TikTok Short Drama"
                    ).strip()
                    sd_title = f"{base_title} - Ep {ep_num}" if f"ep {ep_num}" not in base_title.lower() else base_title
                    vid_obj = target_item.get("video") or {}
                    sd_cover = vid_obj.get("cover") or vid_obj.get("originCover") or ""
                    sec = int(vid_obj.get("duration") or 0)
                    sd_duration = f"{sec // 60}:{sec % 60:02d}" if sec else "?"
                    target_extract_url = f"https://www.tiktok.com/@{unique_id}/video/{item_id}"

                    # Check if subtitleInfos or claInfo captions exist inside the episode item
                    sub_infos = (
                        vid_obj.get("subtitleInfos")
                        or (vid_obj.get("claInfo") or {}).get("captionInfos")
                        or []
                    )
                    if sub_infos:
                        avail_langs = []
                        chosen_sub = None
                        for si in sub_infos:
                            l_code = si.get("LanguageCodeName") or si.get("language") or "en"
                            l_url = si.get("Url") or si.get("url")
                            if l_url:
                                avail_langs.append({"code": l_code, "name": l_code.upper(), "auto": False})
                                if not chosen_sub or (lang_pref and l_code.lower().startswith(lang_pref.lower())):
                                    chosen_sub = (l_code, l_url)
                        if chosen_sub:
                            s_req = urllib.request.Request(chosen_sub[1], headers={"User-Agent": ua})
                            with urllib.request.urlopen(s_req, timeout=8, context=ctx) as sr:
                                sub_raw = sr.read().decode("utf-8", errors="ignore")
                            segs = _parse_subtitle_payload(sub_raw, "vtt")
                            if segs:
                                return {
                                    "title": sd_title,
                                    "uploader": sd_author,
                                    "platform": "TikTok Short Drama",
                                    "duration": sd_duration,
                                    "thumbnail": sd_cover,
                                    "language": chosen_sub[0],
                                    "available_languages": avail_langs,
                                    "segments": segs,
                                    "full_text": "\n".join(s["text"] for s in segs),
                                    "url": clean_url,
                                }

                    # Save descriptions as fallback transcript notes
                    if dvd.get("TranslatedDescription"):
                        sd_fallback_notes.append({"start": 0.0, "duration": 5.0, "timestamp": "00:00", "text": f"[Title / Translation] {dvd['TranslatedDescription']}"})
                    if target_item.get("desc") and target_item.get("desc") != dvd.get("TranslatedDescription"):
                        sd_fallback_notes.append({"start": 0.0, "duration": 5.0, "timestamp": "00:00", "text": f"[Original Caption] {target_item['desc']}"})
                    if drama_info.get("description"):
                        sd_fallback_notes.append({"start": 5.0, "duration": 10.0, "timestamp": "00:05", "text": f"[Synopsis] {drama_info['description']}"})
            except Exception:
                pass

    # 2. Extract subtitles & automatic captions via yt-dlp (skip on TikTok without cookies to avoid 15s SlardarWAF delay)
    is_tiktok_no_cookie = ("tiktok.com" in target_extract_url.lower() and not os.path.exists(TIKTOK_COOKIES_FILE))
    try:
        if is_tiktok_no_cookie:
            raise RuntimeError("Skip yt-dlp WAF on TikTok without cookies")
        import yt_dlp
        opts = dict(YTDLP_COMMON_OPTS)
        opts.update({
            "quiet": True,
            "no_warnings": True,
            "noplaylist": True,
            "skip_download": True,
            "socket_timeout": 8,
            "retries": 1,
        })
        _apply_cookies(opts, target_extract_url)
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(target_extract_url, download=False)

        if info:
            item = next((e for e in info["entries"] if e), info) if ("entries" in info and info["entries"]) else info
            title = sd_title or item.get("title") or "Video Transcript"
            uploader = sd_author or item.get("uploader") or item.get("channel") or item.get("creator") or "Creator"
            thumbnail = sd_cover or item.get("thumbnail") or ""
            dur_val = item.get("duration")
            duration = sd_duration if sd_duration != "?" else (_fmt_ts(dur_val) if dur_val else (item.get("duration_string") or "?"))
            platform = "TikTok Short Drama" if sd_title else (item.get("extractor_key") or "Online Video")

            manual_subs = item.get("subtitles") or {}
            auto_subs = item.get("automatic_captions") or {}

            available_languages = []
            track_map = {}  # code -> list of format dicts

            # Collect manual subtitles first
            for l_code, fmt_list in manual_subs.items():
                if l_code == "live_chat" or not fmt_list:
                    continue
                l_name = fmt_list[0].get("name") or l_code
                available_languages.append({"code": l_code, "name": l_name, "auto": False})
                track_map[l_code] = fmt_list

            # Collect top automatic captions (prioritize en, km, zh, es, fr, ja, ko, th, vi, id, plus original video lang)
            orig_lang = (item.get("language") or "").split("-")[0].lower()
            priority_Prefixes = ("en", "km", "kh", "zh", "id", "th", "vi", "ko", "ja", "es", "fr")
            for l_code, fmt_list in auto_subs.items():
                if l_code in track_map or l_code == "live_chat" or not fmt_list:
                    continue
                base_c = l_code.split("-")[0].lower()
                if base_c in priority_Prefixes or base_c == orig_lang or len(available_languages) < 15:
                    l_name = (fmt_list[0].get("name") or l_code) + " (Auto)"
                    available_languages.append({"code": l_code, "name": l_name, "auto": True})
                    track_map[l_code] = fmt_list

            # Choose language track
            selected_code = None
            if lang_pref and lang_pref in track_map:
                selected_code = lang_pref
            elif lang_pref:
                selected_code = next((c for c in track_map if c.lower().startswith(lang_pref.lower())), None)

            if not selected_code:
                # Prefer manual en -> manual orig -> any manual -> auto orig -> auto en -> first available
                for cand_prefix in [
                    lambda c: not next((x["auto"] for x in available_languages if x["code"] == c), True) and c.startswith("en"),
                    lambda c: not next((x["auto"] for x in available_languages if x["code"] == c), True) and orig_lang and c.startswith(orig_lang),
                    lambda c: not next((x["auto"] for x in available_languages if x["code"] == c), True),
                    lambda c: orig_lang and c.startswith(orig_lang),
                    lambda c: c.startswith("en"),
                    lambda c: True,
                ]:
                    m_code = next((c for c in track_map if cand_prefix(c)), None)
                    if m_code:
                        selected_code = m_code
                        break

            if selected_code and track_map.get(selected_code):
                fmt_list = track_map[selected_code]
                # Prefer json3 -> vtt -> srv3 -> ttml -> srt
                ext_order = {"json3": 0, "vtt": 1, "srv3": 2, "ttml": 3, "srv1": 4, "srt": 5}
                sorted_fmts = sorted(fmt_list, key=lambda f: ext_order.get((f.get("ext") or "").lower(), 99))

                for fmt in sorted_fmts[:3]:
                    sub_url = fmt.get("url")
                    sub_ext = (fmt.get("ext") or "").lower()
                    if not sub_url:
                        continue
                    try:
                        s_req = urllib.request.Request(sub_url, headers={"User-Agent": ua})
                        with urllib.request.urlopen(s_req, timeout=8, context=ctx) as sr:
                            sub_raw = sr.read().decode("utf-8", errors="ignore")
                        segs = _parse_subtitle_payload(sub_raw, sub_ext)
                        if segs:
                            return {
                                "title": title,
                                "uploader": uploader,
                                "platform": platform,
                                "duration": duration,
                                "thumbnail": thumbnail,
                                "language": selected_code,
                                "available_languages": available_languages,
                                "segments": segs,
                                "full_text": "\n".join(s["text"] for s in segs),
                                "url": clean_url,
                            }
                    except Exception:
                        continue

            # If no timed subtitle track was found, fall back to description / caption text if present
            desc = (item.get("description") or "").strip()
            if desc:
                lines = [ln.strip() for ln in desc.splitlines() if ln.strip()]
                segs = [{"start": 0.0, "duration": 5.0, "timestamp": "00:00", "text": ln} for ln in lines]
                return {
                    "title": title,
                    "uploader": uploader,
                    "platform": platform,
                    "duration": duration,
                    "thumbnail": thumbnail,
                    "language": orig_lang or "caption",
                    "available_languages": [{"code": "caption", "name": "Video Description / Caption", "auto": False}],
                    "segments": segs,
                    "full_text": desc,
                    "url": clean_url,
                    "note": "No timed CC track found; showing video description & caption text.",
                }
    except Exception:
        pass

    # 3. AI Speech-to-Text (Whisper) for videos without separate closed-caption files (TikTok, Short Drama, Reels, etc.)
    info_fallback = get_info(clean_url)
    cached_entry = None
    with resolved_cache_lock:
        for k in (clean_url, raw_clean, url):
            if k in resolved_cache and resolved_cache[k].get("stream_url"):
                cached_entry = resolved_cache[k]
                break

    if cached_entry and cached_entry.get("stream_url") and lang_pref != "caption":
        w_res = _transcribe_stream_with_whisper(
            cached_entry["stream_url"],
            cached_entry.get("headers"),
            lang_pref=lang_pref,
        )
        if w_res and w_res.get("segments"):
            avail = list(w_res["available_languages"])
            if sd_fallback_notes or info_fallback.get("title"):
                avail.append({"code": "caption", "name": "Video Caption / Synopsis", "auto": False})
            return {
                "title": sd_title or info_fallback.get("title") or "Video Transcript",
                "uploader": sd_author or info_fallback.get("uploader") or "Creator",
                "platform": info_fallback.get("platform") or ("TikTok Short Drama" if sd_title else "TikTok"),
                "duration": info_fallback.get("duration") or sd_duration or "?",
                "thumbnail": info_fallback.get("thumbnail") or sd_cover or "",
                "language": w_res["language"],
                "available_languages": avail,
                "segments": w_res["segments"],
                "full_text": w_res["full_text"],
                "url": clean_url,
            }

    # 4. Fallback for TikTok / Short Drama caption & synopsis
    if sd_fallback_notes:
        return {
            "title": sd_title or info_fallback.get("title") or "TikTok Short Drama",
            "uploader": sd_author or info_fallback.get("uploader") or "TikTok Creator",
            "platform": "TikTok Short Drama",
            "duration": info_fallback.get("duration") or sd_duration,
            "thumbnail": info_fallback.get("thumbnail") or sd_cover,
            "language": "caption",
            "available_languages": [{"code": "caption", "name": "Drama Synopsis & Caption", "auto": False}],
            "segments": sd_fallback_notes,
            "full_text": "\n\n".join(s["text"] for s in sd_fallback_notes),
            "url": clean_url,
            "note": "Showing drama title, caption & synopsis.",
        }

    # 5. General TikTok oEmbed / SSSTik caption fallback
    if not info_fallback.get("error") and info_fallback.get("title"):
        t_text = info_fallback["title"]
        return {
            "title": t_text,
            "uploader": info_fallback.get("uploader", "Creator"),
            "platform": info_fallback.get("platform", "TikTok"),
            "duration": info_fallback.get("duration", "?"),
            "thumbnail": info_fallback.get("thumbnail", ""),
            "language": "caption",
            "available_languages": [{"code": "caption", "name": "Video Caption", "auto": False}],
            "segments": [{"start": 0.0, "duration": 5.0, "timestamp": "00:00", "text": t_text}],
            "full_text": t_text,
            "url": clean_url,
            "note": "No separate closed-caption file on this clip; showing video caption text.",
        }

    return {"error": "No transcript or closed captions (CC) found for this video link."}


@app.route("/api/transcript", methods=["POST"])
def api_transcript():
    body = request.json or {}
    url = (body.get("url") or "").strip()
    lang = (body.get("lang") or "").strip()
    if not url:
        return jsonify({"error": "No URL provided"}), 400
    print(f"\n📝 [api/transcript] Extracting transcript for: {url} (lang={lang or 'auto'})")
    result = get_transcript(url, lang)
    return jsonify(result)


@app.route("/api/info", methods=["POST"])
def api_info():
    url = request.json.get("url", "").strip()
    if not url:
        return jsonify({"error": "No URL provided"}), 400
    print(f"\n🔍 [api/info] Processing: {url}")
    result = get_info(url)
    if "error" in result:
        print(f"❌ [api/info] Failed: {result['error']}")
    else:
        print(f"✅ [api/info] Success: '{result.get('title')}' [{result.get('platform')}]")
    return jsonify(result)


@app.route("/api/download", methods=["POST"])
def api_download():
    body = request.json or {}
    raw_url = body.get("url", "")
    if isinstance(raw_url, dict):
        raw_url = raw_url.get("url", "")
    url = str(raw_url).strip() if raw_url else ""
    mode = body.get("mode", "video")          # "video" | "mp3"
    quality = body.get("quality", "best")     # for video: "best","1080","720","480","360"; mp3: "0"

    if not url:
        return jsonify({"error": "No URL provided"}), 400

    print(f"\n🚀 [api/download] Starting download: {url} (mode: {mode}, quality: {quality})")
    import uuid
    task_id = str(uuid.uuid4())
    with task_lock:
        tasks[task_id] = {"status": "queued", "progress": "0%", "filename": None, "error": None}

    t = threading.Thread(target=run_download, args=(task_id, url, mode, quality), daemon=True)
    t.start()
    return jsonify({"task_id": task_id})


@app.route("/api/status/<task_id>")
def api_status(task_id):
    with task_lock:
        task = tasks.get(task_id)
    if not task:
        return jsonify({"error": "Task not found"}), 404
    # Strip ANSI escape codes from progress field
    result = dict(task)
    if result.get("progress"):
        result["progress"] = re.sub(r"\x1b\[[0-9;]*m", "", result["progress"]).strip()
    return jsonify(result)


@app.route("/api/thumb")
def api_thumb():
    """Proxy thumbnail image with upstream Referer header so tikcdn/tiktokcdn cover images load in browsers."""
    img_url = (request.args.get("url") or "").strip()
    if not img_url or not (img_url.startswith("http://") or img_url.startswith("https://")):
        return "", 400
    referer = "https://ssstik.io/" if "tikcdn.io" in img_url else "https://www.tiktok.com/"
    ctx = ssl._create_unverified_context()
    try:
        req = urllib.request.Request(img_url, headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            "Referer": referer,
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        })
        with urllib.request.urlopen(req, timeout=10, context=ctx) as r:
            data = r.read()
            ct = r.headers.get("Content-Type", "image/jpeg")
        return Response(data, status=200, content_type=ct, headers={"Cache-Control": "public, max-age=3600"})
    except Exception:
        return "", 502


@app.route("/api/preview")
def api_preview():
    """Stream a resolved video preview directly to the browser <video> player with Range support."""
    page_url = (request.args.get("url") or "").strip()
    if not page_url:
        return jsonify({"error": "url is required"}), 400
    clean = extract_clean_url(page_url)
    cached = None
    with resolved_cache_lock:
        for k in (page_url, clean):
            if k in resolved_cache and resolved_cache[k].get("stream_url"):
                cached = resolved_cache[k]
                break
    if not cached or not cached.get("stream_url"):
        return jsonify({"error": "Preview stream not cached"}), 404

    stream_url = cached["stream_url"]
    req_headers = dict(cached.get("headers") or {})
    if "User-Agent" not in req_headers:
        req_headers["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    if request.headers.get("Range"):
        req_headers["Range"] = request.headers["Range"]

    ctx = ssl._create_unverified_context()
    try:
        req = urllib.request.Request(stream_url, headers=req_headers)
        upstream = urllib.request.urlopen(req, timeout=15, context=ctx)
        status = upstream.status
        ct = upstream.headers.get("Content-Type", "video/mp4")
        if "octet-stream" in ct.lower():
            ct = "video/mp4"
        resp_headers = {"Accept-Ranges": "bytes"}
        if upstream.headers.get("Content-Length"):
            resp_headers["Content-Length"] = upstream.headers["Content-Length"]
        if upstream.headers.get("Content-Range"):
            resp_headers["Content-Range"] = upstream.headers["Content-Range"]

        def generate():
            try:
                while True:
                    chunk = upstream.read(65536)
                    if not chunk:
                        break
                    yield chunk
            finally:
                try:
                    upstream.close()
                except Exception:
                    pass

        return Response(generate(), status=status, content_type=ct, headers=resp_headers)
    except Exception as e:
        return jsonify({"error": f"Preview failed: {str(e)}"}), 502


def _safe_remove_file(filepath: str, task_id: str | None = None):
    """Remove a downloaded file from disk immediately, retrying briefly if locked on Windows."""
    if not filepath:
        return
    filename = os.path.basename(filepath)

    def _mark_deleted():
        if task_id:
            with task_lock:
                if task_id in tasks:
                    tasks[task_id]["deleted"] = True

    def _try_remove(remaining_retries: int = 5):
        import time
        for attempt in range(remaining_retries):
            try:
                if os.path.exists(filepath):
                    os.remove(filepath)
                    print(f"🗑️ Auto-deleted server file after client download: {filename}")
                _mark_deleted()
                return
            except PermissionError:
                if attempt < remaining_retries - 1:
                    time.sleep(1)
            except Exception as e:
                print(f"⚠️ Cleanup error for {filename}: {e}")
                return

    try:
        if os.path.exists(filepath):
            os.remove(filepath)
            print(f"🗑️ Auto-deleted server file after client download: {filename}")
        _mark_deleted()
    except PermissionError:
        threading.Thread(target=_try_remove, kwargs={"remaining_retries": 5}, daemon=True).start()
    except Exception as e:
        print(f"⚠️ Cleanup error for {filename}: {e}")


@app.route("/api/file/<task_id>")
def api_file(task_id):
    with task_lock:
        task = dict(tasks.get(task_id) or {})
    if not task or task.get("status") != "done":
        return jsonify({"error": "File not ready or task not found"}), 404

    filepath = task.get("filepath")
    filename = task.get("filename") or (os.path.basename(filepath) if filepath else "download")
    if task.get("deleted") or not filepath or not os.path.exists(filepath):
        return jsonify({"error": "File was already downloaded and auto-removed from server."}), 410

    file_size = os.path.getsize(filepath)
    guessed_ct, _ = mimetypes.guess_type(filename)
    content_type = guessed_ct or "application/octet-stream"

    # RFC 5987 safe Content-Disposition (ASCII fallback + UTF-8 filename*)
    ascii_fallback = re.sub(r'[^\x20-\x7E]', '_', filename).replace('"', "'").replace("\\", "_")
    if not ascii_fallback.strip("._"):
        ext = os.path.splitext(filename)[1] or ""
        ascii_fallback = f"download{ext}"
    utf8_encoded = urllib.parse.quote(filename, safe="")
    content_disposition = f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{utf8_encoded}'

    def stream_and_cleanup():
        try:
            with open(filepath, "rb") as f:
                while True:
                    chunk = f.read(256 * 1024)
                    if not chunk:
                        break
                    yield chunk
        finally:
            _safe_remove_file(filepath, task_id)

    headers = {
        "Content-Disposition": content_disposition,
        "Content-Length": str(file_size),
        "Cache-Control": "no-store",
    }
    return Response(stream_and_cleanup(), status=200, content_type=content_type, headers=headers)


_PICK_DIR_SCRIPT = """
import sys, tkinter as tk
from tkinter import filedialog
initial = sys.argv[1] if len(sys.argv) > 1 else ''
root = tk.Tk(); root.withdraw(); root.attributes('-topmost', True)
result = filedialog.askdirectory(title='Select Download Destination', initialdir=initial or '.')
root.destroy()
print(result or '', end='')
"""


def _run_dialog(script: str, args: list = []) -> str | None:
    """Spawn a fresh Python process, run a tkinter dialog, return the selected path or None."""
    try:
        proc = subprocess.run(
            [sys.executable, "-c", script] + args,
            capture_output=True, text=True, timeout=120
        )
        result = proc.stdout.strip()
        return result if result else None
    except subprocess.TimeoutExpired:
        return None
    except Exception:
        return None


@app.route("/api/folder", methods=["GET", "POST"])
def api_folder():
    global DOWNLOAD_DIR
    if request.method == "POST":
        body = request.json or {}
        folder = body.get("folder", "").strip()
        if not folder:
            return jsonify({"error": "No folder path provided"}), 400

        try:
            path = Path(folder).resolve()
            os.makedirs(path, exist_ok=True)
            DOWNLOAD_DIR = str(path)
            return jsonify({"folder": DOWNLOAD_DIR})
        except Exception as e:
            return jsonify({"error": f"Invalid folder path: {str(e)}"}), 400

    return jsonify({"folder": DOWNLOAD_DIR})


@app.route("/api/browse_folder", methods=["POST"])
def api_browse_folder():
    global DOWNLOAD_DIR
    initial_dir = DOWNLOAD_DIR if os.path.exists(DOWNLOAD_DIR) else str(Path.home() / "Downloads")

    folder = _run_dialog(_PICK_DIR_SCRIPT, [initial_dir])
    if folder is None:
        return jsonify({"folder": DOWNLOAD_DIR, "cancelled": True})

    try:
        folder = os.path.abspath(folder)
        os.makedirs(folder, exist_ok=True)
        DOWNLOAD_DIR = folder
        return jsonify({"folder": DOWNLOAD_DIR})
    except Exception as e:
        return jsonify({"error": f"Could not open directory browser: {str(e)}"}), 500


def _cleanup_stale_files(max_age_seconds: int = 300):
    """Remove leftover files in DOWNLOAD_DIR older than max_age_seconds, skipping active downloads."""
    import time
    if not os.path.exists(DOWNLOAD_DIR):
        return
    now = time.time()
    active_paths = set()
    with task_lock:
        for t in tasks.values():
            if t.get("status") in ("queued", "downloading") and t.get("filepath"):
                active_paths.add(os.path.abspath(t["filepath"]))
    for f in os.listdir(DOWNLOAD_DIR):
        if f.startswith("."):
            continue
        fp = os.path.abspath(os.path.join(DOWNLOAD_DIR, f))
        if not os.path.isfile(fp) or fp in active_paths:
            continue
        try:
            if now - os.path.getmtime(fp) > max_age_seconds:
                os.remove(fp)
                print(f"🧹 Periodic cleanup: removed stale server file {f}")
        except Exception:
            pass


def periodic_storage_cleanup():
    """Background thread: sweeps leftover files at startup and cleans unclaimed files older than 5 minutes."""
    import time
    time.sleep(5)
    while True:
        try:
            _cleanup_stale_files(300)
        except Exception:
            pass
        time.sleep(60)

threading.Thread(target=periodic_storage_cleanup, daemon=True).start()


@app.route("/health", methods=["GET"])
def api_health():
    return jsonify({"ok": True, "ffmpeg": bool(FFMPEG_PATH), "download_dir": DOWNLOAD_DIR})


if __name__ == "__main__":
    host = os.environ.get("FLASK_HOST", "0.0.0.0")
    port = int(os.environ.get("FLASK_PORT", "5000"))
    print(f"\n✅  K-Download running at: http://{host}:{port}")
    print(f"📁  Files saved to: {DOWNLOAD_DIR}\n")
    app.run(debug=False, host=host, port=port, use_reloader=False, threaded=True)
