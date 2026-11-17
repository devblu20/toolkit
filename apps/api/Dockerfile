FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice poppler-utils ghostscript fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace/apps/api
COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir -e .
EXPOSE 5000
