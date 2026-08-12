const fs = require('fs');
const http = require('http');
const FormData = require('form-data');

async function testAutomation() {
  console.log("Starting backend automation test...");
  
  const form = new FormData();
  // Using an existing video from public/uploads as our raw input
  const videoPath = './dummy.mp4';
  
  if (!fs.existsSync(videoPath)) {
    console.error("Test video not found!");
    return;
  }
  
  form.append('video', fs.createReadStream(videoPath));
  form.append('mode', 'engine');
  form.append('captionStyle', 'bold');
  form.append('platform', 'vertical');
  form.append('enhance', 'true');
  form.append('quality', 'standard');
  
  console.log("Sending POST request to /api/process-video...");
  
  const request = http.request('http://localhost:3000/api/process-video', {
    method: 'POST',
    headers: form.getHeaders()
  }, (res) => {
    console.log(`Response Status: ${res.statusCode}`);
    
    res.on('data', (chunk) => {
      const text = chunk.toString();
      // Only print "done" or "error" events to avoid terminal spam
      if (text.includes('"step":"done"') || text.includes('"step":"error"')) {
        console.log("SSE Event Received:", text);
      }
    });
    
    res.on('end', () => {
      console.log("Test finished.");
    });
  });
  
  request.on('error', (e) => {
    console.error(`Problem with request: ${e.message}`);
  });
  
  form.pipe(request);
}

testAutomation();
