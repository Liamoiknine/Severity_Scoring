# Pinned to a specific minor so a rebuild is reproducible, and kept current so
# the base image carries its own security patches. Flask 3 lifted the old 3.10
# ceiling, which existed because Flask 2.3 called pkgutil.get_loader.
FROM python:3.12-slim

WORKDIR /app

# Requirements first, so a code change does not invalidate the dependency layer.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Run as an unprivileged user. The default is root, which means a flaw in the
# application is a flaw with full control of the container.
RUN useradd --create-home --uid 10001 app \
    && chown -R app:app /app
USER app

EXPOSE 8000

# The limits bound what a single request can be before it reaches application
# code: an over-long request line, too many headers, or an over-long header are
# refused by the server itself. --timeout kills a request that somehow hangs so
# one client cannot hold the worker forever.
CMD ["gunicorn", "wsgi:app", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "1", \
     "--timeout", "30", \
     "--limit-request-line", "2048", \
     "--limit-request-fields", "50", \
     "--limit-request-field_size", "4094", \
     "--access-logfile", "-", \
     "--error-logfile", "-"]
