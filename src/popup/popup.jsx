import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import './popup.css';

const Popup = () => {
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [urlQueue, setUrlQueue] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processedCount, setProcessedCount] = useState(0);
  const [copyStatus, setCopyStatus] = useState('');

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
    const result = await chrome.storage.local.get(['selectionMode']);

    if (result.selectionMode && result.selectionMode.tabId === tab.id) {
      setIsSelectionMode(true);
    }
  };

  const turnOffSelectionMode = async () => {
    try {
      // Get the tab ID from storage to ensure we disable it on the right tab
      const result = await chrome.storage.local.get(['selectionMode']);
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

      let tabIdToDisable = null;
      if (result.selectionMode && result.selectionMode.tabId) {
        tabIdToDisable = result.selectionMode.tabId;
      } else if (isSelectionMode && activeTab) {
        tabIdToDisable = activeTab.id;
      }

      if (tabIdToDisable) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tabIdToDisable },
            function: disableSelectionMode
          });
        } catch (error) {
          console.error('Failed to disable selection mode on content script:', error);
        }
      }
    } catch (err) {
      console.error('Error during selection mode cleanup:', err);
    }

    // Always clear storage state and UI
    await chrome.storage.local.remove(['selectionMode']);
    setIsSelectionMode(false);
  };

  const toggleSelectionMode = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (isSelectionMode) {
      await turnOffSelectionMode();
    } else {
      // Enable selection mode
      await chrome.storage.local.set({
        selectionMode: { enabled: true, tabId: tab.id }
      });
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
    setCopyStatus('');

    try {
      const results = await chrome.runtime.sendMessage({
        action: 'processUrls',
        urls: urlQueue.map(item => item.url),
        outputFormat
      });

      if (results.success) {
        if (outputFormat === 'markdownString' && results.markdown) {
          await navigator.clipboard.writeText(results.markdown);
          setCopyStatus('Copied to clipboard!');
          setTimeout(() => setCopyStatus(''), 3000);
        }

        // Clear queue after successful processing
        await clearQueue();

        // Disable selection mode and cleanup
        await turnOffSelectionMode();
      }
    } catch (error) {
      console.error('Processing failed:', error);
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

        {copyStatus && (
          <div className="status-message success">
            {copyStatus}
          </div>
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