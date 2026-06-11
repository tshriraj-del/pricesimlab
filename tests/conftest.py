"""Make the api/ package importable in tests (its modules use _-prefixed names
so Vercel won't treat them as routes, but tests import them directly)."""

import os
import sys

API_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api")
if API_DIR not in sys.path:
    sys.path.insert(0, API_DIR)
