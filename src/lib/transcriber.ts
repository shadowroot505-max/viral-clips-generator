import fs from "fs";

export interface WordData {
  word: string;
  start: number;
  end: number;
  confidence: number;
}

export async function transcribeAudio(audioPath: string, deepgramApiKey: string): Promise<WordData[]> {
  const audioData = fs.readFileSync(audioPath);

  const response = await fetch("https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&punctuate=true", {
    method: "POST",
    headers: {
      "Authorization": `Token ${deepgramApiKey}`,
      "Content-Type": "audio/aac",
    },
    body: audioData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Deepgram Error: ${response.status} ${text}`);
  }

  const data = await response.json();
  const words = data.results?.channels[0]?.alternatives[0]?.words || [];
  
  return words.map((w: any) => ({
    word: w.punctuated_word || w.word,
    start: w.start,
    end: w.end,
    confidence: w.confidence
  }));
}

export function generateAssSubtitles(words: WordData[], outputPath: string) {
  // Advanced SubStation Alpha format for Hormozi-style subtitles
  const assHeader = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 1

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,90,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,5,10,10,250,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  let assEvents = "";

  // Group words into short phrases (max 4 words)
  const phrases = [];
  let currentPhrase: WordData[] = [];
  
  for (const word of words) {
    currentPhrase.push(word);
    if (currentPhrase.length >= 4 || word.word.match(/[.!?]$/)) {
      phrases.push([...currentPhrase]);
      currentPhrase = [];
    }
  }
  if (currentPhrase.length > 0) phrases.push(currentPhrase);

  // Helper to format ASS time
  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const cs = Math.floor((seconds % 1) * 100);
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
  };

  // Generate event lines
  for (const phrase of phrases) {
    const phraseStart = phrase[0].start;
    const phraseEnd = phrase[phrase.length - 1].end;
    
    // For each word in the phrase, create a line that highlights that specific word
    for (let i = 0; i < phrase.length; i++) {
      const activeWord = phrase[i];
      const lineStart = formatTime(activeWord.start);
      // The highlight ends when the next word starts, or at the end of the phrase
      const lineEnd = i < phrase.length - 1 ? formatTime(phrase[i+1].start) : formatTime(phraseEnd);

      let textLine = "";
      for (let j = 0; j < phrase.length; j++) {
        // Active word gets yellow color {\c&H00FFFF&}
        if (i === j) {
          textLine += `{\\c&H00FFFF&}${phrase[j].word}{\\c&HFFFFFF&} `;
        } else {
          textLine += `${phrase[j].word} `;
        }
      }

      assEvents += `Dialogue: 0,${lineStart},${lineEnd},Default,,0,0,0,,${textLine.trim()}\n`;
    }
  }

  fs.writeFileSync(outputPath, assHeader + assEvents);
}
