FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
ENV PYTHONDONTWRITEBYTECODE=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN pip install --no-cache-dir pytest==8.3.5 click==8.1.8 mypy-extensions==1.0.0 pathspec==0.12.1 platformdirs==4.3.6 packaging==24.2 hatchling==1.27.0 hatch-vcs==0.4.0 hatch-fancy-pypi-readme==24.1.0 setuptools-scm==8.2.0 setuptools==75.8.0
COPY *.tar.gz /archives/
COPY build.py /build.py
RUN python /build.py
USER nobody
WORKDIR /tmp
