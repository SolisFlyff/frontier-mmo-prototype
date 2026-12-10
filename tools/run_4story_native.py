"""Run the native 4Story test cluster and keep the console input pipes open."""
import argparse
from pathlib import Path
import socket
import subprocess
import time


ROOT = Path(__file__).resolve().parents[1]
SERVICES = ROOT / "4Dev-main/Servers/Services"
RUN = ROOT / "output/4story_server"
SETTINGS = {
    "Login": (4816, {"DSN": "TGLOBAL_GSP", "DBUser": "", "DBPasswd": "", "Port": 4816, "ServerID": 1}),
    "World": (3816, {"DSN": "TGAME_GSP", "DBUser": "", "DBPasswd": "", "WorldPort": 3816, "GroupID": 1, "ServerID": 1}),
    "Map": (5816, {"GameDSN": "TGAME_GSP", "DBUser": "", "GamePasswd": "", "GamePort": 5816,
                   "WorldIP": "127.0.0.1", "WorldPort": 3816, "GroupID": 1, "ServerID": 1}),
    "Control": (3616, {"DSN": "TGLOBAL_GSP", "DBUser": "", "DBPasswd": "", "Port": 3616, "AutoStart": 1}),
}


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.3):
            return True
    except OSError:
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--control", action="store_true")
    args = parser.parse_args()
    servers = list(SETTINGS) if args.control else ["Login", "World", "Map"]
    for name in servers:
        if not (SERVICES / f"T{name}Svr.exe").is_file():
            raise FileNotFoundError(f"T{name}Svr.exe is missing")
        if listening(SETTINGS[name][0]):
            raise RuntimeError(f"Port {SETTINGS[name][0]} is already in use")
    ini_dir = RUN / "Configurations"
    ini_dir.mkdir(parents=True, exist_ok=True)
    (RUN / "Logs").mkdir(exist_ok=True)
    processes = []
    try:
        for name in servers:
            port, keys = SETTINGS[name]
            ini = ini_dir / f"T{name}Svr.ini"
            lines = [f"[T{name}Config]", *(f"{key}={value}" for key, value in keys.items())]
            ini.write_text("\n".join(lines) + "\n", encoding="ascii")
            log = RUN / f"{name}.log"
            with log.open("wb") as stream:
                process = subprocess.Popen([str(SERVICES / f"T{name}Svr.exe")], cwd=RUN,
                                           stdin=subprocess.PIPE, stdout=stream,
                                           stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
            processes.append(process)
            deadline = time.monotonic() + 90
            while not listening(port):
                if process.poll() is not None or time.monotonic() >= deadline:
                    raise RuntimeError(f"T{name} did not listen on {port}. See {log}")
                time.sleep(0.5)
            print(f"T{name} ready on TCP {port} (PID {process.pid})", flush=True)
        while all(process.poll() is None for process in processes):
            time.sleep(1)
        raise RuntimeError("A server exited. Check the startup logs.")
    finally:
        for process in reversed(processes):
            if process.poll() is None:
                try:
                    process.stdin.write(b"/exit\n")
                    process.stdin.flush()
                    process.wait(timeout=5)
                except (OSError, subprocess.TimeoutExpired):
                    process.terminate()
                    process.wait(timeout=5)
            process.stdin.close()


if __name__ == "__main__":
    main()

