FROM php:8.3-cli-bookworm

RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    mariadb-server mariadb-client curl git python3 python3-venv python3-pip \
    libcurl4-openssl-dev libonig-dev libxml2-dev libzip-dev libpng-dev libjpeg62-turbo-dev libfreetype6-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" mysqli mbstring dom fileinfo gd curl openssl zip xml \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --shell /bin/bash --uid 1000 vscode \
    && mkdir -p /workspaces /home/vscode/.cache \
    && chown -R vscode:vscode /workspaces /home/vscode

USER vscode
WORKDIR /workspaces
