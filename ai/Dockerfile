# The live model service. It has no PyTorch and no training data.
FROM python:3.13-slim-trixie AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.17 /uv /bin/uv
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-default-groups --group serve --no-install-project
COPY src src
RUN uv sync --locked --no-default-groups --group serve --no-editable

FROM python:3.13-slim-trixie
# LightGBM needs this thread library.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
RUN useradd --system --no-create-home app
WORKDIR /app
COPY --from=build /app/.venv .venv
COPY model model
USER app
ENV PATH=/app/.venv/bin:$PATH MODEL_FOLDER=/app/model PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["uvicorn", "fraud_model.serve:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--no-access-log"]
