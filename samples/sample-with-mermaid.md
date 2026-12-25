# Automating Content Workflows with Mermaid

Visualizing your workflow makes Skool posts much easier to follow. Below are **two Mermaid diagrams** that automatically render to 2x PNGs ready to upload.

## 1. Publishing Pipeline

```mermaid
flowchart LR
  A[Write Markdown] --> B[Convert to Skool Unicode]
  A --> C[Render Mermaid to 2x PNG]
  B --> D[Paste Text into Skool]
  C --> E[Attach PNG Images]
```

## 2. Review & Deploy Sequence

```mermaid
sequenceDiagram
  participant Author
  participant Formatter
  participant Skool
  Author->>Formatter: Open .md file
  Formatter-->>Author: Unicode text + PNG diagrams
  Author->>Skool: Paste text & upload PNGs
```

---

Try switching between **Light (Skool)** and **Dark** diagram backgrounds in the Web UI!
