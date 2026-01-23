// Popup script for UI interactions
let selectors = [];
let interactions = [];
let isScraping = false;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadSavedData();
  setupEventListeners();
  setupTabs();
  updateDataPreview();
});

// Setup tab switching
function setupTabs() {
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      
      // Remove active class from all tabs and contents
      tabButtons.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));
      
      // Add active class to clicked tab and corresponding content
      btn.classList.add('active');
      document.getElementById(`${targetTab}-tab`).classList.add('active');
    });
  });
}

// Setup event listeners
function setupEventListeners() {
  // Selector buttons
  document.getElementById('add-selector-btn').addEventListener('click', () => {
    openSelectorModal();
  });
  
  document.getElementById('highlight-btn').addEventListener('click', () => {
    toggleHighlighting();
  });

  // Interaction buttons
  document.getElementById('add-interaction-btn').addEventListener('click', () => {
    openInteractionModal();
  });

  // Action buttons
  document.getElementById('start-scraping-btn').addEventListener('click', startScraping);
  document.getElementById('stop-scraping-btn').addEventListener('click', stopScraping);
  document.getElementById('export-csv-btn').addEventListener('click', exportCSV);
  document.getElementById('clear-data-btn').addEventListener('click', clearData);
  document.getElementById('refresh-data-btn').addEventListener('click', updateDataPreview);

  // Quick action buttons
  document.getElementById('scroll-down-btn').addEventListener('click', () => scrollPage('down'));
  document.getElementById('scroll-up-btn').addEventListener('click', () => scrollPage('up'));
  document.getElementById('scroll-bottom-btn').addEventListener('click', () => scrollPage('bottom'));
  document.getElementById('scroll-top-btn').addEventListener('click', () => scrollPage('top'));

  // Modal close buttons
  document.querySelectorAll('.close').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.target.closest('.modal').style.display = 'none';
    });
  });

  // Save selector button
  document.getElementById('save-selector-btn').addEventListener('click', saveSelector);

  // Save interaction button
  document.getElementById('save-interaction-btn').addEventListener('click', saveInteraction);

  // Interaction type change
  document.getElementById('interaction-type').addEventListener('change', (e) => {
    updateInteractionForm(e.target.value);
  });

  // Listen for messages from content script and background
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'elementSelected') {
      document.getElementById('selector-css').value = request.selector;
      updateStatus(`Element selected: ${request.text}`, 'success');
    } else if (request.action === 'scrapingProgress') {
      // Update progress bar
      const progressBar = document.getElementById('progress-bar');
      const progressText = document.getElementById('progress-text');
      const percent = request.percent || 0;
      progressBar.style.width = percent + '%';
      progressText.textContent = `${percent}% - ${request.message || 'Processing...'}`;
    } else if (request.action === 'scrapingComplete') {
      // Enable buttons after successful completion
      enableButtonsAfterScraping();
      updateStatus(`Scraping completed! ${request.recordCount || 0} record(s) scraped.`, 'success');
      updateDataPreview();
    } else if (request.action === 'scrapingStopped') {
      // Enable buttons after stopping
      enableButtonsAfterScraping();
    } else if (request.action === 'exportError') {
      updateStatus('Export failed: ' + (request.message || 'Unknown error'), 'error');
    } else if (request.action === 'downloadCSV') {
      // Fallback download from background script
      const blob = new Blob([request.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = request.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 100);
      updateStatus('CSV exported successfully', 'success');
    }
  });
}

// Load saved data
function loadSavedData() {
  chrome.storage.local.get(['selectors', 'interactions'], (result) => {
    if (result.selectors) {
      selectors = result.selectors;
      renderSelectors();
    }
    if (result.interactions) {
      interactions = result.interactions;
      renderInteractions();
    }
  });
}

