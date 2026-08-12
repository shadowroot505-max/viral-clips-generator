const run = async () => {
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models');
    const data = await res.json();
    const freeVisionModels = data.data.filter(m => 
      m.id.endsWith(':free') && 
      (m.architecture?.modality?.includes('image') || m.architecture?.modality?.includes('vision') || m.id.includes('vision') || m.id.includes('vl') || m.id.includes('gemini'))
    );
    console.log(freeVisionModels.map(m => m.id));
  } catch(e) {
    console.error(e);
  }
};
run();
