FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer poppler-utils ghostscript fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace/apps/api
COPY pyproject.toml ./
COPY app ./app
COPY docker_smoke_word.py ./
RUN pip install --no-cache-dir -e .
RUN python docker_smoke_word.py
EXPOSE 5000