// Render selectors
function renderSelectors() {
  const list = document.getElementById('selector-list');
  list.innerHTML = '';
  
  if (selectors.length === 0) {
    list.innerHTML = '<p class="empty-state">No selectors added. Click "Add Selector" to get started.</p>';
    return;
  }

  selectors.forEach((selector, index) => {
    const item = document.createElement('div');
    item.className = 'selector-item';
    item.style.cursor = 'pointer';
    item.innerHTML = `
      <div class="selector-info">
        <div class="selector-name">${selector.name || 'Unnamed'}</div>
        <div class="selector-css">${selector.selector}</div>
        <div style="font-size: 11px; color: #999; margin-top: 4px;">
          Type: ${selector.attribute || selector.property || 'text'}
        </div>
      </div>
      <div>
        <button class="delete-btn" data-index="${index}" style="margin-right: 4px;">Delete</button>
      </div>
    `;
    
    // Make item clickable to edit
    item.addEventListener('click', (e) => {
      if (!e.target.classList.contains('delete-btn')) {
        editSelector(index);
      }
    });
    
    item.querySelector('.delete-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      selectors.splice(index, 1);
      saveSelectors();
      renderSelectors();
    });
    
    list.appendChild(item);
  });
}

// Render interactions
function renderInteractions() {
  const list = document.getElementById('interaction-list');
  list.innerHTML = '';
  
  if (interactions.length === 0) {
    list.innerHTML = '<p class="empty-state">No interactions added. Click "Add Interaction" to get started.</p>';
    return;
  }

  // Sort by order
  const sortedInteractions = [...interactions].sort((a, b) => (a.order || 999) - (b.order || 999));

  sortedInteractions.forEach((interaction, sortedIndex) => {
    const originalIndex = interactions.indexOf(interaction);
    const item = document.createElement('div');
    item.className = 'interaction-item';
    item.style.cursor = 'pointer';
    
    let details = interaction.selector || '';
    if (interaction.type === 'fill') {
      details = `${interaction.selector} = "${interaction.value}"`;
    } else if (interaction.type === 'scroll') {
      details = interaction.direction || 'down';
    } else if (interaction.type === 'wait') {
      details = `Wait for: ${interaction.selector}`;
    }
    
    const loopBadge = interaction.loop ? '<span style="background: #667eea; color: white; padding: 2px 6px; border-radius: 4px; font-size: 10px; margin-left: 8px;">LOOP</span>' : '';
    
    item.innerHTML = `
      <div class="interaction-info">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="background: #667eea; color: white; padding: 2px 8px; border-radius: 4px; font-weight: 600; font-size: 12px;">
            #${interaction.order || (originalIndex + 1)}
          </span>
          <div class="interaction-type">${interaction.type}</div>
          ${loopBadge}
        </div>
        <div class="interaction-details">${details}</div>
      </div>
      <div>
        <button class="delete-btn" data-index="${originalIndex}" style="margin-right: 4px;">Delete</button>
      </div>
    `;
    
    // Make item clickable to edit
    item.addEventListener('click', (e) => {
      if (!e.target.classList.contains('delete-btn')) {
        editInteraction(originalIndex);
      }
    });
    
    item.querySelector('.delete-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      interactions.splice(originalIndex, 1);
      saveInteractions();
      renderInteractions();
    });
    
    list.appendChild(item);
  });
}

// Open selector modal
function openSelectorModal(editIndex = null) {
  const modal = document.getElementById('selector-modal');
  const modalTitle = modal.querySelector('h3');
  modal.style.display = 'block';
  
  if (editIndex !== null && selectors[editIndex]) {
    const selector = selectors[editIndex];
    document.getElementById('selector-name').value = selector.name || '';
    document.getElementById('selector-css').value = selector.selector || '';
    document.getElementById('selector-type').value = selector.attribute || selector.property || 'text';
    modal.dataset.editIndex = editIndex;
    modalTitle.textContent = 'Edit CSS Selector';
  } else {
    document.getElementById('selector-name').value = '';
    document.getElementById('selector-css').value = '';
    document.getElementById('selector-type').value = 'text';
    delete modal.dataset.editIndex;
    modalTitle.textContent = 'Add CSS Selector';
  }
}

// Edit selector
function editSelector(index) {
  openSelectorModal(index);
}

