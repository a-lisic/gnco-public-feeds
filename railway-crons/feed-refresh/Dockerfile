FROM python:3.13-slim
WORKDIR /app
COPY trigger.py /app/trigger.py
USER nobody
CMD ["python", "-u", "trigger.py"]
