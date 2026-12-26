FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY index.html favicon.svg robots.txt sitemap.xml /srv/
COPY src/unicode-maps.js src/platforms.js src/thread-splitter.js src/docx-parser.js src/rtf-parser.js src/media.js src/converter.js src/mermaid-browser.js src/slide-renderer.js src/app.js src/styles.css /srv/src/
COPY vendor/mermaid.min.js /srv/vendor/mermaid.min.js

EXPOSE 80
