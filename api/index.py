"""Vercel Python Serverless Function entrypoint for PASTI JAKSEL REST APIs."""

import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

os.environ.setdefault("VERCEL", "1")
import server as pasti_server

pasti_server.ensure_db_ready()


class handler(pasti_server.KioskRequestHandler):
    """Handles all /api/* requests rewritten by vercel.json."""

    pass
