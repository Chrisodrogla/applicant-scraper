// Content script for web scraping and interaction
let isScrapingActive = false;
let scrapedData = [];
let highlightElements = false;

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'startScraping') {
    startScraping(request.selectors, request.interactions);
    sendResponse({ success: true });
  } else if (request.action === 'stopScraping') {
    stopScraping();
    sendResponse({ success: true });
  } else if (request.action === 'highlightElements') {
    highlightElements = request.enable;
    toggleHighlighting();
    sendResponse({ success: true });
  } else if (request.action === 'clickElement') {
    clickElement(request.selector);
    sendResponse({ success: true });
  } else if (request.action === 'fillInput') {
    fillInput(request.selector, request.value);
    sendResponse({ success: true });
  } else if (request.action === 'scrollPage') {
    scrollPage(request.direction);
    sendResponse({ success: true });
  } else if (request.action === 'waitForElement') {
    waitForElement(request.selector, request.timeout).then(exists => {
      sendResponse({ success: true, exists });
    });
    return true; // Keep channel open for async response
  }
  return true;
});

// Start scraping with given selectors
async function startScraping(selectors, interactions = []) {
  isScrapingActive = true;
  scrapedData = [];
  
  // Sort interactions by order
  const sortedInteractions = [...interactions].sort((a, b) => (a.order || 999) - (b.order || 999));
  
  // Send initial progress
  sendProgress(0, 'Starting...');
  
  // Execute interactions in order
  for (let i = 0; i < sortedInteractions.length; i++) {
    if (!isScrapingActive) break;
    
    const interaction = sortedInteractions[i];
    
    if (interaction.loop) {
      // Loop interaction: scrape repeatedly until selector doesn't exist
      await executeLoopInteraction(interaction, selectors, i + 1, sortedInteractions.length);
    } else {
      // Normal interaction: execute once
      await executeSingleInteraction(interaction);
      sendProgress(Math.round(((i + 1) / sortedInteractions.length) * 90), `Processing interaction ${i + 1}...`);
    }
  }
  
  // If no interactions or after all interactions, scrape data once (if not already scraped in loop)
  // Check if any interaction was a loop - if so, data was already scraped
  const hasLoopInteraction = sortedInteractions.some(i => i.loop);
  if (!hasLoopInteraction) {
    scrapeData(selectors);
  }
  
  // Send completion
  sendProgress(100, 'Scraping completed!');
  chrome.runtime.sendMessage({
    action: 'scrapingComplete',
    recordCount: scrapedData.length
  });
}

// Execute a looped interaction (scrape until selector doesn't exist)
async function executeLoopInteraction(interaction, selectors, currentIndex, totalInteractions) {
  let loopCount = 0;
  const maxLoops = 1000; // Safety limit
  
  // For scroll type, loop doesn't make sense - convert to normal interaction
  if (interaction.type === 'scroll') {
    console.warn('Scroll type cannot be looped. Executing once.');
    await executeSingleInteraction(interaction);
    scrapeData(selectors);
    return;
  }
  
  // Need selector for click, fill, or wait types
  if (!interaction.selector) {
    console.warn('Loop interaction requires a selector');
    return;
  }
  
  while (isScrapingActive && loopCount < maxLoops) {
    // First, scrape current page data
    scrapeData(selectors);
    
    // Check if the interaction selector still exists
    const element = document.querySelector(interaction.selector);
    const selectorExists = element !== null;
    
    // If selector doesn't exist, break the loop
    if (!selectorExists) {
      sendProgress(Math.round((currentIndex / totalInteractions) * 90), `Loop completed after ${loopCount} page(s)`);
      break;
    }
    
    // Execute the interaction
    await executeSingleInteraction(interaction);
    
    // Wait a bit for page to update
    await sleep(interaction.delay || 1000);
    
    loopCount++;
    sendProgress(
      Math.round((currentIndex / totalInteractions) * 90),
      `Loop iteration ${loopCount} - Scraping page...`
    );
  }
  
  if (loopCount >= maxLoops) {
    console.warn('Loop interaction reached maximum iterations');
    sendProgress(Math.round((currentIndex / totalInteractions) * 90), `Loop stopped at maximum iterations (${maxLoops})`);
  }
}

// Execute a single interaction
async function executeSingleInteraction(interaction) {
  switch (interaction.type) {
    case 'click':
      await clickElement(interaction.selector);
      await sleep(interaction.delay || 1000);
      break;
    case 'fill':
      await fillInput(interaction.selector, interaction.value);
      await sleep(interaction.delay || 500);
      break;
    case 'scroll':
      await scrollPage(interaction.direction || 'down');
      await sleep(interaction.delay || 1000);
      break;
    case 'wait':
      await waitForElement(interaction.selector, interaction.timeout || 5000);
      break;
  }
}

// Send progress update
function sendProgress(percent, message) {
  chrome.runtime.sendMessage({
    action: 'scrapingProgress',
    percent: percent,
    message: message
  });
}

// This function is no longer used but kept for compatibility
// Interactions are now handled in startScraping directly

