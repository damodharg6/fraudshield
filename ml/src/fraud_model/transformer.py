"""A small transformer that reads a card's payments in order, like words in a sentence."""

import torch
from torch import Tensor, nn

from fraud_model.schema import CATEGORIES, STEPS
from fraud_model.sequences import NUMBERS


class PaymentTransformer(nn.Module):
    """Gives every step a chance of fraud (as a logit), looking only at that step and earlier ones."""

    def __init__(self, width: int = 64, heads: int = 4, layers: int = 2, dropout: float = 0.1) -> None:
        super().__init__()
        self.category = nn.Embedding(len(CATEGORIES), 16)
        self.enter = nn.Linear(NUMBERS + 16, width)
        self.position = nn.Parameter(torch.zeros(STEPS, width))
        self.blocks = nn.ModuleList(Block(width, heads, dropout) for _ in range(layers))
        self.normal = nn.LayerNorm(width)
        self.leave = nn.Linear(width, 1)
        nn.init.normal_(self.position, std=0.02)

    def forward(self, numbers: Tensor, category: Tensor) -> Tensor:
        x = self.enter(torch.cat([numbers, self.category(category)], dim=-1))
        x = x + self.position[: x.shape[1]]
        for block in self.blocks:
            x = block(x)
        return self.leave(self.normal(x)).squeeze(-1)  # type: ignore[no-any-return]


class Block(nn.Module):
    """Attention, then a small network. Each part adds to its input, which keeps training stable."""

    def __init__(self, width: int, heads: int, dropout: float) -> None:
        super().__init__()
        self.heads = heads
        self.normal_1 = nn.LayerNorm(width)
        self.ask = nn.Linear(width, 3 * width)  # query, key and value in one step
        self.join = nn.Linear(width, width)
        self.normal_2 = nn.LayerNorm(width)
        self.think = nn.Sequential(
            nn.Linear(width, 4 * width), nn.GELU(), nn.Linear(4 * width, width), nn.Dropout(dropout)
        )

    def forward(self, x: Tensor) -> Tensor:
        x = self.look_back(x)
        return x + self.think(self.normal_2(x))  # type: ignore[no-any-return]

    def look_back(self, x: Tensor) -> Tensor:
        batch, steps, width = x.shape
        parts = self.ask(self.normal_1(x)).view(batch, steps, 3, self.heads, width // self.heads)
        query, key, value = parts.permute(2, 0, 3, 1, 4)
        # is_causal hides later steps, so step 10 can never look at step 11.
        seen = nn.functional.scaled_dot_product_attention(query, key, value, is_causal=True)
        return x + self.join(seen.transpose(1, 2).reshape(batch, steps, width))  # type: ignore[no-any-return]
