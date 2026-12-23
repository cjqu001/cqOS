"""python -m mcp_server [serve | set-password | audit | sign-out | check]"""

import argparse
import getpass
import sys

from .config import Config
from .store import Store


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m mcp_server")
    sub = parser.add_subparsers(dest="cmd")
    sub.add_parser("serve", help="run the server (default)")
    sub.add_parser("set-password", help="choose the connection password; ends every existing connection")
    sub.add_parser("sign-out", help="end every ChatGPT connection now")
    sub.add_parser("check", help="see whether CQ OS and the Habit Tracker answer (reads only)")
    audit = sub.add_parser("audit", help="show what ChatGPT did")
    audit.add_argument("-n", type=int, default=30)
    audit.add_argument("--writes", action="store_true", help="only changes")
    args = parser.parse_args()
    config = Config.from_env()

    if args.cmd == "set-password":
        first = getpass.getpass("New connection password (12+ characters): ")
        if first != getpass.getpass("Again: "):
            sys.exit("They don't match; nothing changed.")
        try:
            Store(config.db_path).set_password(first)
        except ValueError as exc:
            sys.exit(f"Not saved: {exc}")
        print("Saved. Connect (or reconnect) CQ OS in ChatGPT.")
    elif args.cmd == "sign-out":
        Store(config.db_path).sign_out()
        print("Every connection is signed out.")
    elif args.cmd == "audit":
        for r in reversed(Store(config.db_path).run(
                "SELECT * FROM audit WHERE write>=? ORDER BY id DESC LIMIT ?", int(args.writes), args.n)):
            print(f"{r['at']}  {r['tool']:<22} {r['outcome']:<22} {r['args']} {r['detail']}")
    elif args.cmd == "check":
        from .server import build_context
        ctx = build_context(config)
        ok = True
        for name, read in (("CQ OS", lambda: f"{len(ctx.clients['cqos'].tasks())} tasks, {len(ctx.clients['cqos'].projects())} projects"),
                           ("Habit Tracker", lambda: f"{len(ctx.clients['tracker'].year(ctx.today().year))} active habits")):
            try:
                print(f"{name}: OK, {read()}")
            except Exception as exc:  # noqa: BLE001
                ok = False
                print(f"{name}: no answer ({type(exc).__name__})")
        try:
            if not ctx.clients["cqos"].saves_safely():
                ok = False
                print("CQ OS: running an old version; restart the backend (project changes are refused until then)")
        except Exception:  # noqa: BLE001 - already reported above
            pass
        print(f"Password: {'set' if ctx.store.has_password() else 'NOT set (run set-password)'}\nChatGPT address: {config.resource}")
        sys.exit(0 if ok else 1)
    else:
        import uvicorn
        from .server import build_app, build_context
        uvicorn.run(build_app(build_context(config)), host=config.host, port=config.port, server_header=False)


if __name__ == "__main__":
    main()
