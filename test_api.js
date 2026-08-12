const fs = require('fs');
const FormData = require('form-data');
const fetch = require('node-fetch2');

async function testMode(mode, captionStyle, enhance) {
  console.log(`\n--- Testing: mode=${mode}, captions=${captionStyle}, enhance=${enhance} ---`);
  const form = new FormData();
  form.append('video', fs.createReadStream('test_video.mp4'));
  form.append('mode', mode);
  form.append('captionStyle', captionStyle);
  form.append('enhance', enhance.toString());

  try {
    const response = await fetch('http://localhost:3000/api/process-video', {
      method: 'POST',
      body: form,
      headers: form.getHeaders()
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Server returned ${response.status}: ${err}`);
    }

    const data = await response.json();
    console.log(`✅ Success!`);
    console.log("Clips:", JSON.stringify(data.clips, null, 2));
    
    // Verify output files exist
    for (const clip of data.clips) {
      const filePath = `public${clip.url}`;
      if (fs.existsSync(filePath)) {
        const stats = fs.statSync(filePath);
        console.log(`  📁 ${clip.url} - ${(stats.size / 1024).toFixed(1)} KB`);
      } else {
        console.log(`  ❌ File not found: ${filePath}`);
      }
    }
  } catch (error) {
    console.error(`❌ Failed:`, error.message);
  }
}

async function runTests() {
  // Test 1: Engine mode with enhancement, no captions
  await testMode('engine', 'none', true);

  // Test 2: Engine mode with bold captions
  await testMode('engine', 'bold', true);
}

runTests();
