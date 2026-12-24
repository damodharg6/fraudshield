"""Save the trained transformer as ONNX, a file that runs without PyTorch.

python -m fraud_model.to_onnx <weights.pt> <output.onnx>

It is a program of its own, because PyTorch and LightGBM each bring a thread library, and on a Mac the two
crash when one process uses both.
"""

import sys
from pathlib import Path

import torch
from torch import Tensor, nn

from fraud_model.schema import STEPS
from fraud_model.sequences import NUMBERS
from fraud_model.transformer import PaymentTransformer


class OneAnswer(nn.Module):
    """The live service needs only the chance of the newest payment."""

    def __init__(self, model: PaymentTransformer) -> None:
        super().__init__()
        self.model = model

    def forward(self, numbers: Tensor, category: Tensor, last: Tensor) -> Tensor:
        logits: Tensor = self.model(numbers, category)
        return torch.sigmoid(logits.gather(1, last[:, None]).squeeze(1))


def main(weights: Path, output: Path) -> None:
    model = PaymentTransformer()
    model.load_state_dict(torch.load(weights, weights_only=True))
    numbers = torch.zeros(1, STEPS, NUMBERS)
    category = torch.zeros(1, STEPS, dtype=torch.long)
    last = torch.zeros(1, dtype=torch.long)
    torch.onnx.export(
        OneAnswer(model).eval(),
        (numbers, category, last),
        output,
        input_names=["numbers", "category", "last"],
        output_names=["chance"],
        dynamo=True,
        external_data=False,
        verbose=False,
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
