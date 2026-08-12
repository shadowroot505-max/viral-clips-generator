const fs = require('fs');
const { Blob } = require('buffer');

const run = async () => {
  console.log("Testing API...");
  const form = new FormData();
  
  const buffer = fs.readFileSync('test_vid.mp4');
  const blob = new Blob([buffer], { type: 'video/mp4' });
  form.append('video', blob, 'test_vid.mp4');
  form.append('mode', 'ai');
  form.append('captionStyle', 'bold');
  form.append('platform', 'vertical');
  form.append('enhance', 'true');

  try {
    const res = await fetch('http://localhost:3000/api/process-video', {
      method: 'POST',
      body: form
    });
    const text = await res.text();
    console.log("Status:", res.status);
    console.log("Body:", text);
  } catch(e) {
    console.error("Fetch error:", e);
  }
};
run();
