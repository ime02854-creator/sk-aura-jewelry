const googleTTS = require('google-tts-api');
const fs = require('fs');
const path = require('path');

const samplesDir = path.join(__dirname, 'public', 'samples');
if (!fs.existsSync(samplesDir)) {
  fs.mkdirSync(samplesDir, { recursive: true });
}

const samples = [
  {
    id: 'spanish',
    name: 'Spanish (Español)',
    flag: '🇪🇸',
    lang: 'es',
    text: 'Hola a todos, bienvenidos a nuestra aplicación. Hoy aprenderemos a transcribir audio y convertirlo a un inglés perfecto.',
    filename: 'spanish_sample.mp3'
  },
  {
    id: 'french',
    name: 'French (Français)',
    flag: '🇫🇷',
    lang: 'fr',
    text: 'Bonjour tout le monde, j\'espère que vous passez une merveilleuse journée. L\'intelligence artificielle révolutionne la communication.',
    filename: 'french_sample.mp3'
  },
  {
    id: 'german',
    name: 'German (Deutsch)',
    flag: '🇩🇪',
    lang: 'de',
    text: 'Guten Tag, künstliche Intelligenz verändert die Art und Weise, wie wir Sprachen weltweit lernen und verstehen.',
    filename: 'german_sample.mp3'
  },
  {
    id: 'hindi',
    name: 'Hindi (हिंदी)',
    flag: '🇮🇳',
    lang: 'hi',
    text: 'नमस्ते दोस्तों, आधुनिक तकनीक में आपका स्वागत है। अब आप किसी भी आवाज़ को अंग्रेज़ी में आसानी से बदल सकते हैं।',
    filename: 'hindi_sample.mp3'
  },
  {
    id: 'japanese',
    name: 'Japanese (日本語)',
    flag: '🇯🇵',
    lang: 'ja',
    text: 'こんにちは、音声認識と人工知能の未来へようこそ。言語の壁を越えて世界と繋がりましょう。',
    filename: 'japanese_sample.mp3'
  }
];

async function generate() {
  for (const s of samples) {
    try {
      console.log(`Generating sample: ${s.name}...`);
      const base64 = await googleTTS.getAudioBase64(s.text, {
        lang: s.lang,
        slow: false,
        host: 'https://translate.google.com',
        timeout: 10000,
      });
      const buffer = Buffer.from(base64, 'base64');
      fs.writeFileSync(path.join(samplesDir, s.filename), buffer);
      console.log(`Saved ${s.filename} (${buffer.length} bytes)`);
    } catch (err) {
      console.error(`Failed to generate ${s.filename}:`, err.message);
    }
  }

  // Save metadata
  fs.writeFileSync(path.join(samplesDir, 'samples.json'), JSON.stringify(samples, null, 2));
  console.log('Sample metadata saved!');
}

generate();
