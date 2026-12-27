# 1ª etapa: instala as dependências exatas do uv.lock (sem as de desenvolvimento).
FROM python:3.12-slim AS builder
COPY --from=ghcr.io/astral-sh/uv:0.11.3 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /srv/backend
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# 2ª etapa: só o necessário para rodar, com um usuário comum (não root).
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PATH="/srv/backend/.venv/bin:$PATH"
RUN useradd --system --uid 10001 --no-create-home app
WORKDIR /srv/backend
COPY --from=builder /srv/backend/.venv .venv
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
USER app
EXPOSE 8000
# /ready confere o banco e as migrações. A imagem slim não tem curl, então usamos o Python.
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=4)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers"]
