FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY index.html /srv/index.html
COPY src/unicode-maps.js src/rtf-parser.js src/media.js src/converter.js src/mermaid-browser.js src/app.js src/styles.css /srv/src/
COPY vendor/mermaid.min.js /srv/vendor/mermaid.min.js

EXPOSE 80
