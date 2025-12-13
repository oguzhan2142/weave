import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import './popup.css';

const Popup = () => {
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [urlQueue, setUrlQueue] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processedCount, setProcessedCount] = useState(0);

  useEffect(() => {
    loadUrlQueue();
    checkSelectionMode();

    // Listen for progress updates
    const handleProgress = (message) => {
      if (message.action === 'processingProgress') {
        setProcessedCount(message.processed);
      }
    };

    chrome.runtime.onMessage.addListener(handleProgress);

    return () => {
      chrome.runtime.onMessage.removeListener(handleProgress);
    };
  }, []);

  const loadUrlQueue = async () => {
    const result = await chrome.storage.local.get(['urlQueue']);
    setUrlQueue(result.urlQueue || []);
  };

  const checkSelectionMode = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.storage.local.get(['activeTabIds', 'selectionMode']);

    // Migration/Cleanup for old selectionMode
    if (result.selectionMode) {
      await chrome.storage.local.remove(['selectionMode']);
    }

    const activeTabIds = result.activeTabIds || [];
    if (activeTabIds.includes(tab.id)) {
      setIsSelectionMode(true);
    }
  };

  const toggleSelectionMode = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.storage.local.get(['activeTabIds']);
    let activeTabIds = result.activeTabIds || [];

    if (isSelectionMode) {
      // Disable selection mode
      activeTabIds = activeTabIds.filter(id => id !== tab.id);
      await chrome.storage.local.set({ activeTabIds });

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        function: disableSelectionMode
      });
      setIsSelectionMode(false);
    } else {
      // Enable selection mode
      if (!activeTabIds.includes(tab.id)) {
        activeTabIds.push(tab.id);
      }
      await chrome.storage.local.set({ activeTabIds });

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        function: enableSelectionMode
      });
      setIsSelectionMode(true);
    }
  };

  const removeFromQueue = async (url) => {
    const newQueue = urlQueue.filter(item => item.url !== url);
    setUrlQueue(newQueue);
    await chrome.storage.local.set({ urlQueue: newQueue });
  };

  const clearQueue = async () => {
    setUrlQueue([]);
    await chrome.storage.local.set({ urlQueue: [] });
  };

  const processUrls = async (outputFormat) => {
    if (urlQueue.length === 0) return;

    setIsProcessing(true);
    setProcessedCount(0);

    try {
      const results = await chrome.runtime.sendMessage({
        action: 'processUrls',
        urls: urlQueue.map(item => item.url),
        outputFormat
      });

      if (results.success) {
        if (outputFormat === 'markdownString' && results.markdown) {
          await navigator.clipboard.writeText(results.markdown);
          // Optional: Show a toast or feedback here
          alert('Content copied to clipboard!');
        }
        // Clear queue after successful processing
        await clearQueue();
      }
    } catch (error) {
      console.error('Processing failed:', error);
      alert('Processing failed: ' + error.message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="popup-container">
      <header className="popup-header">
        <h1>Weave</h1>
        <p>Multi-Page Reader</p>
      </header>

      <div className="selection-toggle">
        <button
          className={`toggle-button ${isSelectionMode ? 'active' : ''}`}
          onClick={toggleSelectionMode}
        >
          {isSelectionMode ? '🔗 Selection Mode ON' : '🔗 Enable Selection Mode'}
        </button>
      </div>

      <div className="queue-section">
        <div className="queue-header">
          <h3>Selected URLs ({urlQueue.length})</h3>
          {urlQueue.length > 0 && (
            <button className="clear-button" onClick={clearQueue}>
              Clear All
            </button>
          )}
        </div>

        <div className="url-list">
          {urlQueue.map((item, index) => (
            <div key={index} className="url-item">
              <div className="url-info">
                <div className="url-title">{item.title}</div>
                <div className="url-url">{item.url}</div>
              </div>
              <button
                className="remove-button"
                onClick={() => removeFromQueue(item.url)}
              >
                ✕
              </button>
            </div>
          ))}

          {urlQueue.length === 0 && (
            <div className="empty-state">
              <p>No URLs selected</p>
              <p className="hint">Enable selection mode and click links on the page</p>
            </div>
          )}
        </div>
      </div>

      <div className="action-section">
        {urlQueue.length > 0 && !isProcessing && (
          <>
            <button
              className="process-button unified"
              onClick={() => processUrls('unified')}
            >
              📄 Download as Single File
            </button>
            <button
              className="process-button zip"
              onClick={() => processUrls('zip')}
            >
              📦 Download as ZIP
            </button>
            <button
              className="process-button copy"
              onClick={() => processUrls('markdownString')}
            >
              📋 Copy to Clipboard
            </button>
          </>
        )}

        {isProcessing && (
          <div className="processing-state">
            <div className="spinner"></div>
            <p>Processing URLs... ({processedCount}/{urlQueue.length})</p>
          </div>
        )}
      </div>
    </div>
  );
};

// These functions will be injected into content scripts
function enableSelectionMode() {
  if (window.weaveSelectionMode) return;

  window.weaveSelectionMode = true;
  document.body.style.cursor = 'crosshair';

  // Dispatch event to content script
  window.dispatchEvent(new CustomEvent('weave-enable-selection'));
}

function disableSelectionMode() {
  window.weaveSelectionMode = false;
  document.body.style.cursor = 'default';

  // Dispatch event to content script
  window.dispatchEvent(new CustomEvent('weave-disable-selection'));
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<Popup />);