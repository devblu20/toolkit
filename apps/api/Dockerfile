FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer poppler-utils ghostscript fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace/apps/api
COPY apps/api/pyproject.toml ./
COPY apps/api/app ./app
COPY apps/api/docker_smoke_word.py apps/api/alembic.ini apps/api/worker.py apps/api/cleanup.py ./
COPY apps/api/start_render.py ./
COPY apps/api/migrations ./migrations
COPY apps/web/sample-data/manifests /workspace/apps/web/sample-data/manifests
# Hosted-only WSGI server; local Python dependencies are unchanged.
RUN pip install --no-cache-dir -e . gunicorn==27.0.1
RUN python docker_smoke_word.py
EXPOSE 5000
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "--timeout", "120", "app:create_app()"]
