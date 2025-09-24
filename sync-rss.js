const Parser = require('rss-parser');
const { Client } = require('@notionhq/client');

const parser = new Parser();
const notion = new Client({
  auth: process.env.NOTION_TOKEN,
});

const DATABASE_ID = process.env.NOTION_DATABASE_ID;

// RSS feeds to monitor
const RSS_FEEDS = [
  { url: 'https://uxdesign.cc/feed', source: 'UX Collective' },
  { url: 'https://www.nngroup.com/feed/rss/', source: 'Nielsen Norman Group' },
  { url: 'https://www.smashingmagazine.com/feed/', source: 'Smashing Magazine' },
  { url: 'https://css-tricks.com/feed/', source: 'CSS-Tricks' },
  { url: 'https://www.figma.com/blog/feed/atom.xml', source: 'Figma Blog' },
  { url: 'https://sidebar.io/feed.xml', source: 'Sidebar' },
];

async function syncRSSFeeds() {
  console.log('Starting RSS sync...');
  
  for (const feed of RSS_FEEDS) {
    try {
      console.log(`Processing ${feed.source}...`);
      const parsedFeed = await parser.parseURL(feed.url);
      
      // Get recent items (last 5 to avoid overwhelming)
      const recentItems = parsedFeed.items.slice(0, 5);
      
      for (const item of recentItems) {
        await addToNotion(item, feed.source);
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
    // Check if item already exists (by URL)
    const existing = await notion.databases.query({
      database_id: DATABASE_ID,
      filter: {
        property: 'URL',
        url: {
          equals: item.link,
        },
      },
    });
    
    if (existing.results.length > 0) {
      console.log(`⏭️  Item already exists: ${item.title}`);
      return;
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
                content: item.title || 'No title',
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
            start: item.pubDate ? new Date(item.pubDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
          },
        },
        'Status': {
          select: {
            name: 'New',
          },
        },
      },
    });
    
    console.log(`✅ Added: ${item.title}`);
    
  } catch (error) {
    console.error(`❌ Error adding item "${item.title}":`, error.message);
  }
}

// Run the sync
syncRSSFeeds();
