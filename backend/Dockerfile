# syntax=docker/dockerfile:1

FROM eclipse-temurin:21-jdk-noble AS build
WORKDIR /workspace
ENV MAVEN_OPTS="-Xmx768m"
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B -q -DskipTests dependency:go-offline
COPY src ./src
RUN ./mvnw -B -q -DskipTests package

FROM eclipse-temurin:21-jre-noble
ENV DEBIAN_FRONTEND=noninteractive \
    TZ=Asia/Ho_Chi_Minh
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv libsndfile1 ffmpeg curl unzip tzdata ca-certificates \
    && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone \
    && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt \
    && /opt/venv/bin/pip install --no-cache-dir --pre -U "yt-dlp[default,curl-cffi]" \
    && rm -f /tmp/requirements.txt

RUN useradd --system --create-home --uid 10001 app \
    && mkdir -p /tmp/numba_cache /app/models /app/data/cookies \
    && curl -fSL "https://huggingface.co/Derur/UVR-models/resolve/main/Kim_Vocal_2.onnx" -o /app/models/Kim_Vocal_2.onnx \
    && chown -R app:app /tmp/numba_cache /app/models /app/data/cookies
WORKDIR /app
COPY --from=build /workspace/target/backend-*.jar /app/app.jar
COPY extract.py /app/extract.py
COPY smart_song_worker.py /app/smart_song_worker.py
COPY data/songs.json /app/data/songs.json

ENV PATH="/opt/venv/bin:/usr/local/bin:${PATH}" \
    PYTHON_COMMAND=/opt/venv/bin/python \
    NUMBA_CACHE_DIR=/tmp/numba_cache \
    OMP_NUM_THREADS=2 \
    OPENBLAS_NUM_THREADS=2 \
    MKL_NUM_THREADS=2 \
    UVR_NUM_THREADS=2 \
    JAVA_OPTS="-XX:+UseG1GC -Xms256m -Xmx450m -XX:MaxMetaspaceSize=160m -Xss512k -XX:+UseStringDeduplication -Duser.timezone=Asia/Ho_Chi_Minh"

USER app
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
