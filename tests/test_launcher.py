"""Windows integration test. Runs an isolated copy from a different directory."""
import http.client
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(os.name == "nt", "Windows launcher")
class LauncherTests(unittest.TestCase):
    def test_port_copy_restart_and_stop(self):
        with tempfile.TemporaryDirectory(prefix="pc build ") as folder, socket.socket() as occupied:
            work = Path(folder)
            copy = work / "中文副本 pc-build-learning"
            for name in ("backend", "courses", "frontend", "data"):
                shutil.copytree(ROOT / name, copy / name, ignore=shutil.ignore_patterns("__pycache__"))
            for bat in ROOT.glob("*学习网站.bat"):
                shutil.copy2(bat, copy / bat.name)
            scripts = copy / ".venv" / "Scripts"
            scripts.mkdir(parents=True)
            shutil.copy2(sys.executable, scripts / "python.exe")
            config = (Path(sys.prefix) / "pyvenv.cfg").read_text("utf8")
            (copy / ".venv" / "pyvenv.cfg").write_text(config, "utf8")
            # The test copy reuses only the installed dependency directory, never the application data.
            env = dict(os.environ, PC_LEARN_NO_BROWSER="1", PC_LEARN_DATA=str(copy / "test data"),
                       PYTHONPATH=str(Path(sys.prefix) / "Lib" / "site-packages"))
            state = copy / "test data" / "instance.json"

            def run(action):
                subprocess.run([os.environ["COMSPEC"], "/d", "/c", action+"学习网站.bat"],
                               cwd=work, env=dict(env, PATH=str(copy)+os.pathsep+env["PATH"]),
                               check=True, timeout=35, creationflags=subprocess.CREATE_NO_WINDOW)

            try:
                occupied.bind(("127.0.0.1", 8765))
                occupied.listen()
            except OSError:
                occupied.close()  # Another program already owns the preferred port.
            try:
                run("启动")
                first = json.loads(state.read_text("utf8"))
                self.assertNotEqual(first["port"], 8765)
                self.assertEqual(Path(first["root"]), copy)
                run("启动")
                self.assertEqual(first, json.loads(state.read_text("utf8")))
                conn = http.client.HTTPConnection("127.0.0.1", first["port"], timeout=3)
                conn.request("GET", "/api/v1/health")
                health = json.loads(conn.getresponse().read())
                conn.close()
                self.assertEqual(health["instance_id"], first["id"])
                self.assertEqual(health["pid"], first["pid"])
                # Terminate only the test instance just verified above.
                os.kill(first["pid"], 15)
                time.sleep(0.6)
                run("启动")
                self.assertNotEqual(first["id"], json.loads(state.read_text("utf8"))["id"])
            finally:
                run("停止")
                time.sleep(0.5)
            self.assertFalse(state.exists())
            if occupied.fileno() >= 0:
                self.assertEqual(occupied.getsockname()[1], 8765)
            self.assertFalse((copy / "database").exists())
