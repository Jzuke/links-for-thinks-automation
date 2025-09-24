const Parser = require('rss-parser');
const { Client } = require('@notionhq/client');

const parser = new Parser({
  customFields: {
    item: ['description', 'content', 'summary']
  }
});

const notion = new Client({
  auth: process.env.NOTION_TOKEN,
});

const DATABASE_ID = process.env.NOTION_DATABASE_ID;

// RSS feeds with correct URLs
const RSS_FEEDS = [
  { url: 'https://uxdesign.cc/feed', source: 'UX Collective' },
  { url: 'https://www.nngroup.com/feed/', source: 'Nielsen Norman Group' },
  { url: 'https://www.smashingmagazine.com/feed/', source: 'Smashing Magazine' },
  { url: 'https://css-tricks.com/feed/', source: 'CSS-Tricks' },
  { url: 'https://www.figma.com/blog/feed/atom.xml', source: 'Figma Blog' },
  { url: 'https://sidebar.io/feed.xml', source: 'Sidebar' },
  { url: 'https://alistapart.com/main/feed/', source: 'A List Apart' },
];

async function syncRSSFeeds() {
  console.log('Starting RSS sync...');
  console.log('Database ID:', DATABASE_ID ? 'Set' : 'Missing');
  console.log('Notion Token:', process.env.NOTION_TOKEN ? 'Set' : 'Missing');
  
  for (const feed of RSS_FEEDS) {
    try {
      console.log(`\nProcessing ${feed.source}...`);
      
      // Add timeout for RSS parsing
      const parsedFeed = await Promise.race([
        parser.parseURL(feed.url),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('RSS parsing timeout')), 10000)
        )
      ]);
      
      console.log(`Found ${parsedFeed.items.length} items from ${feed.source}`);
      
      // Get recent items (last 5 to avoid overwhelming)
      const recentItems = parsedFeed.items.slice(0, 5);
      
      for (const item of recentItems) {
        await addToNotion(item, feed.source);
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      console.log(`✅ Processed ${recentItems.length} items from ${feed.source}`);
      
    } catch (error) {
      console.error(`❌ Error processing ${feed.source}:`, error.message);
      // Continue with other feeds even if one fails
      continue;
    }
  }
  
  console.log('\nRSS sync completed!');
}

async function addToNotion(item, source) {
  try {
    // Sanitize and validate data
    const title = item.title ? 
      item.title.replace(/[<>]/g, '').substring(0, 100).trim() : 
      'No title';
    
    // Validate URL
    if (!item.link || !item.link.startsWith('http')) {
      console.log(`⏭️  Invalid URL for: ${title}`);
      return;
    }

    console.log(`Attempting to add: ${title}`);

    // Check if item already exists (by URL)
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
      existing = { results: [] }; // Continue without duplicate check
    }
    
    if (existing.results && existing.results.length > 0) {
      console.log(`⏭️  Item already exists: ${title}`);
      return;
    }
    
    // Parse date safely
    let publishDate;
    try {
      if (item.pubDate) {
        publishDate = new Date(item.pubDate).toISOString().split('T')[0];
      } else {
        publishDate = new Date().toISOString().split('T')[0];
      }
    } catch (dateError) {
      publishDate = new Date().toISOString().split('T')[0];
    }
    
    // Create properties object - handle different property types
    const properties = {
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
    };

    // Handle Status property - try both formats
    try {
      // First try as Status type (newer Notion databases)
      properties['Status'] = {
        status: {
          name: 'New',
        },
      };
    } catch (statusError) {
      // Fallback to Select type (older databases)
      properties['Status'] = {
        select: {
          name: 'New',
        },
      };
    }
    
    // Create new database entry
    const response = await notion.pages.create({
      parent: {
        database_id: DATABASE_ID,
      },
      properties: properties,
    });
    
    console.log(`✅ Added: ${title}`);
    
  } catch (error) {
    console.error(`❌ Error adding item "${item.title}":`, error.message);
    
    // If it's a status property error, try the other format
    if (error.message.includes('Status is expected to be')) {
      console.log(`🔄 Retrying with different Status format...`);
      await addToNotionWithSelectStatus(item, source);
    }
  }
}

// Fallback function for Select-type Status properties
async function addToNotionWithSelectStatus(item, source) {
  try {
    const title = item.title ? 
      item.title.replace(/[<>]/g, '').substring(0, 100).trim() : 
      'No title';
      
    let publishDate;
    try {
      publishDate = item.pubDate ? 
        new Date(item.pubDate).toISOString().split('T')[0] : 
        new Date().toISOString().split('T')[0];
    } catch {
      publishDate = new Date().toISOString().split('T')[0];
    }
    
    const response = await notion.pages.create({
      parent: {
        database_id: DATABASE_ID,
      },
      properties: {
        'Title': {
          title: [{ text: { content: title } }],
        },
        'URL': {
          url: item.link,
        },
        'Source': {
          rich_text: [{ text: { content: source } }],
        },
        'Date Published': {
          date: { start: publishDate },
        },
        'Status': {
          select: { name: 'New' },
        },
      },
    });
    
    console.log(`✅ Added with Select status: ${title}`);
    
  } catch (error) {
    console.error(`❌ Still failed: ${error.message}`);
  }
}

// Run the sync with error handling
syncRSSFeeds().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
