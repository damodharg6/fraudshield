"""Training of the transformer, separate from its shape in transformer.py."""

import copy
from collections.abc import Callable, Iterator
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import average_precision_score
from torch import Tensor, nn

from fraud_model.features import Payments
from fraud_model.schema import HISTORY, STEPS, Floats, Mask
from fraud_model.schema import Ints as Rows
from fraud_model.sequences import step_numbers, window_rows
from fraud_model.transformer import PaymentTransformer

EPOCHS = 12
PATIENCE = 3  # stop after this many epochs without a better validation score
BATCH = 256


class Table:
    """All steps on the device once, so a batch is only a list of row numbers."""

    def __init__(self, payments: Payments, features: Floats, device: torch.device, history: int) -> None:
        self.payments = payments
        self.history = history
        self.stride = max(history // 2, 1)  # windows overlap by half, so most are seen with a long history
        self.batch = BATCH * STEPS // (history + 1)  # shorter windows, more of them: the same work per batch
        self.device = device
        self.numbers = torch.from_numpy(step_numbers(features)).to(device)
        self.category = torch.from_numpy(payments.category.copy()).to(device)
        self.labels = torch.from_numpy(payments.is_fraud.astype(np.float32)).to(device)

    def windows(self, last_rows: Rows) -> tuple[Tensor, Tensor, Tensor, Tensor]:
        rows = torch.from_numpy(window_rows(self.payments, last_rows, self.history)).to(self.device)
        real = rows >= 0
        rows = rows.clamp(min=0)
        return self.numbers[rows], self.category[rows], self.labels[rows], real


def train_and_score(
    payments: Payments,
    features: Floats,
    train: Mask,
    validation: Mask,
    test: Mask,
    say: Callable[[str], None],
    weights_file: Path,
    seed: int,
    history: int = HISTORY,
) -> Floats:
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    torch.manual_seed(seed)
    chance = np.random.default_rng(seed)
    table = Table(payments, features, device, history)
    model = PaymentTransformer().to(device)
    say(f"{sum(p.numel() for p in model.parameters()):,} weights, on {device}")

    # A new start point each time, so the same payment is seen with different lengths of history.
    shifts = chance.integers(table.stride, size=EPOCHS)
    total_steps = sum(-(-len(_last_rows(table, train, int(shift))) // table.batch) for shift in shifts)
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=0.01)
    schedule = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, max_lr=2e-3, total_steps=total_steps, pct_start=0.15
    )
    loss_of = nn.BCEWithLogitsLoss(reduction="none")

    best_score, best_weights, waited = 0.0, copy.deepcopy(model.state_dict()), 0
    for epoch, shift in enumerate(shifts, 1):
        model.train()
        total = torch.zeros((), device=device)
        batches = 0
        for last in _batches(_last_rows(table, train, int(shift)), table.batch, chance):
            numbers, category, labels, real = table.windows(last)
            loss = (loss_of(model(numbers, category), labels) * real).sum() / real.sum()
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            schedule.step()
            total += loss.detach()
            batches += 1
        score = _quick_score(model, table, validation)
        say(f"epoch {epoch}: loss {float(total) / batches:.5f}, validation PR-AUC about {score:.4f}")
        if score > best_score:
            best_score, best_weights, waited = score, copy.deepcopy(model.state_dict()), 0
        else:
            waited += 1
            if waited == PATIENCE:
                break
    model.load_state_dict(best_weights)
    weights_file.parent.mkdir(parents=True, exist_ok=True)
    torch.save({k: v.cpu() for k, v in best_weights.items()}, weights_file)

    result = np.zeros(len(payments))
    rows = np.flatnonzero(validation | test)
    result[rows] = _exact_chance(model, table, rows)
    return result


def _last_rows(table: Table, allowed: Mask, shift: int) -> Rows:
    """The last row of each training window: every 25th payment of a card, and only allowed ones."""
    rows = np.arange(len(table.payments))
    position = rows - table.payments.start
    chosen: Rows = rows[allowed & ((position + shift) % table.stride == table.stride - 1)]
    return chosen


def _batches(rows: Rows, size: int, chance: np.random.Generator) -> Iterator[Rows]:
    order = chance.permutation(rows)
    for first in range(0, len(order), size):
        yield order[first : first + size]


@torch.no_grad()
def _quick_score(model: PaymentTransformer, table: Table, validation: Mask) -> float:
    """Reads each window once and uses its second half. About 25 times faster than the exact way."""
    model.eval()
    last = _last_rows(table, validation, 0)
    chances, labels = [], []
    for first in range(0, len(last), 1024):
        numbers, category, label, real = table.windows(last[first : first + 1024])
        real[:, : table.history + 1 - table.stride] = False
        chances.append(model(numbers, category)[real].cpu())
        labels.append(label[real].cpu())
    return float(average_precision_score(torch.cat(labels).numpy(), torch.cat(chances).numpy()))


@torch.no_grad()
def _exact_chance(model: PaymentTransformer, table: Table, rows: Rows) -> Floats:
    """Each payment with its own full history, exactly as the live service would score it."""
    model.eval()
    parts = []
    for first in range(0, len(rows), 2048):
        numbers, category, _, real = table.windows(rows[first : first + 2048])
        logits = model(numbers, category)
        last = real.sum(dim=1) - 1
        parts.append(torch.sigmoid(logits[torch.arange(len(last), device=last.device), last]).cpu())
    return np.asarray(torch.cat(parts).numpy(), dtype=np.float64)
