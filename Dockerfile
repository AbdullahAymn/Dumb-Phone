# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Verify (TypeScript + Vitest + OWASP & Phone-Safety Audit)
# ==============================================================================
FROM node:22-bookworm-slim AS verify

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run verify

# ==============================================================================
# Stage 2: Android SDK & JDK 17 Build Environment
# ==============================================================================
FROM eclipse-temurin:17-jdk-jammy AS android-sdk

ENV DEBIAN_FRONTEND=noninteractive
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV PATH="${PATH}:${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools"
ENV GRADLE_OPTS="-Xmx4g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8"

RUN apt-get update && apt-get install -y --no-install-recommends \
      curl unzip git ca-certificates gnupg \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

ARG CMDLINE_TOOLS_VERSION=11076708
RUN mkdir -p "${ANDROID_HOME}/cmdline-tools" \
    && curl -fsSL "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS_VERSION}_latest.zip" -o /tmp/cmdline-tools.zip \
    && unzip -q /tmp/cmdline-tools.zip -d "${ANDROID_HOME}/cmdline-tools" \
    && mv "${ANDROID_HOME}/cmdline-tools/cmdline-tools" "${ANDROID_HOME}/cmdline-tools/latest" \
    && rm -f /tmp/cmdline-tools.zip

RUN yes | sdkmanager --licenses > /dev/null \
    && sdkmanager \
      "platform-tools" \
      "platforms;android-35" \
      "build-tools;35.0.0" \
      "ndk;26.1.10909125" \
      "cmake;3.22.1"

WORKDIR /app

# ==============================================================================
# Stage 3: Build Release APK (Expo Prebuild + Gradle assembleRelease)
# ==============================================================================
FROM android-sdk AS apk-builder

WORKDIR /app
COPY --from=verify /app /app

RUN npx expo prebuild --platform android --no-install \
    && printf 'sdk.dir=%s\n' "${ANDROID_HOME}" > android/local.properties \
    && cd android \
    && chmod +x gradlew \
    && ./gradlew assembleRelease --no-daemon --stacktrace -x lintVitalAnalyzeRelease \
    && mkdir -p /artifacts \
    && cp app/build/outputs/apk/release/app-release.apk /artifacts/dumb-phone-release.apk \
    && cd /artifacts \
    && sha256sum dumb-phone-release.apk > dumb-phone-release.apk.sha256

# ==============================================================================
# Stage 4: Scratch Artifact Export
# Usage: DOCKER_BUILDKIT=1 docker build --target artifact --output type=local,dest=./dist .
# ==============================================================================
FROM scratch AS artifact
COPY --from=apk-builder /artifacts/ /
