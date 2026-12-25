# Complete Skool Post: Mermaid + Local & Inline Images

This sample tests **Mermaid rendering** together with both a **relative local image** and an **inline data-URI image**.

## Architecture Diagram

```mermaid
flowchart TD
  MD[Markdown File] --> Text[Skool Unicode Text]
  MD --> Mmd[Mermaid 2x PNG]
  MD --> Img[Referenced Images]
  Text --> Post[Skool Post Body]
  Mmd --> Upload[Skool Image Attachments]
  Img --> Upload
```

## Local Image File

When testing in the **Web UI**, drop `sample-mermaid-and-images.md` and `sample-local-badge.svg` together (or click **Locate Image** on the card). When testing with the **CLI**, it copies `./sample-local-badge.svg` automatically!

![Local Workflow Badge](./sample-local-badge.svg)

## Inline Data-URI Image

![Inline Status Pill](data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22280%22%20height%3D%2264%22%20viewBox%3D%220%200%20280%2064%22%3E%3Crect%20width%3D%22280%22%20height%3D%2264%22%20rx%3D%2210%22%20fill%3D%22%2316a34a%22%2F%3E%3Ctext%20x%3D%22140%22%20y%3D%2239%22%20text-anchor%3D%22middle%22%20fill%3D%22%23ffffff%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2218%22%20font-weight%3D%22bold%22%3EInline%20Image%20OK%3C%2Ftext%3E%3C%2Fsvg%3E)

---

Run `node src/cli.js samples/sample-mermaid-and-images.md --copy` to test the full pipeline!
