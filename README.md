# Weave - Multi-Page Reader

Weave is a powerful browser extension that transforms multiple web pages into clean, readable Markdown format. It allows you to select links from a page, process them in batch, and download the results, making it perfect for archiving content or feeding LLMs.

## Features

*   **Smart Link Selection:** Easily select multiple links from any web page.
*   **Batch Processing:** Convert multiple pages to Markdown simultaneously.
*   **Clean Extraction:** Uses `@mozilla/readability` to strip clutter and extract only the main content.
*   **Markdown Conversion:** High-quality HTML to Markdown conversion using `turndown`.
*   **One-Click Download:** Download all processed pages as a single ZIP file.

## Installation

1.  **Clone the repository:**
    ```bash
    git clone <repository-url>
    cd weave
    ```
2.  **Install dependencies:**
    ```bash
    npm install
    ```
3.  **Build the extension:**
    ```bash
    npm run build
    ```

## Loading in Chrome

1.  Open Chrome and navigate to `chrome://extensions/`.
2.  Enable **Developer mode** in the top-right corner.
3.  Click **Load unpacked**.
4.  Select the `dist` directory inside your `weave` project folder.

## Development

To run the project in development mode with watch capability:

```bash
npm run dev
```

This will rebuild the extension whenever you make changes. You may need to reload the extension in `chrome://extensions/` to see updates for background scripts or manifest changes.

## Technologies Used

*   **React:** UI and interaction.
*   **Webpack:** Build system and bundling.
*   **@mozilla/readability:** Content extraction.
*   **Turndown:** HTML to Markdown conversion.
*   **JSZip:** File archiving.

## License

ISC