FROM python:3.12-slim
WORKDIR /app
COPY server.py catalog.json presets.json snapshots.json ./
COPY web ./web
ENV HOST=0.0.0.0 PORT=8000 PYTHONDONTWRITEBYTECODE=1
USER 10001
EXPOSE 8000
CMD ["python", "server.py"]
