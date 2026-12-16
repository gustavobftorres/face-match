FROM python:3.11-slim AS dependencies

ENV PYTHONUNBUFFERED=1
ENV DEBIAN_FRONTEND=noninteractive

# Install system dependencies required for dlib and face_recognition
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    libopenblas-dev \
    liblapack-dev \
    libx11-dev \
    libgtk-3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
# Prevent dlib compilation from exhausting RAM by limiting CMake to 1 core
ENV CMAKE_BUILD_PARALLEL_LEVEL=1
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt "setuptools==69.5.1"

FROM python:3.11-slim AS backend
ENV PYTHONUNBUFFERED=1
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libopenblas0 liblapack3 libx11-6 libgtk-3-0 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=dependencies /usr/local/lib/python3.11/site-packages/ /usr/local/lib/python3.11/site-packages/
COPY --from=dependencies /usr/local/bin/ /usr/local/bin/
COPY . .
RUN mkdir -p /app/.cache && chown 1000:1000 /app/.cache
USER 1000
EXPOSE 8000
CMD ["./start.sh"]

FROM backend AS cloud-run
COPY --from=web_dist / /app/frontend/
ENV FRONTEND_DIST=/app/frontend

FROM backend AS api