// Open interaction modal
function openInteractionModal(editIndex = null) {
  const modal = document.getElementById('interaction-modal');
  const modalTitle = modal.querySelector('h3');
  modal.style.display = 'block';
  
  if (editIndex !== null && interactions[editIndex]) {
    const interaction = interactions[editIndex];
    document.getElementById('interaction-type').value = interaction.type || 'click';
    document.getElementById('interaction-selector').value = interaction.selector || '';
    document.getElementById('interaction-value').value = interaction.value || '';
    document.getElementById('interaction-direction').value = interaction.direction || 'down';
    document.getElementById('interaction-delay').value = interaction.delay || '1000';
    document.getElementById('interaction-order').value = interaction.order || (editIndex + 1);
    document.getElementById('interaction-loop').checked = interaction.loop || false;
    updateInteractionForm(interaction.type || 'click');
    modal.dataset.editIndex = editIndex;
    modalTitle.textContent = 'Edit Interaction';
  } else {
    document.getElementById('interaction-type').value = 'click';
    document.getElementById('interaction-selector').value = '';
    document.getElementById('interaction-value').value = '';
    document.getElementById('interaction-delay').value = '1000';
    document.getElementById('interaction-order').value = interactions.length + 1;
    document.getElementById('interaction-loop').checked = false;
    updateInteractionForm('click');
    delete modal.dataset.editIndex;
    modalTitle.textContent = 'Add Interaction';
  }
}

// Edit interaction
function editInteraction(index) {
  openInteractionModal(index);
}

// Update interaction form based on type
function updateInteractionForm(type) {
  const selectorGroup = document.getElementById('interaction-selector-group');
  const valueGroup = document.getElementById('interaction-value-group');
  const directionGroup = document.getElementById('interaction-direction-group');
  
  selectorGroup.style.display = type === 'scroll' ? 'none' : 'block';
  valueGroup.style.display = type === 'fill' ? 'block' : 'none';
  directionGroup.style.display = type === 'scroll' ? 'block' : 'none';
}

// Save selector
function saveSelector() {
  const modal = document.getElementById('selector-modal');
  const editIndex = modal.dataset.editIndex;
  const name = document.getElementById('selector-name').value.trim();
  const selector = document.getElementById('selector-css').value.trim();
  const type = document.getElementById('selector-type').value;
  
  if (!selector) {
    updateStatus('Please enter a CSS selector', 'error');
    return;
  }
  
  const selectorObj = {
    name: name || undefined,
    selector: selector,
    attribute: type !== 'text' && type !== 'value' ? type : undefined,
    property: type === 'value' ? 'value' : undefined
  };
  
  if (editIndex !== undefined) {
    // Edit existing
    selectors[editIndex] = selectorObj;
    updateStatus('Selector updated successfully', 'success');
  } else {
    // Add new
    selectors.push(selectorObj);
    updateStatus('Selector added successfully', 'success');
  }
  
  saveSelectors();
  renderSelectors();
  modal.style.display = 'none';
  delete modal.dataset.editIndex;
}

// Save interaction
function saveInteraction() {
  const modal = document.getElementById('interaction-modal');
  const editIndex = modal.dataset.editIndex;
  const type = document.getElementById('interaction-type').value;
  const selector = document.getElementById('interaction-selector').value.trim();
  const value = document.getElementById('interaction-value').value.trim();
  const direction = document.getElementById('interaction-direction').value;
  const delay = parseInt(document.getElementById('interaction-delay').value) || 1000;
  const order = parseInt(document.getElementById('interaction-order').value) || (interactions.length + 1);
  const loop = document.getElementById('interaction-loop').checked;
  
  if (type !== 'scroll' && !selector) {
    updateStatus('Please enter a CSS selector', 'error');
    return;
  }
  
  const interaction = {
    type: type,
    delay: delay,
    order: order,
    loop: loop
  };
  
  if (type === 'fill') {
    if (!value) {
      updateStatus('Please enter a value to fill', 'error');
      return;
    }
    interaction.selector = selector;
    interaction.value = value;
  } else if (type === 'scroll') {
    interaction.direction = direction;
  } else {
    interaction.selector = selector;
  }
  
  if (editIndex !== undefined) {
    // Edit existing
    interactions[editIndex] = interaction;
    updateStatus('Interaction updated successfully', 'success');
  } else {
    // Add new
    interactions.push(interaction);
    updateStatus('Interaction added successfully', 'success');
  }
  
  saveInteractions();
  renderInteractions();
  modal.style.display = 'none';
  delete modal.dataset.editIndex;
}

