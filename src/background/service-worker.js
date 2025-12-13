const JSZip = require('jszip');

class BackgroundService {
  constructor() {
    this.setupMessageHandlers();
    this.setupOffscreenDocument();
  }

  setupMessageHandlers() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'getTabId') {
        sendResponse({ tabId: sender.tab.id });
      } else if (request.action === 'addUrl') {
        this.addUrlToQueue(request.url, request.title);
        sendResponse({ success: true });
      } else if (request.action === 'processUrls') {
        this.processUrls(request.urls, request.outputFormat)
          .then(result => sendResponse(result))
          .catch(error => sendResponse({ success: false, error: error.message }));
        return true; // Keep message channel open for async response
      } else if (request.action === 'parseHtml') {
        this.parseHtmlWithOffscreen(request.htmlContent)
          .then(result => sendResponse(result))
          .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
      }
    });
  }

  async addUrlToQueue(url, title) {
    const result = await chrome.storage.local.get(['urlQueue']);
    const urlQueue = result.urlQueue || [];

    // Check if URL already exists
    if (urlQueue.some(item => item.url === url)) {
      return; // Already in queue
    }

    const urlItem = {
      url,
      title: title || this.extractTitleFromUrl(url),
      timestamp: Date.now()
    };

    urlQueue.push(urlItem);
    await chrome.storage.local.set({ urlQueue });

    // Show badge with queue count
    this.updateBadge(urlQueue.length);
  }

  extractTitleFromUrl(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname + urlObj.pathname;
    } catch {
      return url;
    }
  }

  updateBadge(count) {
    if (count > 0) {
      chrome.action.setBadgeText({ text: count.toString() });
      chrome.action.setBadgeBackgroundColor({ color: '#007bff' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }

  async setupOffscreenDocument() {
    const hasOffscreenDocument = await chrome.offscreen.hasDocument();
    if (!hasOffscreenDocument) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['DOM_PARSER'],
        justification: 'Parse HTML content for readability conversion'
      });
    }
  }

  async parseHtmlWithOffscreen(htmlContent) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        action: 'parseHtmlInternal',
        htmlContent
      }, response => {
        if (response.success) {
          resolve(response);
        } else {
          reject(new Error(response.error));
        }
      });
    });
  }

  async processUrls(urls, outputFormat) {
    try {
      const results = [];
      const totalUrls = urls.length;

      for (let i = 0; i < urls.length; i++) {
        const url = urls[i];

        try {
          // Fetch HTML content
          const response = await fetch(url);
          if (!response.ok) {
            throw new Error(`Failed to fetch ${url}: ${response.status}`);
          }

          const htmlContent = await response.text();

          // Parse HTML using offscreen document
          const parseResult = await this.parseHtmlWithOffscreen(htmlContent);

          results.push({
            url,
            title: parseResult.title,
            byline: parseResult.byline,
            excerpt: parseResult.excerpt,
            siteName: parseResult.siteName,
            markdown: parseResult.markdown
          });

          // Update progress
          this.sendProgressToPopup(i + 1, totalUrls);

        } catch (error) {
          console.error(`Error processing ${url}:`, error);
          results.push({
            url,
            title: `Error: ${url}`,
            markdown: `# Error processing ${url}\n\n${error.message}`
          });
        }
      }

      // Generate and download output
      if (outputFormat === 'unified') {
        await this.downloadUnifiedMarkdown(results);
        return { success: true, count: results.length };
      } else if (outputFormat === 'markdownString') {
        const markdown = this.generateUnifiedMarkdownString(results);
        return { success: true, count: results.length, markdown };
      } else {
        await this.downloadZip(results);
        return { success: true, count: results.length };
      }

    } catch (error) {
      console.error('Batch processing failed:', error);
      return { success: false, error: error.message };
    }
  }

  generateUnifiedMarkdownString(results) {
    let unifiedMarkdown = '# Weave: Collected Articles\n\n';
    unifiedMarkdown += `*Generated on ${new Date().toLocaleString()}*\n\n`;
    unifiedMarkdown += `---\n\n`;

    for (const result of results) {
      unifiedMarkdown += `# ${result.title}\n\n`;
      if (result.byline) unifiedMarkdown += `**Author:** ${result.byline}\n\n`;
      unifiedMarkdown += `**Source:** ${result.url}\n\n`;
      if (result.excerpt) unifiedMarkdown += `> ${result.excerpt}\n\n`;
      unifiedMarkdown += result.markdown;
      unifiedMarkdown += '\n\n---\n\n';
    }
    return unifiedMarkdown;
  }

  async downloadUnifiedMarkdown(results) {
    const unifiedMarkdown = this.generateUnifiedMarkdownString(results);

    const blob = new Blob([unifiedMarkdown], { type: 'text/markdown;charset=utf-8' });
    const filename = `weave-collection-${Date.now()}.md`;

    // Use Data URL to avoid URL.createObjectURL issues in Service Worker
    const dataUrl = await this.blobToDataURL(blob);
    await chrome.downloads.download({
      url: dataUrl,
      filename,
      saveAs: true
    });
  }

  async downloadZip(results) {
    const zip = new JSZip();

    for (const result of results) {
      // Sanitize filename
      const filename = this.sanitizeFilename(`${result.title}.md`);
      let content = `# ${result.title}\n\n`;
      if (result.byline) content += `**Author:** ${result.byline}\n\n`;
      content += `**Source:** ${result.url}\n\n`;
      if (result.excerpt) content += `> ${result.excerpt}\n\n`;
      content += result.markdown;
      zip.file(filename, content);
    }

    // Generate base64 directly
    const base64 = await zip.generateAsync({ type: 'base64' });
    const filename = `weave-collection-${Date.now()}.zip`;
    const dataUrl = `data:application/zip;base64,${base64}`;

    await chrome.downloads.download({
      url: dataUrl,
      filename,
      saveAs: true
    });
  }

  blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  sanitizeFilename(filename) {
    return filename
      .replace(/[<>:"/\\|?*]/g, '-')
      .replace(/--+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 200); // Limit length
  }

  sendProgressToPopup(processed, total) {
    // Send progress update to popup if it's open
    chrome.runtime.sendMessage({
      action: 'processingProgress',
      processed,
      total
    }).catch(() => {
      // Popup might be closed, ignore error
    });
  }
}

// Initialize background service
new BackgroundService();