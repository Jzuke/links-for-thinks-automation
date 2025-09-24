const Parser = require('rss-parser');
const { Client } = require('@notionhq/client');

const parser = new Parser();

// Initialize Notion client
const notion = new Client({
  auth: process.env.NOTION_TOKEN,
});

const DATABASE_ID = process.env.NOTION_DATABASE_ID;

// RSS feeds to monitor
const RSS_FEEDS = [
  { url: 'https://uxdesign.cc/feed', source: 'UX Collective' },
  { url: 'https://www.nngroup.com/feed/', source: 'Nielsen Norman Group' },
  { url: 'https://www.smashingmagazine.com/feed/', source: 'Smashing Magazine' },
  { url: 'https://css-tricks.com/feed/', source: 'CSS-Tricks' },
  { url: 'https://www.figma.com/blog/rss/', source: 'Figma Blog' },
  { url: 'https://sidebar.io/rss', source: 'Sidebar' },
];

async function syncRSSFeeds() {
  console.log('Starting RSS sync...');
  console.log('Database ID:', DATABASE_ID ? 'Set' : 'Missing');
  console.log('Notion Token:', process.env.NOTION_TOKEN ? 'Set' : 'Missing');
  
  for (const feed of RSS_FEEDS) {
    try {
      console.log(`Processing ${feed.source}...`);
      const parsedFeed = await parser.parseURL(feed.url);
      
      // Get recent items (last 5 to avoid overwhelming)
      const recentItems = parsedFeed.items.slice(0, 5);
      
      for (const item of recentItems) {
        await addToNotion(item, feed.source);
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      
      console.log(`✅ Processed ${recentItems.length} items from ${feed.source}`);
      
    } catch (error) {
      console.error(`❌ Error processing ${feed.source}:`, error.message);
    }
  }
  
  console.log('RSS sync completed!');
}

async function addToNotion(item, source) {
  try {
    // Sanitize title
    const title = item.title ? item.title.substring(0, 100).trim() : 'No title';
    
    // Validate URL
    if (!item.link || !item.link.startsWith('http')) {
      console.log(`⏭️  Invalid URL for: ${title}`);
      return;
    }

    console.log(`Attempting to add: ${title}`);

    // Check if item already exists (by URL) - SIMPLIFIED VERSION
    let existing;
    try {
      existing = await notion.databases.query({
        database_id: DATABASE_ID,
        filter: {
          property: 'URL',
          url: {
            equals: item.link,
          },
        },
      });
    } catch (queryError) {
      console.log(`⚠️  Could not check for duplicates: ${queryError.message}`);
      console.log('Proceeding to add item...');
      existing = { results: [] }; // Continue without duplicate check
    }
    
    if (existing.results.length > 0) {
      console.log(`⏭️  Item already exists: ${title}`);
      return;
    }
    
    // Parse date safely
    let publishDate;
    try {
      publishDate = item.pubDate ? new Date(item.pubDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    } catch (dateError) {
      publishDate = new Date().toISOString().split('T')[0];
    }
    
    // Create new database entry
    const response = await notion.pages.create({
      parent: {
        database_id: DATABASE_ID,
      },
      properties: {
        'Title': {
          title: [
            {
              text: {
                content: title,
              },
            },
          ],
        },
        'URL': {
          url: item.link,
        },
        'Source': {
          rich_text: [
            {
              text: {
                content: source,
              },
            },
          ],
        },
        'Date Published': {
          date: {
            start: publishDate,
          },
        },
        'Status': {
          select: {
            name: 'New',
          },
        },
      },
    });
    
    console.log(`✅ Added: ${title}`);
    
  } catch (error) {
    console.error(`❌ Error adding item "${item.title}":`, error.message);
    if (error.code) {
      console.error(`Error code: ${error.code}`);
    }
    if (error.status) {
      console.error(`HTTP status: ${error.status}`);
    }
  }
}

// Run the sync
syncRSSFeeds().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