// Save selectors to storage
function saveSelectors() {
  chrome.storage.local.set({ selectors: selectors });
}

// Save interactions to storage
function saveInteractions() {
  chrome.storage.local.set({ interactions: interactions });
}

// Toggle highlighting
function toggleHighlighting() {
  const btn = document.getElementById('highlight-btn');
  const isActive = btn.classList.contains('active');
  
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: 'highlightElements',
      enable: !isActive
    });
  });
  
  if (isActive) {
    btn.classList.remove('active');
    btn.style.background = '#6c757d';
  } else {
    btn.classList.add('active');
    btn.style.background = '#28a745';
  }
}

// Start scraping
function startScraping() {
  if (selectors.length === 0) {
    updateStatus('Please add at least one selector', 'error');
    return;
  }
  
  isScraping = true;
  document.getElementById('start-scraping-btn').disabled = true;
  document.getElementById('stop-scraping-btn').disabled = false;
  document.getElementById('export-csv-btn').disabled = true;
  document.getElementById('clear-data-btn').disabled = true;
  
  // Show progress bar
  const progressContainer = document.getElementById('progress-container');
  const progressBar = document.getElementById('progress-bar');
  const progressText = document.getElementById('progress-text');
  progressContainer.style.display = 'block';
  progressBar.style.width = '0%';
  progressText.textContent = '0% - Starting...';
  
  updateStatus('Scraping started...', 'success');
  
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: 'startScraping',
      selectors: selectors,
      interactions: interactions
    });
  });
}

// Stop scraping
function stopScraping() {
  isScraping = false;
  document.getElementById('start-scraping-btn').disabled = false;
  document.getElementById('stop-scraping-btn').disabled = true;
  document.getElementById('export-csv-btn').disabled = false;
  document.getElementById('clear-data-btn').disabled = false;
  
  // Hide progress bar
  document.getElementById('progress-container').style.display = 'none';
  updateStatus('Scraping stopped', 'warning');
  
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: 'stopScraping'
    });
  });
}

// Enable buttons after scraping completes
function enableButtonsAfterScraping() {
  isScraping = false;
  document.getElementById('start-scraping-btn').disabled = false;
  document.getElementById('stop-scraping-btn').disabled = true;
  document.getElementById('export-csv-btn').disabled = false;
  document.getElementById('clear-data-btn').disabled = false;
  
  // Hide progress bar
  const progressContainer = document.getElementById('progress-container');
  progressContainer.style.display = 'none';
}

// Export CSV
function exportCSV() {
  // First try to get data and export via background script
  chrome.runtime.sendMessage({ action: 'exportCSV' }, (response) => {
    if (chrome.runtime.lastError) {
      // Fallback: download directly from popup
      downloadCSVDirectly();
    } else {
      updateStatus('CSV export started', 'success');
      setTimeout(updateDataPreview, 1000);
    }
  });
}

// Fallback CSV download method (runs in popup context)
function downloadCSVDirectly() {
  chrome.runtime.sendMessage({ action: 'getData' }, (response) => {
    if (chrome.runtime.lastError || !response || !response.data) {
      updateStatus('Export failed: No data available', 'error');
      return;
    }
    
    const data = response.data || [];
    if (data.length === 0) {
      updateStatus('No data to export', 'error');
      return;
    }
    
    // Convert to CSV
    const csv = convertToCSV(data);
    
    // Create blob and download
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    const filename = `scraped-data-${timestamp}.csv`;
    
    // Create download link
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    // Clean up
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 100);
    
    updateStatus('CSV exported successfully', 'success');
  });
}

