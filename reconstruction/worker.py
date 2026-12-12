"""Loopback-only reconstruction worker for authorized property captures (Linux/WSL)."""
import argparse
import collections
import hmac
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import threading
import time
import uuid
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MAX_UPLOAD = 150 * 1024 * 1024
MAX_FILES = 500
MAX_FRAMES = 2000
MAX_VIDEO_FRAMES = 300
MAX_JOBS = 20
MAX_SECONDS = 6 * 3600
IMAGES = {".jpg", ".jpeg", ".png"}
VIDEOS = {".mp4", ".mov", ".m4v", ".webm"}
ORIGINS = {"http://localhost:8080", "http://127.0.0.1:8080"}
TERMINAL = {"completed", "failed", "cancelled"}
JOB_ID = re.compile(r"^[a-f0-9]{32}$")


def command_plan(root, iterations):
    return [
        ["ns-process-data", "images", "--data", str(root / "images"),
         "--output-dir", str(root / "processed")],
        ["ns-train", "splatfacto", "--data", str(root / "processed"),
         "--output-dir", str(root / "training"), "--max-num-iterations",
         str(iterations), "--vis", "tensorboard"],
    ]


def unpack_capture(archive, root):
    """Extract only numbered media entries; never trust user paths or archive sizes."""
    incoming = root / "incoming"
    incoming.mkdir()
    with zipfile.ZipFile(archive) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        if len(infos) > MAX_FILES + 1 or len(names) != len(set(names)):
            raise ValueError("Too many or duplicate archive entries")
        if sum(i.file_size for i in infos) > MAX_UPLOAD:
            raise ValueError("Archive exceeds expanded-size limit")
        if "project.json" not in names or z.getinfo("project.json").file_size > 512 * 1024:
            raise ValueError("Missing or oversized capture manifest")
        data = json.loads(z.read("project.json"))
        if data.get("schema") != "gsl-capture" or data.get("version") != 1:
            raise ValueError("Unsupported capture manifest")
        records = data.get("captures")
        if not isinstance(records, list) or not 1 <= len(records) <= MAX_FILES:
            raise ValueError("Invalid capture count")
        expected = {"project.json"} | {"captures/" + str(i) for i in range(len(records))}
        if set(names) != expected:
            raise ValueError("Unexpected or missing archive entries")
        output = []
        for i, record in enumerate(records):
            if not isinstance(record, dict) or not isinstance(record.get("name"), str):
                raise ValueError("Invalid capture record")
            suffix = Path(record["name"]).suffix.lower()
            if suffix not in IMAGES | VIDEOS:
                raise ValueError("Unsupported capture format: " + suffix)
            info = z.getinfo("captures/" + str(i))
            if info.file_size == 0:
                raise ValueError("Empty capture")
            target = incoming / (str(i) + suffix)
            with z.open(info) as src, target.open("xb") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
            output.append(target)
        return output


