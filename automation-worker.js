const cron = require('node-cron');
const fs = require('fs');
const path = require('path');
const http = require('http');

// Use the same STORAGE_DIR env var as the Next.js app
const STORAGE_DIR = process.env.STORAGE_DIR || path.join(__dirname, 'data');
const DB_PATH = path.join(STORAGE_DIR, 'db.json');

// Use PORT env var for the API host (Render assigns this dynamically)
const API_HOST = process.env.API_HOST || 'http://localhost:3000';

console.log("🚀 Starting ViralHooks Background Automation Worker...");
console.log(`   Storage Dir: ${STORAGE_DIR}`);
console.log(`   DB Path:     ${DB_PATH}`);
console.log(`   API Host:    ${API_HOST}`);

// Run every minute to check if the current time matches the scheduled time
cron.schedule('* * * * *', () => {
  if (!fs.existsSync(DB_PATH)) {
    console.log("⏳ Waiting for db.json to be created...");
    return;
  }

  try {
    const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
    const config = db.scheduleConfig;
    
    if (!config || !config.time || !config.daysOfWeek || config.daysOfWeek.length === 0) {
      return;
    }

    const now = new Date();
    const currentDay = now.getDay();
    const currentHour = now.getHours().toString().padStart(2, '0');
    const currentMinute = now.getMinutes().toString().padStart(2, '0');
    const currentTimeStr = `${currentHour}:${currentMinute}`;

    if (config.daysOfWeek.includes(currentDay) && config.time === currentTimeStr) {
      console.log(`⏰ Schedule triggered! Day: ${currentDay}, Time: ${currentTimeStr}`);
      
      const pendingVideos = db.queue.filter(q => q.status === 'pending');
      if (pendingVideos.length > 0) {
        console.log(`Found ${pendingVideos.length} pending videos. Initiating processing via API...`);
        
        const url = new URL('/api/cron-run', API_HOST);
        const req = http.request(url, { method: 'POST' }, (res) => {
          console.log(`Cron-run API Response Status: ${res.statusCode}`);
        });
        
        req.on('error', (e) => {
          console.error(`Failed to reach Next.js API. Is the server running? Error: ${e.message}`);
        });
        
        req.end();
      } else {
        console.log("No pending videos in queue. Skipping.");
      }
    }
  } catch (err) {
    console.error("Error reading database:", err);
  }
});
