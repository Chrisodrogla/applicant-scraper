# Web Scraper Pro - Chrome Extension

A powerful Chrome extension for web scraping with interactive capabilities and CSV export functionality.

## Features

- 🎯 **CSS Selector-Based Scraping**: Define custom CSS selectors to extract data from any website
- 🖱️ **Interactive Scraping**: Click, fill forms, scroll, and wait for elements automatically
- 📊 **Data Preview**: View scraped data in real-time within the extension
- 📥 **CSV Export**: Download all scraped data as CSV files
- 🎨 **Modern UI**: Beautiful gradient design with intuitive interface
- 🔍 **Element Highlighting**: Visual selector tool to easily identify elements
- 💾 **Data Persistence**: Data is saved locally and persists across sessions

## Installation

1. **Download or Clone** this repository
2. **Create Icons**: 
   - Create an `icons` folder in the extension directory
   - Add three PNG icon files:
     - `icon16.png` (16x16 pixels)
     - `icon48.png` (48x48 pixels)
     - `icon128.png` (128x128 pixels)
   - You can use any image editing tool or online icon generator
   - Recommended: Use a web scraper icon or data extraction symbol

3. **Load Extension in Chrome**:
   - Open Chrome and navigate to `chrome://extensions/`
   - Enable "Developer mode" (toggle in top right)
   - Click "Load unpacked"
   - Select the extension directory (`applicant-scraper`)

## Usage

### Basic Scraping

1. **Navigate** to the website you want to scrape
2. **Click** the extension icon in your Chrome toolbar
3. **Add Selectors**:
   - Click "Add Selector" button
   - Enter a name (optional) and CSS selector
   - Choose what to extract (text, href, src, etc.)
   - Click "Save Selector"

4. **Start Scraping**:
   - Click "Start Scraping" button
   - The extension will extract data based on your selectors
   - View scraped data in the "Data" tab

5. **Export Data**:
   - Click "Export CSV" to download all scraped data
   - The CSV file will include all records with timestamps and URLs

### Interactive Scraping

1. **Add Interactions** (in the "Interactions" tab):
   - Click "Add Interaction"
   - Choose interaction type:
     - **Click**: Click on an element
     - **Fill**: Fill an input field with text
     - **Scroll**: Scroll the page (down, up, to bottom, to top)
     - **Wait**: Wait for an element to appear
   - Set delay time (in milliseconds)
   - Save the interaction

2. **Execute Interactions**:
   - Interactions will run automatically when you start scraping
   - They execute in order before data extraction

### Element Selector Tool

1. Click "Highlight Elements" button
2. Hover over elements on the page to see them highlighted
3. Click on an element to automatically get its CSS selector
4. The selector will be filled in the "Add Selector" modal

### Quick Actions

Use quick action buttons for manual page control:
- **Scroll Down/Up**: Scroll page incrementally
- **Scroll to Bottom/Top**: Jump to page edges

## File Structure

```
applicant-scraper/
├── manifest.json          # Extension manifest (Manifest V3)
├── background.js          # Service worker for data processing
├── content.js            # Content script for page interaction
├── popup.html            # Extension popup UI
├── popup.css             # Styling for popup
├── popup.js              # Popup functionality
├── icons/                # Extension icons (you need to create)
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md             # This file
```

## Permissions

The extension requires the following permissions:
- **storage**: Save scraped data locally
- **downloads**: Export CSV files
- **activeTab**: Access current tab for scraping
- **scripting**: Inject content scripts

## CSS Selector Examples

- **Text Content**: `.product-title`, `h1`, `#header`
- **Links**: `a.product-link` (use "Href Attribute")
- **Images**: `img.product-image` (use "Src Attribute")
- **Input Values**: `input.search-box` (use "Value Property")
- **Multiple Elements**: `div.product-item` (extracts all matching elements)

## CSV Export Format

The exported CSV includes:
- **URL**: The page URL where data was scraped
- **Timestamp**: When the data was collected
- **Custom Fields**: All fields defined by your selectors

## Tips

1. **Test Selectors**: Use browser DevTools (F12) to test CSS selectors before adding them
2. **Use Unique Selectors**: More specific selectors reduce false matches
3. **Add Delays**: For dynamic content, add "Wait" interactions before scraping
4. **Scroll First**: Use scroll interactions to load lazy-loaded content
5. **Multiple Pages**: Manually navigate between pages and scrape each one

## Troubleshooting

- **No data scraped**: Check if selectors match elements on the page
- **Export not working**: Ensure you have scraped at least one record
- **Highlighting not working**: Refresh the page and try again
- **Interactions not executing**: Check selector syntax and ensure elements exist

## Browser Compatibility

- Chrome 88+ (Manifest V3 support required)
- Edge 88+ (Chromium-based)

## License

This extension is provided as-is for educational and personal use.

## Contributing

Feel free to fork, modify, and improve this extension for your needs!