// Convert data to CSV format (for fallback method)
function convertToCSV(data) {
  if (data.length === 0) return '';
  
  // Get all unique keys from all objects (excluding internal keys)
  const allKeys = new Set();
  data.forEach(item => {
    Object.keys(item).forEach(key => {
      if (!key.startsWith('_')) {
        allKeys.add(key);
      }
    });
  });
  
  const headers = ['URL', 'Timestamp', ...Array.from(allKeys)];
  
  // Process each scraped record
  const rows = [];
  data.forEach(item => {
    // Check if any field is an array - if so, we need to expand into multiple rows
    const arrayFields = {};
    const scalarFields = {};
    let maxArrayLength = 0;
    
    Array.from(allKeys).forEach(key => {
      const value = item[key];
      if (Array.isArray(value)) {
        arrayFields[key] = value;
        maxArrayLength = Math.max(maxArrayLength, value.length);
      } else {
        scalarFields[key] = value;
      }
    });
    
    // If we have arrays, create one row per array index
    if (maxArrayLength > 0) {
      for (let i = 0; i < maxArrayLength; i++) {
        const row = [
          escapeCSVValue(item._url || ''),
          escapeCSVValue(item._timestamp || ''),
          ...Array.from(allKeys).map(key => {
            if (arrayFields[key]) {
              // Get value at index i, or empty string if index doesn't exist
              return escapeCSVValue(arrayFields[key][i] || '');
            } else {
              // Scalar value - repeat for each row
              return escapeCSVValue(scalarFields[key] || '');
            }
          })
        ];
        rows.push(row.join(','));
      }
    } else {
      // No arrays - single row
      const row = [
        escapeCSVValue(item._url || ''),
        escapeCSVValue(item._timestamp || ''),
        ...Array.from(allKeys).map(key => {
          return escapeCSVValue(item[key] || '');
        })
      ];
      rows.push(row.join(','));
    }
  });
  
  return [headers.join(','), ...rows].join('\n');
}

// Helper function to properly escape CSV values
function escapeCSVValue(value) {
  if (value === null || value === undefined) {
    return '';
  }
  
  const stringValue = String(value);
  // Escape quotes by doubling them
  const escaped = stringValue.replace(/"/g, '""');
  
  // Wrap in quotes if contains comma, newline, or quote
  if (stringValue.includes(',') || stringValue.includes('\n') || stringValue.includes('\r') || stringValue.includes('"')) {
    return `"${escaped}"`;
  }
  
  return stringValue;
}

// Clear data
function clearData() {
  if (confirm('Are you sure you want to clear all scraped data?')) {
    chrome.runtime.sendMessage({ action: 'clearData' }, (response) => {
      updateStatus('Data cleared', 'success');
      updateDataPreview();
    });
  }
}

// Scroll page
function scrollPage(direction) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: 'scrollPage',
      direction: direction
    });
  });
  updateStatus(`Scrolled ${direction}`, 'success');
}

// Update data preview
function updateDataPreview() {
  chrome.runtime.sendMessage({ action: 'getData' }, (response) => {
    const data = response.data || [];
    const preview = document.getElementById('data-preview');
    const count = document.getElementById('data-count');
    
    count.textContent = data.length;
    
    if (data.length === 0) {
      preview.innerHTML = '<p class="empty-state">No data scraped yet. Start scraping to see data here.</p>';
      return;
    }
    
    preview.innerHTML = '';
    data.slice(-10).reverse().forEach((record, index) => {
      const recordDiv = document.createElement('div');
      recordDiv.className = 'data-record';
      
      const header = document.createElement('div');
      header.className = 'data-record-header';
      header.textContent = `Record ${data.length - index} - ${new Date(record._timestamp).toLocaleString()}`;
      
      const content = document.createElement('div');
      content.className = 'data-record-content';
      
      Object.keys(record).forEach(key => {
        if (!key.startsWith('_')) {
          const value = Array.isArray(record[key]) 
            ? record[key].join(', ') 
            : record[key];
          content.innerHTML += `<strong>${key}:</strong> ${value}<br>`;
        }
      });
      
      recordDiv.appendChild(header);
      recordDiv.appendChild(content);
      preview.appendChild(recordDiv);
    });
  });
}

// Update status bar
function updateStatus(message, type = 'success') {
  const statusBar = document.getElementById('status-bar');
  const statusText = statusBar.querySelector('.status-text');
  
  statusText.textContent = message;
  statusText.className = `status-text ${type}`;
  
  setTimeout(() => {
    statusText.textContent = 'Ready';
    statusText.className = 'status-text';
  }, 3000);
}

// Close modal when clicking outside
window.addEventListener('click', (e) => {
  const modals = document.querySelectorAll('.modal');
  modals.forEach(modal => {
    if (e.target === modal) {
      modal.style.display = 'none';
    }
  });
});
