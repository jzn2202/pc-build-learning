"""Single-instance controller. Only the local launcher can signal shutdown."""
import argparse
import asyncio
from contextlib import contextmanager
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import time
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("PC_LEARN_DATA") or ROOT / "database").resolve()
STATE = DATA / "instance.json"
HOST = "127.0.0.1"


@contextmanager
def exclusive(name):
    # Kernel releases the lock even if a process exits abruptly.
    import msvcrt
    with (DATA / name).open("a+b") as handle:
        handle.seek(0)
        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        except OSError as e:
            raise RuntimeError("实例正在运行或未能响应，请查看服务日志。") from e
        try:
            yield
        finally:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def read_state():
    try:
        info = json.loads(STATE.read_text("utf8"))
        if info["root"] == str(ROOT) and 0 < info["port"] < 65536 and len(info["id"]) == 32:
            return info
    except (OSError, ValueError, KeyError, TypeError):
        pass


def ready(info):
    if not info:
        return False
    conn = http.client.HTTPConnection(HOST, info["port"], timeout=0.6)
    try:
        conn.request("GET", "/api/v1/health")
        reply = conn.getresponse()
        data = json.loads(reply.read(2048))
        return (reply.status == 200 and isinstance(data, dict) and data.get("ready")
                and data.get("instance_id") == info["id"] and data.get("pid") == info["pid"])
    except (OSError, ValueError, http.client.HTTPException):
        return False
    finally:
        conn.close()


async def serve(instance):
    import uvicorn
    from .main import create_app
    with exclusive("service.lock"), socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            sock.bind((HOST, 8765))
        except OSError:
            sock.bind((HOST, 0))
        port = sock.getsockname()[1]
        app = create_app(DATA, instance, port)
        server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=port, access_log=False,
                                              timeout_graceful_shutdown=5))
        stop = DATA / ("stop-" + instance)
        info = dict(root=str(ROOT), port=port, pid=os.getpid(), id=instance)
        tmp = STATE.with_suffix(".tmp")
        tmp.write_text(json.dumps(info), encoding="utf8")
        tmp.replace(STATE)

        async def watch():
            while not stop.exists():
                await asyncio.sleep(0.15)
            server.should_exit = True

        watcher = asyncio.create_task(watch())
        try:
            await server.serve(sockets=[sock])
        finally:
            watcher.cancel()
            stop.unlink(missing_ok=True)
            STATE.unlink(missing_ok=True)


def start():
    info = read_state()
    if not ready(info):
        nonce = secrets.token_hex(16)
        with (DATA / "service.log").open("ab") as log:
            child = subprocess.Popen(
                [sys.executable, "-X", "utf8", "-m", "backend.launcher", "serve", nonce],
                cwd=ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                creationflags=subprocess.CREATE_NO_WINDOW)
        for _ in range(120):
            info = read_state()
            if info and info["id"] == nonce and ready(info):
                break
            if child.poll() is not None:
                raise RuntimeError(f"启动失败。请检查环境与 {DATA / 'service.log'}")
            time.sleep(0.12)
        else:
            raise RuntimeError("服务启动超时，请查看 service.log。")
    url = f"http://{HOST}:{info['port']}/"
    print(url)
    if not os.getenv("PC_LEARN_NO_BROWSER"):
        webbrowser.open(url)


def stop():
    info = read_state()
    if not ready(info):
        print("没有检测到本项目正在响应的实例。")
        return
    (DATA / ("stop-" + info["id"])).touch()
    for _ in range(100):
        if not STATE.exists():
            print("已停止装机配置学习。")
            return
        time.sleep(0.1)
    raise RuntimeError("停止超时，未强制结束其他程序。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["start", "stop", "serve"])
    parser.add_argument("instance", nargs="?")
    args = parser.parse_args()
    DATA.mkdir(parents=True, exist_ok=True)
    if args.operation == "serve":
        asyncio.run(serve(args.instance))
    else:
        try:
            with exclusive("launcher.lock"):
                (start if args.operation == "start" else stop)()
        except (OSError, RuntimeError) as error:
            sys.exit(str(error))
