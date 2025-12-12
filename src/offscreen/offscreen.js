import TurndownService from 'turndown';
import { Readability } from '@mozilla/readability';

class OffscreenParser {
  constructor() {
    this.setupTurndown();
    this.setupMessageHandlers();
  }

  setupTurndown() {
    this.turndownService = new TurndownService({
      headingStyle: 'atx',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      fence: '```'
    });

    // Custom rules for better conversion
    this.turndownService.addRule('strikethrough', {
      filter: ['del', 's', 'strike'],
      replacement: content => `~~${content}~~`
    });

    // Handle links better
    this.turndownService.addRule('links', {
      filter: function (node, options) {
        return (
          node.nodeName === 'A' &&
          node.getAttribute('href')
        );
      },
      replacement: function (content, node) {
        const href = node.getAttribute('href');
        const title = node.getAttribute('title');
        if (title) {
          return `[${content}](${href} "${title}")`;
        }
        return `[${content}](${href})`;
      }
    });

    // Handle images
    this.turndownService.addRule('images', {
      filter: 'img',
      replacement: function (content, node) {
        const alt = node.getAttribute('alt') || '';
        const src = node.getAttribute('src') || '';
        const title = node.getAttribute('title') || '';
        if (title) {
          return `![${alt}](${src} "${title}")`;
        }
        return `![${alt}](${src})`;
      }
    });
  }

  setupMessageHandlers() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'parseHtmlInternal') {
        this.parseHtml(message.htmlContent)
          .then(result => {
            sendResponse({ success: true, ...result });
          })
          .catch(error => {
            sendResponse({ success: false, error: error.message });
          });
        return true; // Keep message channel open
      }
    });
  }

  async parseHtml(htmlContent) {
    try {
      // Create a DOM parser
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlContent, 'text/html');

      // Remove unwanted elements
      this.cleanupDocument(doc);

          // Use Readability to extract the main content
          const reader = new Readability(doc, {
            charThreshold: 20,
            nbTopCandidates: 5,
            classesToPreserve: ['caption', 'code']
          });
    
          const article = reader.parse();
    
          if (!article) {
            throw new Error('Could not extract readable content');
          }
    
          // Convert to markdown
          const markdown = this.turndownService.turndown(article.content);
    
          return {
            title: article.title || 'Untitled',
            byline: article.byline || '',
            excerpt: article.excerpt || '',
            siteName: article.siteName || '',
            markdown: markdown
          };
    
        } catch (error) {
          console.error('Offscreen parsing error:', error);
          throw error;
        }
      }
    
      cleanupDocument(doc) {
        // Remove unwanted elements that might interfere with Readability
        const unwantedSelectors = [
          'script',
          'style',
          'nav',
          'header',
          'footer',
          'aside',
          '.sidebar',
          '.advertisement',
          '.ads',
          '.ad',
          '[role="complementary"]',
          '[role="banner"]',
          '[role="contentinfo"]',
          '.social-share', 
          '.share-buttons', 
          '.social-media',
          '.cookie-banner', 
          '.gdpr', 
          '#onetrust-banner-sdk',
          '.newsletter-signup', 
          '.subscription-box',
          '.related-posts', 
          '.recommended',
          '.comments', 
          '#comments',
          'noscript',
          'iframe'
        ];
    
        unwantedSelectors.forEach(selector => {
          const elements = doc.querySelectorAll(selector);
          elements.forEach(el => el.remove());
        });
    
        // Remove common attributes that might cause issues
        const allElements = doc.querySelectorAll('*');
        allElements.forEach(el => {
          el.removeAttribute('onclick');
          el.removeAttribute('onload');
          el.removeAttribute('onerror');
        });
      }}

// Initialize the parser
new OffscreenParser();