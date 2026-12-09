FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
ENV MOCK_AI=true
EXPOSE 8000
RUN addgroup --system --gid 10001 vibora && adduser --system --uid 10001 --ingroup vibora vibora && chown -R vibora:vibora /app
USER 10001:10001
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000"]
