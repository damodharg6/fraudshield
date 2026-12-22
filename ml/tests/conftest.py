"""One thread for the maths libraries, set before any of them loads.

The tests use PyTorch and LightGBM in one process. Each brings its own thread library, and on a Mac the two
can wait for each other forever.
"""

import os

os.environ["OMP_NUM_THREADS"] = "1"
