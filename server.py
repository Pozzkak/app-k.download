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
from pathlib import Path
from flask import Flask, request, jsonify, send_file, after_this_request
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

DOWNLOAD_DIR = str(Path.home() / "Downloads" / "YTDownloader")
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

# Track active downloads: { task_id: { status, progress, filename, error } }
tasks = {}
task_lock = threading.Lock()

import shutil

# Resolve yt-dlp command. If yt-dlp executable isn't on path, try python module.
YT_DLP_CMD = ["yt-dlp"]
if not shutil.which("yt-dlp"):
    try:
        import yt_dlp
        YT_DLP_CMD = [sys.executable, "-m", "yt_dlp"]
    except ImportError:
        pass

# Resolve ffmpeg executable absolute path
FFMPEG_PATH = shutil.which("ffmpeg")
if FFMPEG_PATH:
    FFMPEG_PATH = os.path.abspath(FFMPEG_PATH)
else:
    # Check current directory
    if os.path.exists("ffmpeg.exe"):
        FFMPEG_PATH = os.path.abspath("ffmpeg.exe")

FFMPEG_DIR = os.path.dirname(FFMPEG_PATH) if FFMPEG_PATH else None

YTDLP_COMMON_OPTS = {
    "nocheckcertificate": True,
    "quiet": True,
    "no_warnings": True,
    "noplaylist": True,
    "js_runtimes": {"node": {}},
    "remote_components": {"ejs:github"},
}


def run_download(task_id: str, url: str, mode: str, quality: str):
    """Run yt-dlp using its Python API with a progress hook."""
    with task_lock:
        tasks[task_id]["status"] = "downloading"
        tasks[task_id]["progress"] = "0%"

    try:
        import yt_dlp

        def progress_hook(d):
            if d.get("status") == "downloading":
                pct = None
                raw = d.get("_percent_str", "")
                if raw:
                    # Keep only digits, dot, and percent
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

        ydl_opts = dict(YTDLP_COMMON_OPTS)
        ydl_opts.update({
            "outtmpl": os.path.join(DOWNLOAD_DIR, "%(title)s.%(ext)s"),
            "progress_hooks": [progress_hook],
        })

        if FFMPEG_DIR:
            ydl_opts["ffmpeg_location"] = FFMPEG_DIR

        if mode == "mp3":
            ydl_opts.update({
                "extract_audio": True,
                "audio_format": "mp3",
                "audio_quality": quality,
                "format": "bestaudio/best",
                "postprocessors": [{
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                }],
            })
        else:
            if quality == "best":
                ydl_opts["format"] = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best"
            else:
                ydl_opts["format"] = f"bestvideo[height<={quality}][ext=mp4]+bestaudio[ext=m4a]/best[height<={quality}][ext=mp4]/best[height<={quality}]"
            ydl_opts["merge_output_format"] = "mp4"

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            filepath = ydl.prepare_filename(info)
            # If audio extraction changed the extension
            if mode == "mp3":
                filepath = os.path.splitext(filepath)[0] + ".mp3"
            else:
                filepath = os.path.splitext(filepath)[0] + ".mp4"

            # Use the actual file if it exists; post-processor may have changed the path
            actual = info.get("requested_downloads")
            if actual:
                fp = actual[0].get("filepath")
                if fp:
                    filepath = fp

            filename = os.path.basename(filepath)
            with task_lock:
                tasks[task_id].update({
                    "status": "done",
                    "progress": "100%",
                    "filename": filename,
                    "filepath": filepath,
                })
    except Exception as e:
        with task_lock:
            tasks[task_id].update({"status": "error", "error": str(e)})


def get_info(url: str) -> dict:
    """Fetch video title and available formats."""
    try:
        import yt_dlp
        opts = dict(YTDLP_COMMON_OPTS)
        opts.update({"quiet": True, "no_warnings": True, "noplaylist": True})
        with yt_dlp.YoutubeDL(opts) as ydl:
            data = ydl.extract_info(url, download=False)
        return {
            "title": data.get("title", "Unknown"),
            "duration": data.get("duration_string", "?"),
            "thumbnail": data.get("thumbnail", ""),
            "uploader": data.get("uploader", ""),
        }
    except ImportError:
        cmd = list(YT_DLP_CMD) + [
            "--no-check-certificate",
            "--quiet",
            "--no-warnings",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--dump-json",
            "--no-playlist",
            url,
        ]
        try:
            proc = subprocess.run(cmd, capture_output=True, encoding="utf-8", errors="replace", timeout=30)
            if proc.returncode != 0:
                return {"error": proc.stderr.strip().splitlines()[-1]}
            data = json.loads(proc.stdout)
            return {
                "title": data.get("title", "Unknown"),
                "duration": data.get("duration_string", "?"),
                "thumbnail": data.get("thumbnail", ""),
                "uploader": data.get("uploader", ""),
            }
        except Exception as e:
            return {"error": str(e)}
    except Exception as e:
        return {"error": str(e)}


# ── Routes ──────────────────────────────────────────────────────────────────

@app.errorhandler(Exception)
def handle_exception(e):
    """Ensure all unhandled Python exceptions return clean JSON instead of HTML error pages."""
    return jsonify({"error": f"Python internal error: {str(e)}"}), 500


@app.route("/favicon.ico")
def favicon():
    return "", 204


@app.route("/api/info", methods=["POST"])
def api_info():
    url = request.json.get("url", "").strip()
    if not url:
        return jsonify({"error": "No URL provided"}), 400
    return jsonify(get_info(url))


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


@app.route("/api/file/<task_id>")
def api_file(task_id):
    with task_lock:
        task = tasks.get(task_id)
    if not task or task.get("status") != "done":
        return jsonify({"error": "File not ready or task not found"}), 404

    filepath = task.get("filepath")
    filename = task.get("filename")
    if not filepath or not os.path.exists(filepath):
        return jsonify({"error": "File not found on server"}), 404

    @after_this_request
    def remove_file(response):
        def cleanup():
            try:
                # Wait 5 seconds after stream starts/finishes to ensure complete transfer
                import time
                time.sleep(5)
                if os.path.exists(filepath):
                    os.remove(filepath)
                    print(f"🗑️ Auto-deleted server file after client download: {filename}")
            except Exception as e:
                print(f"⚠️ Cleanup error for {filename}: {e}")

        threading.Thread(target=cleanup, daemon=True).start()
        return response

    return send_file(filepath, as_attachment=True, download_name=filename)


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


def periodic_storage_cleanup():
    """Background thread: removes temporary files older than 30 minutes to prevent filling server disk."""
    import time
    while True:
        try:
            time.sleep(300)  # Check every 5 minutes
            now = time.time()
            if os.path.exists(DOWNLOAD_DIR):
                for f in os.listdir(DOWNLOAD_DIR):
                    fp = os.path.join(DOWNLOAD_DIR, f)
                    if os.path.isfile(fp):
                        # 30 minutes = 1800 seconds
                        if now - os.path.getmtime(fp) > 1800:
                            try:
                                os.remove(fp)
                                print(f"🧹 Periodic cleanup: removed stale server file {f}")
                            except Exception:
                                pass
        except Exception:
            pass

threading.Thread(target=periodic_storage_cleanup, daemon=True).start()


if __name__ == "__main__":
    print(f"\n✅  K99-YT Downloader running at: http://localhost:5000")
    print(f"📁  Files saved to: {DOWNLOAD_DIR}\n")
    app.run(debug=False, port=5000)
