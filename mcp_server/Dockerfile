# Build from the repository root: docker compose -f mcp_server/docker-compose.yml build
FROM python:3.12-slim
WORKDIR /app
COPY mcp_server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --uid 10001 --no-create-home app && install -d -o app -g app -m 700 /data
COPY mcp_server ./mcp_server
USER app
ENV CQOS_MCP_HOST=0.0.0.0 CQOS_MCP_DATA=/data PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8790
HEALTHCHECK --interval=60s --timeout=5s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8790/healthz', timeout=4)"]
ENTRYPOINT ["python", "-m", "mcp_server"]
CMD ["serve"]
