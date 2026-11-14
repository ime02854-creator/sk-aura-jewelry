const googleTTS = require('google-tts-api');
const axios = require('axios');

async function test() {
  console.log('Testing translation...');
  try {
    const text = 'Hola a todos, bienvenidos a esta nueva experiencia de inteligencia artificial.';
    let translatedText = '';
    let detectedLang = 'auto';

    // Try MyMemory API
    try {
      const myMemRes = await axios.get(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=autodetect|en`);
      if (myMemRes.data && myMemRes.data.responseData) {
        translatedText = myMemRes.data.responseData.translatedText;
        detectedLang = myMemRes.data.responseData.detectedLanguage || 'auto';
        console.log('MyMemory success:');
        console.log('Detected Language:', detectedLang);
        console.log('Translated Text:', translatedText);
      }
    } catch (e) {
      console.log('MyMemory error:', e.message);
    }
  } catch (err) {
    console.error('Translation error:', err.message);
  }

  console.log('Testing TTS...');
  try {
    const base64 = await googleTTS.getAudioBase64('Hello everyone, welcome to this new artificial intelligence experience.', {
      lang: 'en',
      slow: false,
      host: 'https://translate.google.com',
      timeout: 10000,
    });
    console.log('TTS Base64 length:', base64.length);
  } catch (err) {
    console.error('TTS error:', err.message);
  }
}

test();
