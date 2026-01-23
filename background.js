// Background service worker for data processing and CSV export
let allScrapedData = [];

// Listen for scraped data from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'dataScraped') {
    allScrapedData.push(request.data);
    // Store in chrome.storage
    chrome.storage.local.get(['scrapedData'], (result) => {
      const existingData = result.scrapedData || [];
      existingData.push(request.data);
      chrome.storage.local.set({ scrapedData: existingData });
    });
  } else if (request.action === 'clearData') {
    allScrapedData = [];
    chrome.storage.local.set({ scrapedData: [] });
    sendResponse({ success: true });
  } else if (request.action === 'exportCSV') {
    exportToCSV();
    sendResponse({ success: true });
  } else if (request.action === 'getData') {
    chrome.storage.local.get(['scrapedData'], (result) => {
      sendResponse({ data: result.scrapedData || [] });
    });
    return true; // Keep channel open for async response
  }
  return true;
});

// Export data to CSV
async function exportToCSV() {
  try {
    const result = await chrome.storage.local.get(['scrapedData']);
    const data = result.scrapedData || [];
    
    if (data.length === 0) {
      // Send error message to popup if it's open
      chrome.runtime.sendMessage({
        action: 'exportError',
        message: 'No data to export'
      }).catch(() => {}); // Ignore if no listener
      return;
    }
    
    // Convert to CSV
    const csv = convertToCSV(data);
    
    // Create data URL (works better in service workers than blob URLs)
    const csvDataUrl = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    const filename = `scraped-data-${timestamp}.csv`;
    
    // Use chrome.downloads API
    chrome.downloads.download({
      url: csvDataUrl,
      filename: filename,
      saveAs: true
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error('Download error:', chrome.runtime.lastError);
        // Try alternative method - send CSV to popup for download
        chrome.runtime.sendMessage({
          action: 'downloadCSV',
          csv: csv,
          filename: filename
        }).catch(() => {});
      } else {
        console.log('CSV export started, download ID:', downloadId);
      }
    });
  } catch (error) {
    console.error('Export error:', error);
    chrome.runtime.sendMessage({
      action: 'exportError',
      message: error.message
    }).catch(() => {});
  }
}

// Convert data array to CSV format
function convertToCSV(data) {
  if (data.length === 0) return '';
  
  // Get all unique keys from all objects
  const allKeys = new Set();
  data.forEach(item => {
    Object.keys(item).forEach(key => {
      if (!key.startsWith('_')) {
        allKeys.add(key);
      }
    });
  });
  
  const headers = ['URL', 'Timestamp', ...Array.from(allKeys)];
  
  // Create CSV rows
  const rows = data.map(item => {
    const row = [
      item._url || '',
      item._timestamp || '',
      ...Array.from(allKeys).map(key => {
        const value = item[key];
        if (Array.isArray(value)) {
          return value.join('; ');
        }
        // Escape quotes and wrap in quotes if contains comma, newline, or quote
        const stringValue = String(value || '').replace(/"/g, '""');
        if (stringValue.includes(',') || stringValue.includes('\n') || stringValue.includes('"')) {
          return `"${stringValue}"`;
        }
        return stringValue;
      })
    ];
    return row.join(',');
  });
  
  return [headers.join(','), ...rows].join('\n');
}

// Listen for download completion
chrome.downloads.onChanged.addListener((downloadDelta) => {
  if (downloadDelta.state && downloadDelta.state.current === 'complete') {
    console.log('CSV export completed');
  }
});
