// Content script for web scraping and interaction
let isScrapingActive = false;
let scrapedData = [];
let highlightElements = false;

// Persisted job key so looping can survive full page navigations (URL changes)
const ACTIVE_JOB_KEY = 'activeScrapeJob';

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
// If a loop interaction causes URL navigation, this job will resume automatically on the next page load.
async function startScraping(selectors, interactions = []) {
  isScrapingActive = true;
  scrapedData = [];

  const job = {
    running: true,
    selectors: selectors || [],
    interactions: interactions || [],
    currentIndex: 0, // index into *sorted* interactions
    pagesScraped: 0,
    maxLoops: 1000, // safety cap for looped pagination
    startedAt: Date.now(),
    didLoop: (interactions || []).some(i => i && i.loop),
  };

  await setActiveJob(job);
  await runActiveJob();
}

// Auto-resume on page load if a job is active (this is what makes looping work across URL changes)
(async function autoResumeIfNeeded() {
  const job = await getActiveJob();
  if (job && job.running) {
    isScrapingActive = true;
    await runActiveJob();
  }
})();

async function runActiveJob() {
  const job = await getActiveJob();
  if (!job || !job.running) return;

  const selectors = job.selectors || [];
  const interactions = job.interactions || [];
  const sorted = [...interactions].sort((a, b) => (a.order || 999) - (b.order || 999));

  // Progress base: 0–90 while working, 100 on completion
  sendProgress(0, `Running... pages scraped: ${job.pagesScraped || 0}`);

  // Run from currentIndex to end
  for (let i = job.currentIndex || 0; i < sorted.length; i++) {
    if (!isScrapingActive) return;

    const interaction = sorted[i];

    // Persist pointer before doing anything that might navigate
    job.currentIndex = i;
    await setActiveJob(job);

    if (interaction && interaction.loop) {
      const finishedLoop = await runLoopStep(interaction, selectors, job, i, sorted.length);
      if (!finishedLoop) {
        // We likely navigated away; the next page load will resume.
        return;
      }
      // Loop finished (selector disappeared). Continue to next interaction.
      continue;
    }

    await executeSingleInteraction(interaction);
    job.currentIndex = i + 1;
    await setActiveJob(job);

    if (sorted.length > 0) {
      sendProgress(Math.round(((i + 1) / sorted.length) * 90), `Processing interaction ${i + 1}/${sorted.length}...`);
    }
  }

  // If there was no loop interaction, scrape once at the end (original behavior)
  if (!job.didLoop) {
    scrapeData(selectors);
  }

  // Mark complete + clear job
  job.running = false;
  await clearActiveJob();

  sendProgress(100, 'Scraping completed!');
  chrome.runtime.sendMessage({
    action: 'scrapingComplete',
    recordCount: job.pagesScraped || 0,
  });
}

// Returns true if the loop finished (selector disappeared), false if we likely navigated and should resume on next load.
async function runLoopStep(interaction, selectors, job, currentIndex, totalInteractions) {
  // Loop requires a selector; scroll loop isn’t supported.
  if (!interaction || interaction.type === 'scroll' || !interaction.selector) {
    console.warn('Loop interaction requires a selector and cannot be scroll.');
    return true;
  }

  // Safety cap
  if ((job.pagesScraped || 0) >= (job.maxLoops || 1000)) {
    sendProgress(Math.round(((currentIndex + 1) / Math.max(1, totalInteractions)) * 90), `Loop stopped at max pages (${job.maxLoops})`);
    // Force exit loop: advance to next interaction
    job.currentIndex = currentIndex + 1;
    await setActiveJob(job);
    return true;
  }

  // Scrape current page first
  scrapeData(selectors);
  job.pagesScraped = (job.pagesScraped || 0) + 1;
  await setActiveJob(job);

  // If selector doesn't exist, loop is done — move on
  const exists = document.querySelector(interaction.selector) !== null;
  if (!exists) {
    sendProgress(Math.round(((currentIndex + 1) / Math.max(1, totalInteractions)) * 90), `Loop done. pages scraped: ${job.pagesScraped}`);
    job.currentIndex = currentIndex + 1;
    await setActiveJob(job);
    return true;
  }

  // Persist state BEFORE executing (click may navigate and kill this script)
  sendProgress(Math.round(((currentIndex + 1) / Math.max(1, totalInteractions)) * 90), `Looping... pages scraped: ${job.pagesScraped}`);
  await setActiveJob(job);

  await executeSingleInteraction(interaction);

  // If this is an SPA and didn't navigate, keep looping in the same page.
  // If it navigated, this code might never run; that's fine — resume will happen on next load.
  const delay = interaction.delay || 1000;
  await sleep(delay);

  // If URL changed without a full reload (some SPAs do this), stop recursion and let the next tick resume naturally.
  // In normal navigation, this script would be torn down anyway.
  return await runLoopStep(interaction, selectors, job, currentIndex, totalInteractions);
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
  clearActiveJob();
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

function getActiveJob() {
  return new Promise((resolve) => {
    chrome.storage.local.get([ACTIVE_JOB_KEY], (result) => {
      resolve(result[ACTIVE_JOB_KEY] || null);
    });
  });
}

function setActiveJob(job) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [ACTIVE_JOB_KEY]: job }, () => resolve());
  });
}

function clearActiveJob() {
  return new Promise((resolve) => {
    chrome.storage.local.remove([ACTIVE_JOB_KEY], () => resolve());
  });
}
