(function() {
  'use strict';

  class LinkSelector {
    constructor() {
      this.isSelectionMode = false;
      this.tabId = null;
      this.selectedLinks = new Set();
      this.setupEventListeners();
      this.injectStyles();
      this.checkInitialSelectionState();
    }

    setupEventListeners() {
      var self = this;

      // Listen for custom events from popup
      window.addEventListener('weave-enable-selection', function() {
        self.enableSelectionMode();
      });

      window.addEventListener('weave-disable-selection', function() {
        self.disableSelectionMode();
      });

      // Listen for messages from background script
      if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
          if (request.action === 'toggleSelection') {
            if (request.state) {
              self.enableSelectionMode();
            } else {
              self.disableSelectionMode();
            }
          }
        });
      }

      // Handle click events for link selection
      document.addEventListener('click', function(e) {
        return self.handleLinkClick(e);
      }, true);

      // Handle hover effects
      document.addEventListener('mouseover', function(e) {
        return self.handleMouseOver(e);
      });

      document.addEventListener('mouseout', function(e) {
        return self.handleMouseOut(e);
      });

      // Listen for keyboard shortcuts
      document.addEventListener('keydown', function(e) {
        return self.handleKeyDown(e);
      });
    }

    injectStyles() {
      var styleId = 'weave-link-selector-styles';
      if (document.getElementById(styleId)) return;

      var style = document.createElement('style');
      style.id = styleId;
      style.textContent = [
        '.weave-link-highlight {',
        '  outline: 2px solid #28a745 !important;',
        '  outline-offset: 2px !important;',
        '  background-color: rgba(40, 167, 69, 0.1) !important;',
        '  cursor: pointer !important;',
        '  transition: all 0.2s ease !important;',
        '}',
        '.weave-link-hover {',
        '  outline: 2px solid #007bff !important;',
        '  outline-offset: 2px !important;',
        '  background-color: rgba(0, 123, 255, 0.1) !important;',
        '}',
        '.weave-link-selected {',
        '  outline: 3px solid #28a745 !important;',
        '  outline-offset: 3px !important;',
        '  background-color: rgba(40, 167, 69, 0.2) !important;',
        '  box-shadow: 0 0 0 4px rgba(40, 167, 69, 0.3) !important;',
        '  position: relative;',
        '}',
        '.weave-link-selected::after {',
        '  content: \'✓\';',
        '  position: absolute;',
        '  top: -8px;',
        '  right: -8px;',
        '  background: #28a745;',
        '  color: white;',
        '  border-radius: 50%;',
        '  width: 16px;',
        '  height: 16px;',
        '  display: flex;',
        '  align-items: center;',
        '  justify-content: center;',
        '  font-size: 10px;',
        '  font-weight: bold;',
        '  z-index: 10000;',
        '}',
        '.weave-selection-indicator {',
        '  position: fixed;',
        '  top: 20px;',
        '  right: 20px;',
        '  background: #28a745;',
        '  color: white;',
        '  padding: 8px 16px;',
        '  border-radius: 20px;',
        '  font-size: 14px;',
        '  font-weight: 600;',
        '  z-index: 10000;',
        '  box-shadow: 0 4px 12px rgba(0,0,0,0.15);',
        '  animation: weaveSlideIn 0.3s ease-out;',
        '}',
        '@keyframes weaveSlideIn {',
        '  from { transform: translateX(100%); opacity: 0; }',
        '  to { transform: translateX(0); opacity: 1; }',
        '}',
        '.weave-disabled-link {',
        '  opacity: 0.6 !important;',
        '}'
      ].join('\n');
      document.head.appendChild(style);
    }

    checkInitialSelectionState() {
      var self = this;
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime) {
          chrome.runtime.sendMessage({ action: 'getTabId' }, function(response) {
            if (response && response.tabId) {
              self.tabId = response.tabId;
              chrome.storage.local.get(['activeTabIds'], function(result) {
                const activeTabIds = result.activeTabIds || [];
                if (activeTabIds.includes(self.tabId)) {
                  self.enableSelectionMode();
                }
              });
            }
          });
        }
      } catch (error) {
        console.warn('Could not check initial selection state:', error);
      }
    }

    enableSelectionMode() {
      this.isSelectionMode = true;
      document.body.style.cursor = 'crosshair';
      this.highlightAllLinks();
      this.showSelectionIndicator();
      this.disableLinkClicks();
    }

    disableSelectionMode() {
      this.isSelectionMode = false;
      document.body.style.cursor = 'default';
      this.removeAllHighlights();
      this.hideSelectionIndicator();
      this.enableLinkClicks();
    }

    highlightAllLinks() {
      var links = document.querySelectorAll('a[href]');
      var self = this;
      links.forEach(function(link) {
        if (self.isValidLink(link)) {
          link.classList.add('weave-link-highlight');
        }
      });
    }

    removeAllHighlights() {
      var highlighted = document.querySelectorAll('.weave-link-highlight, .weave-link-hover');
      highlighted.forEach(function(el) {
        el.classList.remove('weave-link-highlight', 'weave-link-hover');
      });
    }

    showSelectionIndicator() {
      this.hideSelectionIndicator(); // Remove existing indicator

      var indicator = document.createElement('div');
      indicator.className = 'weave-selection-indicator';
      indicator.textContent = '🔗 Link Selection Mode Active';
      indicator.id = 'weave-selection-indicator';
      document.body.appendChild(indicator);
    }

    hideSelectionIndicator() {
      var indicator = document.getElementById('weave-selection-indicator');
      if (indicator) {
        indicator.remove();
      }
    }

    disableLinkClicks() {
      var links = document.querySelectorAll('a[href]');
      var self = this;
      links.forEach(function(link) {
        if (self.isValidLink(link)) {
          link.classList.add('weave-disabled-link');
          link.addEventListener('click', self.preventLinkClick, true);
        }
      });
    }

    enableLinkClicks() {
      var links = document.querySelectorAll('a.weave-disabled-link');
      var self = this;
      links.forEach(function(link) {
        link.classList.remove('weave-disabled-link');
        link.removeEventListener('click', self.preventLinkClick, true);
      });
    }

    preventLinkClick = function(e) {
      if (this.isSelectionMode) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    }.bind(this);

    handleLinkClick = function(e) {
      if (!this.isSelectionMode) return;

      var link = e.target.closest('a[href]');
      if (!link || !this.isValidLink(link)) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      this.toggleLinkSelection(link);
    }.bind(this);

    handleMouseOver = function(e) {
      if (!this.isSelectionMode) return;

      var link = e.target.closest('a[href]');
      if (link && this.isValidLink(link) && !this.selectedLinks.has(link)) {
        link.classList.add('weave-link-hover');
      }
    }.bind(this);

    handleMouseOut = function(e) {
      if (!this.isSelectionMode) return;

      var link = e.target.closest('a[href]');
      if (link && this.isValidLink(link)) {
        link.classList.remove('weave-link-hover');
      }
    }.bind(this);

    handleKeyDown = function(e) {
      if (!this.isSelectionMode) return;

      // ESC to exit selection mode
      if (e.key === 'Escape') {
        this.disableSelectionMode();
        if (typeof chrome !== 'undefined' && chrome.storage && this.tabId) {
          chrome.storage.local.get(['activeTabIds'], function(result) {
            let activeTabIds = result.activeTabIds || [];
            activeTabIds = activeTabIds.filter(id => id !== this.tabId);
            chrome.storage.local.set({ activeTabIds: activeTabIds });
          }.bind(this));
        }
      }
    }.bind(this);

    isValidLink(link) {
      var href = link.getAttribute('href');
      if (!href) return false;

      // Skip javascript: and mailto: links
      if (href.startsWith('javascript:') || href.startsWith('mailto:')) return false;

      // Skip empty or hash-only links
      if (href === '#' || href === '') return false;

      // Skip anchor links on the same page
      if (href.startsWith('#')) return false;

      return true;
    }

    toggleLinkSelection(link) {
      var url = new URL(link.href, window.location.href).toString();
      var title = link.textContent.trim() || link.title || '';

      if (this.selectedLinks.has(link)) {
        // Remove from selection
        this.selectedLinks.delete(link);
        link.classList.remove('weave-link-selected');
        this.removeFromQueue(url);
      } else {
        // Add to selection
        this.selectedLinks.add(link);
        link.classList.add('weave-link-selected');
        this.addToQueue(url, title);
      }

      // Update visual feedback
      this.showSelectionIndicator();
    }

    addToQueue(url, title) {
      var self = this;
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime) {
          chrome.runtime.sendMessage({
            action: 'addUrl',
            url: url,
            title: title
          }, function(response) {
            self.showFeedback('✓ Link added to queue');
          });
        }
      } catch (error) {
        console.error('Failed to add URL to queue:', error);
        this.showFeedback('✗ Failed to add link', 'error');
      }
    }

    removeFromQueue(url) {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage) {
          chrome.storage.local.get(['urlQueue'], function(result) {
            var urlQueue = result.urlQueue || [];
            var newQueue = urlQueue.filter(function(item) {
              return item.url !== url;
            });
            chrome.storage.local.set({ urlQueue: newQueue });
          });
        }
      } catch (error) {
        console.error('Failed to remove URL from queue:', error);
      }
    }

    showFeedback(message, type) {
      type = type || 'success';
      var feedback = document.createElement('div');
      feedback.style.cssText = [
        'position: fixed;',
        'bottom: 20px;',
        'right: 20px;',
        'background: ' + (type === 'success' ? '#28a745' : '#dc3545') + ';',
        'color: white;',
        'padding: 8px 16px;',
        'border-radius: 4px;',
        'font-size: 14px;',
        'z-index: 10001;',
        'box-shadow: 0 2px 8px rgba(0,0,0,0.2);',
        'animation: weaveFadeIn 0.3s ease-out;'
      ].join('');
      feedback.textContent = message;

      document.body.appendChild(feedback);

      setTimeout(function() {
        feedback.style.animation = 'weaveFadeOut 0.3s ease-in';
        setTimeout(function() {
          if (feedback.parentNode) {
            feedback.parentNode.removeChild(feedback);
          }
        }, 300);
      }, 2000);
    }
  }

  // Add fade animations to styles
  var fadeStyles = document.createElement('style');
  fadeStyles.textContent = [
    '@keyframes weaveFadeIn {',
    '  from { opacity: 0; transform: translateY(10px); }',
    '  to { opacity: 1; transform: translateY(0); }',
    '}',
    '@keyframes weaveFadeOut {',
    '  from { opacity: 1; transform: translateY(0); }',
    '  to { opacity: 0; transform: translateY(10px); }',
    '}'
  ].join('\n');
  document.head.appendChild(fadeStyles);

  // Initialize the link selector
  new LinkSelector();
})();