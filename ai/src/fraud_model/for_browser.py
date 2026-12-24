"""The model's files for the public page, where the same model runs inside the visitor's browser.

python -m fraud_model.for_browser

It writes the trees, the transformer's weights and the cut-offs to frontend/public/model/.
"""

import json
import shutil
import struct

import torch

from fraud_model.train import MODEL, ROOT, WORK

FOLDER = ROOT / "frontend" / "public" / "model"
# The lines of a tree that the browser needs, and how many digits. None keeps whole numbers as they are.
NEEDED = {
    "split_feature": None,
    "threshold": 10,
    "decision_type": None,
    "left_child": None,
    "right_child": None,
    "leaf_value": 7,
    "leaf_count": None,
    "internal_count": None,
    "cat_boundaries": None,
    "cat_threshold": None,
}


def write_trees() -> None:
    """LightGBM's own file without the training statistics, so visitors download much less."""
    trees = []
    for block in (MODEL / "trees.txt").read_text().split("\nTree=")[1:]:
        lines = [block.split("\n", 1)[0]]
        for line in block.split("\n\n", 1)[0].split("\n")[1:]:
            name, _, values = line.partition("=")
            if name in NEEDED:
                digits = NEEDED[name]
                if digits is not None:
                    values = " ".join(f"{float(value):.{digits}g}" for value in values.split())
                lines.append(f"{name}={values}")
        trees.append("\n".join(lines))
    (FOLDER / "trees.txt").write_text("".join(f"\nTree={tree}\n" for tree in trees))


def write_weights() -> None:
    """A simple file: the length of a list of names and shapes, that list as JSON, then all numbers."""
    weights = torch.load(WORK / "transformer.pt", weights_only=True)
    head = json.dumps([[name, list(value.shape)] for name, value in weights.items()]).encode()
    head += b" " * (-len(head) % 4)  # the numbers must start at a multiple of 4
    numbers = b"".join(value.numpy().astype("<f4").tobytes() for value in weights.values())
    (FOLDER / "transformer.bin").write_bytes(struct.pack("<I", len(head)) + head + numbers)


def main() -> int:
    FOLDER.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(MODEL / "model.json", FOLDER / "model.json")
    write_trees()
    write_weights()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