class Job:
    def __init__(self, root, iterations):
        self.id = root.name
        self.root = root
        self.iterations = iterations
        self.state = "queued"
        self.logs = collections.deque(maxlen=80)
        self.lock = threading.RLock()
        self.cancel = threading.Event()
        self.process = None
        self.error = None
        self.deadline = time.monotonic() + MAX_SECONDS

    def info(self):
        with self.lock:
            return {"id": self.id, "state": self.state, "iterations": self.iterations,
                    "logs": list(self.logs), "error": self.error,
                    "modelReady": self.state == "completed",
                    "coordinateFrame": "unregistered"}

    def stage(self, state):
        with self.lock:
            self.state = state

    def check(self):
        if self.cancel.is_set():
            raise InterruptedError("Cancelled")
        if time.monotonic() >= self.deadline:
            raise TimeoutError("Job exceeded six-hour limit")

    def stop(self):
        self.cancel.set()
        with self.lock:
            if self.process and self.process.poll() is None:
                try:
                    os.killpg(self.process.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass

    def run_command(self, command):
        self.check()
        with self.lock:
            self.check()
            proc = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    stdin=subprocess.DEVNULL, cwd=self.root, start_new_session=True)
            self.process = proc

        def read_logs():
            with proc.stdout:
                for line in iter(proc.stdout.readline, b""):
                    value = line.decode("utf-8", "replace").strip()[-1500:]
                    if value:
                        with self.lock:
                            self.logs.append(value)

        reader = threading.Thread(target=read_logs, daemon=True)
        reader.start()
        try:
            while proc.poll() is None:
                self.check()
                time.sleep(0.2)
            self.check()
            if proc.returncode:
                raise RuntimeError(command[0] + " exited with code " + str(proc.returncode))
        finally:
            # Always terminate the process group, including child processes.
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                pass
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
            reader.join(timeout=2)
            with self.lock:
                self.process = None

    def work(self):
        try:
            self.stage("preparing")
            files = unpack_capture(self.root / "captures.zip", self.root)
            images = self.root / "images"
            images.mkdir()
            for i, source in enumerate(files):
                self.check()
                if source.suffix in IMAGES:
                    shutil.copyfile(source, images / ("photo-" + str(i) + source.suffix))
                else:
                    remaining = MAX_FRAMES - sum(1 for _ in images.iterdir())
                    if remaining <= 0:
                        raise ValueError("Image limit reached")
                    self.run_command(["ffmpeg", "-nostdin", "-v", "warning", "-i", str(source),
                                      "-vf", "fps=1", "-frames:v", str(min(remaining, MAX_VIDEO_FRAMES)),
                                      str(images / ("video-" + str(i) + "-%05d.jpg"))])
                if sum(1 for _ in images.iterdir()) > MAX_FRAMES:
                    raise ValueError("Image limit reached")
            count = sum(1 for _ in images.iterdir())
            if count < 12:
                raise ValueError("At least 12 usable frames are required; collect overlapping views")
            plan = command_plan(self.root, self.iterations)
            self.stage("registering")
            self.run_command(plan[0])
            if not (self.root / "processed" / "transforms.json").is_file():
                raise RuntimeError("Camera registration did not produce transforms.json")
            self.stage("training")
            self.run_command(plan[1])
            configs = list((self.root / "training").rglob("config.yml"))
            if len(configs) != 1:
                raise RuntimeError("Expected exactly one training configuration")
            self.stage("exporting")
            export = self.root / "export"
            self.run_command(["ns-export", "gaussian-splat", "--load-config",
                              str(configs[0]), "--output-dir", str(export)])
            models = list(export.glob("*.ply"))
            if len(models) != 1 or models[0].stat().st_size == 0:
                raise RuntimeError("Expected one nonempty Gaussian PLY")
            self.check()
            with self.lock:
                self.check()
                models[0].replace(self.root / "model.ply")
                self.state = "completed"
        except Exception as exc:
            with self.lock:
                self.error = str(exc)
                self.state = "cancelled" if self.cancel.is_set() else "failed"


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, root, port, token):
        super().__init__(("127.0.0.1", port), Handler)
        self.root = root
        self.token = token
        self.jobs = {}
        self.lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def log_message(self, fmt, *args):
        # Do not log tokens, media names or content.
        pass

    def allowed(self):
        host = self.headers.get("Host", "")
        port = self.server.server_port
        return host in {f"localhost:{port}", f"127.0.0.1:{port}"} and (
            not self.headers.get("Origin") or self.headers["Origin"] in ORIGINS)

    def cors(self):
        origin = self.headers.get("Origin")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        if not self.allowed() or not hmac.compare_digest(
            self.headers.get("Authorization", "").encode(),
            ("Bearer " + self.server.token).encode()
        ):
            self.reply(403, {"error": "Local authorization required"})
            return False
        return True

    def do_OPTIONS(self):
        if not self.allowed():
            self.reply(403, {"error": "Origin not allowed"})
            return
        self.send_response(204)
        self.cors()
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def job_route(self):
        parts = self.path.split("/")
        if len(parts) not in {3, 4} or parts[1] != "jobs" or not JOB_ID.fullmatch(parts[2]):
            return None, None
        with self.server.lock:
            return self.server.jobs.get(parts[2]), parts[3] if len(parts) == 4 else ""

    def do_GET(self):
        if not self.authorized():
            return
        if self.path == "/health":
            tools = {name: bool(shutil.which(name)) for name in
                     ("ffmpeg", "colmap", "ns-process-data", "ns-train", "ns-export")}
            self.reply(200, {"apiVersion": 1, "tools": tools, "ready": all(tools.values())})
            return
        job, action = self.job_route()
        if job is None:
            self.reply(404, {"error": "Job not found"})
        elif action == "":
            self.reply(200, job.info())
        elif action == "model" and job.info()["modelReady"]:
            path = job.root / "model.ply"
            self.send_response(200)
            self.cors()
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(path.stat().st_size))
            self.end_headers()
            with path.open("rb") as src:
                shutil.copyfileobj(src, self.wfile)
        else:
            self.reply(409, {"error": "Model not ready"})

    def do_POST(self):
        if not self.authorized():
            return
        if self.path in {"/jobs/preview", "/jobs/full"}:
            self.create_job(3000 if self.path.endswith("preview") else 30000)
            return
        job, action = self.job_route()
        if job and action == "cancel":
            if job.info()["state"] not in TERMINAL:
                job.stop()
            self.reply(200, job.info())
        else:
            self.reply(404, {"error": "Route not found"})

    def create_job(self, iterations):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if not 0 < length <= MAX_UPLOAD + 1024 * 1024 or self.headers.get("Transfer-Encoding"):
            self.reply(413, {"error": "Invalid or oversized capture ZIP"})
            return
        if not all(shutil.which(x) for x in ("ffmpeg", "colmap", "ns-process-data", "ns-train", "ns-export")):
            self.reply(503, {"error": "Reconstruction dependencies are not installed"})
            return
        with self.server.lock:
            if len(self.server.jobs) >= MAX_JOBS or any(j.info()["state"] not in TERMINAL for j in self.server.jobs.values()):
                self.reply(409, {"error": "Worker busy or session job limit reached"})
                return
            job = Job(self.server.root / uuid.uuid4().hex, iterations)
            job.root.mkdir(mode=0o700)
            self.server.jobs[job.id] = job
        try:
            with (job.root / "captures.zip").open("xb") as dst:
                remaining = length
                while remaining:
                    job.check()
                    chunk = self.rfile.read(min(remaining, 1024 * 1024))
                    if not chunk:
                        raise ValueError("Incomplete upload")
                    dst.write(chunk)
                    remaining -= len(chunk)
            threading.Thread(target=job.work, daemon=True).start()
        except Exception as exc:
            with job.lock:
                job.error = str(exc)
                job.state = "failed"
            self.reply(400, {"error": "Capture upload failed"})
            return
        self.reply(202, job.info())


def main():
    if os.name != "posix":
        raise SystemExit("Run in Linux or WSL2 for process-group cancellation")
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True, help="Private job directory outside the repo")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    root = args.root.expanduser().resolve()
    repo = Path(__file__).resolve().parents[1]
    if root == repo or repo in root.parents:
        raise SystemExit("Choose a private job directory outside the repository")
    os.umask(0o077)
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    if root.stat().st_mode & 0o077:
        raise SystemExit("Job directory must not be accessible to other users (chmod 700)")
    token = secrets.token_urlsafe(32)
    server = Server(root, args.port, token)
    print(f"Local reconstruction: http://127.0.0.1:{args.port}", flush=True)
    print("Session token: " + token, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for job in server.jobs.values():
            if job.info()["state"] not in TERMINAL:
                job.stop()
        server.server_close()


if __name__ == "__main__":
    main()