// Scrape data using CSS selectors
function scrapeData(selectors, progressCallback) {
  if (!isScrapingActive) return;
  
  const data = {};
  const timestamp = new Date().toISOString();
  
  selectors.forEach(selector => {
    try {
      const elements = document.querySelectorAll(selector.selector);
      const values = Array.from(elements).map(el => {
        let value = '';
        
        if (selector.attribute) {
          value = el.getAttribute(selector.attribute) || '';
        } else if (selector.property) {
          value = el[selector.property] || '';
        } else {
          value = el.textContent.trim();
        }
        
        return value;
      });
      
      data[selector.name || selector.selector] = values.length === 1 ? values[0] : values;
    } catch (error) {
      console.error(`Error scraping selector ${selector.selector}:`, error);
      data[selector.name || selector.selector] = '';
    }
    if (progressCallback) progressCallback();
  });
  
  data._timestamp = timestamp;
  data._url = window.location.href;
  scrapedData.push(data);
  
  // Send scraped data to background script
  chrome.runtime.sendMessage({
    action: 'dataScraped',
    data: data
  });
}

// Stop scraping
function stopScraping() {
  isScrapingActive = false;
  removeHighlighting();
  chrome.runtime.sendMessage({
    action: 'scrapingStopped'
  });
}

// Click an element
async function clickElement(selector) {
  try {
    const element = document.querySelector(selector);
    if (element) {
      element.click();
      return true;
    }
  } catch (error) {
    console.error(`Error clicking element ${selector}:`, error);
  }
  return false;
}

// Fill an input field
async function fillInput(selector, value) {
  try {
    const element = document.querySelector(selector);
    if (element) {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
  } catch (error) {
    console.error(`Error filling input ${selector}:`, error);
  }
  return false;
}

// Scroll the page
async function scrollPage(direction = 'down') {
  const scrollAmount = 500;
  if (direction === 'down') {
    window.scrollBy(0, scrollAmount);
  } else if (direction === 'up') {
    window.scrollBy(0, -scrollAmount);
  } else if (direction === 'bottom') {
    window.scrollTo(0, document.body.scrollHeight);
  } else if (direction === 'top') {
    window.scrollTo(0, 0);
  }
}

// Wait for an element to appear
function waitForElement(selector, timeout = 5000) {
  return new Promise((resolve) => {
    const element = document.querySelector(selector);
    if (element) {
      resolve(true);
      return;
    }
    
    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector);
      if (element) {
        observer.disconnect();
        resolve(true);
      }
    });
    
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
    
    setTimeout(() => {
      observer.disconnect();
      resolve(false);
    }, timeout);
  });
}

// Toggle element highlighting
function toggleHighlighting() {
  if (highlightElements) {
    addHighlighting();
  } else {
    removeHighlighting();
  }
}

// Add highlighting to elements
function addHighlighting() {
  const style = document.createElement('style');
  style.id = 'scraper-highlight-style';
  style.textContent = `
    .scraper-highlight {
      outline: 3px solid #4CAF50 !important;
      background-color: rgba(76, 175, 80, 0.1) !important;
      cursor: pointer !important;
    }
  `;
  document.head.appendChild(style);
  
  document.addEventListener('mouseover', handleMouseOver);
  document.addEventListener('mouseout', handleMouseOut);
  document.addEventListener('click', handleElementClick, true);
}

// Remove highlighting
function removeHighlighting() {
  const style = document.getElementById('scraper-highlight-style');
  if (style) {
    style.remove();
  }
  
  document.removeEventListener('mouseover', handleMouseOver);
  document.removeEventListener('mouseout', handleMouseOut);
  document.removeEventListener('click', handleElementClick, true);
  
  document.querySelectorAll('.scraper-highlight').forEach(el => {
    el.classList.remove('scraper-highlight');
  });
}

let hoveredElement = null;

function handleMouseOver(e) {
  if (e.target !== document.body && e.target !== document.documentElement) {
    hoveredElement = e.target;
    e.target.classList.add('scraper-highlight');
  }
}

function handleMouseOut(e) {
  if (e.target.classList.contains('scraper-highlight')) {
    e.target.classList.remove('scraper-highlight');
  }
}

function handleElementClick(e) {
  e.preventDefault();
  e.stopPropagation();
  
  if (hoveredElement) {
    const selector = generateSelector(hoveredElement);
    chrome.runtime.sendMessage({
      action: 'elementSelected',
      selector: selector,
      text: hoveredElement.textContent.trim().substring(0, 50)
    });
  }
}

// Generate CSS selector for an element
function generateSelector(element) {
  if (element.id) {
    return `#${element.id}`;
  }
  
  if (element.className) {
    const classes = element.className.split(' ').filter(c => c).join('.');
    if (classes) {
      const tag = element.tagName.toLowerCase();
      return `${tag}.${classes}`;
    }
  }
  
  const tag = element.tagName.toLowerCase();
  const parent = element.parentElement;
  
  if (parent) {
    const siblings = Array.from(parent.children);
    const index = siblings.indexOf(element) + 1;
    return `${tag}:nth-child(${index})`;
  }
  
  return tag;
}

// Utility function for delays
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
