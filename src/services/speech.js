const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const { GoogleGenAI } = require('@google/genai');

class SpeechService {
  constructor() {
    this.currentVoice = 'it-IT-IsabellaNeural';
  }

  /**
   * Universal speech synthesizer supporting ElevenLabs, Gemini, and Edge TTS
   * Completely unlimited text length via automatic sentence chunking & MP3 frame concatenation.
   */
  async synthesize(text, config = {}) {
    if (!text || typeof text !== 'string' || text.trim() === '') {
      throw new Error('Testo vuoto fornito per la sintesi vocale');
    }

    const cleanText = this.cleanTextForSpeech(text);
    if (!cleanText) {
      throw new Error('Nessun testo vocale sintetizzabile dopo la pulizia');
    }

    const engine = config.voiceEngine || 'edge';

    // 1. ElevenLabs (Professional Voice Acting / Cinema / Video Games Quality)
    if (engine === 'elevenlabs' && config.elevenLabsApiKey && config.elevenLabsApiKey.trim() !== '') {
      try {
        return await this.synthesizeElevenLabs(cleanText, config.elevenLabsApiKey.trim(), config.elevenLabsVoiceId || '21m00Tcm4TlvDq8ikWAM');
      } catch (err) {
        console.error('ElevenLabs TTS failed, falling back to Edge neural voice:', err.message || err);
      }
    }

    // 2. Google Gemini Expressive Voice (Official Gemini TTS)
    if (engine === 'gemini' && config.geminiApiKey && config.geminiApiKey.trim() !== '') {
      try {
        return await this.synthesizeGemini(cleanText, config.geminiApiKey.trim(), config.geminiVoice || 'Aoede');
      } catch (err) {
        console.error('Gemini TTS failed, falling back to Edge neural voice:', err.message || err);
      }
    }

    // 3. Microsoft Edge Neural Voice (High quality, free, ultra-natural)
    const primaryVoice = config.voice || 'it-IT-IsabellaNeural';
    // Fallback list prioritizes the other Italian voices if one temporarily fails
    const voiceCandidates = [
      primaryVoice,
      primaryVoice === 'it-IT-ElsaNeural' ? 'it-IT-IsabellaNeural' : 'it-IT-ElsaNeural',
      'it-IT-GiuseppeMultilingualNeural',
      'it-IT-DiegoNeural'
    ];

    let lastErr = null;
    for (const v of voiceCandidates) {
      try {
        return await this.synthesizeEdge(cleanText, v);
      } catch (err) {
        lastErr = err;
        console.warn(`[SpeechService] Voce Edge "${v}" non disponibile (${err.message}), provo la successiva...`);
      }
    }

    // 4. Windows Native SAPI Female Voice Fallback (Guaranteed to work offline, female voice)
    try {
      console.log('[SpeechService] Edge TTS non raggiungibile (errore 403 server Microsoft). Utilizzo la voce femminile Windows nativa...');
      const targetGender = (primaryVoice.toLowerCase().includes('diego') || primaryVoice.toLowerCase().includes('maschile')) ? 'Male' : 'Female';
      return this.synthesizeWindowsSAPI(cleanText, targetGender);
    } catch (sapiErr) {
      console.error('[SpeechService] Anche SAPI Windows è fallito:', sapiErr);
    }

    throw lastErr || new Error('Nessuna voce Edge o SAPI disponibile al momento.');
  }

  /**
   * Native Windows Speech Synthesizer (SAPI / System.Speech)
   * Plays Elsa (female) or Cosimo/David directly on Windows with 0 network dependencies
   */
  synthesizeWindowsSAPI(text, preferredGender = 'Female') {
    const cp = require('child_process');
    const fs = require('fs');
    const os = require('os');
    const path = require('path');

    const tmpFile = path.join(os.tmpdir(), `eve_tts_${Date.now()}_${Math.random().toString(36).substring(7)}.wav`).replace(/\\/g, '/');
    const safeText = text.replace(/[\r\n\t]/g, ' ').replace(/'/g, "''");

    const psScript = [
      'Add-Type -AssemblyName System.Speech',
      '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
      `$gender = "${preferredGender}"`,
      '$voices = $s.GetInstalledVoices() | Where-Object { $_.Enabled }',
      '$match = $voices | Where-Object { $_.VoiceInfo.Gender.ToString() -eq $gender -and $_.VoiceInfo.Culture.Name -like "it*" } | Select-Object -First 1',
      'if (-not $match) { $match = $voices | Where-Object { $_.VoiceInfo.Gender.ToString() -eq "Female" } | Select-Object -First 1 }',
      'if ($match) { $s.SelectVoice($match.VoiceInfo.Name) }',
      `$s.SetOutputToWaveFile("${tmpFile}")`,
      `$s.Speak('${safeText}')`,
      '$s.Dispose()'
    ].join('\n');

    const b64 = Buffer.from(psScript, 'utf16le').toString('base64');
    cp.execFileSync('powershell.exe', ['-NoProfile', '-EncodedCommand', b64]);

    if (!fs.existsSync(tmpFile)) {
      throw new Error('Generazione file WAV vocale SAPI fallita');
    }

    const buf = fs.readFileSync(tmpFile);
    try { fs.unlinkSync(tmpFile); } catch (e) {}
    return `data:audio/wav;base64,${buf.toString('base64')}`;
  }

  /**
   * ElevenLabs Text-to-Speech API with chunking support for long texts
   */
  async synthesizeElevenLabs(text, apiKey, voiceId) {
    const chunks = this.chunkText(text, 1500);
    const audioBuffers = [];

    for (const chunk of chunks) {
      const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          'Accept': 'audio/mpeg'
        },
        body: JSON.stringify({
          text: chunk,
          model_id: 'eleven_multilingual_v2',
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.85,
            style: 0.25,
            use_speaker_boost: true
          }
        })
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`ElevenLabs API error: ${response.status} - ${errBody}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      audioBuffers.push(Buffer.from(arrayBuffer));
    }

    const combined = Buffer.concat(audioBuffers);
    return `data:audio/mp3;base64,${combined.toString('base64')}`;
  }

  /**
   * Gemini Expressive Speech Generation
   */
  async synthesizeGemini(text, apiKey, voiceName = 'Aoede') {
    const chunks = this.chunkText(text, 800);
    const audioBuffers = [];

    for (const chunk of chunks) {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.interactions.create({
        model: 'gemini-3.1-flash-tts-preview',
        input: `Say naturally and warmly: ${chunk}`,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            { voice: voiceName }
          ]
        }
      });

      if (response && response.output_audio && response.output_audio.data) {
        audioBuffers.push(Buffer.from(response.output_audio.data, 'base64'));
      } else {
        throw new Error('No audio returned by Gemini TTS chunk');
      }
    }

    const combined = Buffer.concat(audioBuffers);
    return `data:audio/wav;base64,${combined.toString('base64')}`;
  }

  /**
   * Microsoft Edge Neural Voice with unlimited text length support
   * Automatically splits long texts into sentence-level chunks, synthesizes them reliably,
   * and concatenates the resulting MP3 frames into a single continuous audio stream.
   */
  async synthesizeEdge(text, voice = 'it-IT-IsabellaNeural') {
    const chunks = this.chunkText(text, 550);
    const audioBuffers = [];

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      let buffer = null;
      let lastErr = null;

      // Retry up to 3 times per chunk with progressive backoff in case of transient 403 or socket drop
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          buffer = await this._synthesizeSingleEdgeChunk(chunk, voice);
          if (buffer && buffer.length > 0) break;
        } catch (err) {
          lastErr = err;
          if (attempt < 3) {
            await new Promise(r => setTimeout(r, attempt * 400));
          }
        }
      }

      if (!buffer || buffer.length === 0) {
        throw lastErr || new Error(`Failed to synthesize chunk ${i + 1}/${chunks.length}`);
      }

      audioBuffers.push(buffer);
    }

    const combinedBuffer = Buffer.concat(audioBuffers);
    const base64Audio = combinedBuffer.toString('base64');
    return `data:audio/mp3;base64,${base64Audio}`;
  }

  /**
   * Helper to synthesize a single chunk via MsEdgeTTS with timeout safeguard
   */
  _synthesizeSingleEdgeChunk(chunkText, voice) {
    return new Promise((resolve, reject) => {
      let timer = null;
      try {
        const tts = new MsEdgeTTS();
        timer = setTimeout(() => {
          reject(new Error('Edge TTS chunk timeout (12s)'));
        }, 12000);

        tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
          .then(() => {
            const { audioStream } = tts.toStream(chunkText);
            const chunks = [];

            audioStream.on('data', chunk => {
              chunks.push(chunk);
            });

            audioStream.on('end', () => {
              if (timer) clearTimeout(timer);
              resolve(Buffer.concat(chunks));
            });

            audioStream.on('error', err => {
              if (timer) clearTimeout(timer);
              reject(err);
            });
          })
          .catch(err => {
            if (timer) clearTimeout(timer);
            reject(err);
          });
      } catch (err) {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    });
  }

  /**
   * Intelligent sentence and clause chunking for unlimited text length
   * Never splits in the middle of words; respects natural punctuation pauses.
   */
  chunkText(text, maxChunkLen = 550) {
    if (!text || text.length <= maxChunkLen) {
      return [text.trim()];
    }

    // Split by sentence terminators or newlines
    const rawSentences = text.match(/[^.!?:]+[.!?:]+|\s*[\n\r]+\s*|[^.!?:]+$/g) || [text];
    const chunks = [];
    let currentChunk = '';

    for (const raw of rawSentences) {
      const sentence = raw.trim();
      if (!sentence) continue;

      if ((currentChunk + ' ' + sentence).trim().length <= maxChunkLen) {
        currentChunk = (currentChunk ? currentChunk + ' ' + sentence : sentence).trim();
      } else {
        if (currentChunk) {
          chunks.push(currentChunk);
          currentChunk = '';
        }

        // If a single sentence is itself longer than maxChunkLen, split by commas, semicolons or words
        if (sentence.length > maxChunkLen) {
          const subClauses = sentence.match(/[^,;]+[,;]+|[^,;]+$/g) || [sentence];
          for (const clause of subClauses) {
            const cl = clause.trim();
            if (!cl) continue;

            if ((currentChunk + ' ' + cl).trim().length <= maxChunkLen) {
              currentChunk = (currentChunk ? currentChunk + ' ' + cl : cl).trim();
            } else {
              if (currentChunk) chunks.push(currentChunk);
              // Word-level split as absolute safeguard
              if (cl.length > maxChunkLen) {
                const words = cl.split(' ');
                currentChunk = '';
                for (const w of words) {
                  if ((currentChunk + ' ' + w).trim().length <= maxChunkLen) {
                    currentChunk = (currentChunk ? currentChunk + ' ' + w : w).trim();
                  } else {
                    if (currentChunk) chunks.push(currentChunk);
                    currentChunk = w;
                  }
                }
              } else {
                currentChunk = cl;
              }
            }
          }
        } else {
          currentChunk = sentence;
        }
      }
    }

    if (currentChunk && currentChunk.trim().length > 0) {
      chunks.push(currentChunk.trim());
    }

    return chunks.filter(c => c.length > 0);
  }

  /**
   * Sanitize text for Text-to-Speech:
   * - Eliminates XML/SSML breaking characters (& -> e, <, > -> removed)
   * - Strips HTML tags, markdown formatting, code blocks, and raw URLs
   * - Normalizes punctuation and numbers for natural pronunciation
   */
  cleanTextForSpeech(text) {
    if (!text) return '';

    return text
      // Strip HTML tags (<br>, <div>, etc.)
      .replace(/<[^>]*>/g, ' ')
      // Replace raw web URLs with readable speech
      .replace(/https?:\/\/[^\s]+/gi, 'il link')
      // Critical SSML fix: Replace & with 'e' (naked & crashes Microsoft Edge SSML parser)
      .replace(/&/g, ' e ')
      // Remove XML delimiter characters that break SSML templates
      .replace(/[<>]/g, ' ')
      // Remove code blocks
      .replace(/```[\s\S]*?```/g, 'codice')
      .replace(/`([^`]+)`/g, '$1')
      // Remove markdown links [Testo](url) -> Testo
      .replace(/\[(.*?)\]\(.*?\)/g, '$1')
      // Remove markdown formatting (*, **, #, _, ~~, >)
      .replace(/[*#_~>]/g, '')
      // Replace bullet points and dashes with natural pauses
      .replace(/[•\-\–\—]/g, ', ')
      // Replace pipe characters from tables
      .replace(/\|/g, ', ')
      // Replace common legal abbreviations for natural speech
      .replace(/\bc\.p\./gi, 'codice penale')
      .replace(/\bc\.p\.p\./gi, 'codice di procedura penale')
      .replace(/\bc\.c\./gi, 'codice civile')
      .replace(/\bart\.\s*(\d+)/gi, 'articolo $1')
      // Remove emoji characters that can trigger encoding glitches in TTS streams
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
      // Normalize line breaks and multiple spaces
      .replace(/\n+/g, '. ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  getPresetVoices() {
    return {
      elevenlabs: [
        { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel (Stile "Samantha" / IA Calda e Umana)' },
        { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah (Doppiatrice Espressiva e Rassicurante)' },
        { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica (Giovane, Brillante e Dinamica)' },
        { id: 'FGY2WhTYpPnrIDTdsKH5', name: 'Laura (Stile Videogiochi / Tono Attivo)' }
      ],
      gemini: [
        { id: 'Aoede', name: 'Aoede (Aerea, Morbida e Naturale)' },
        { id: 'Leda', name: 'Leda (Giovane ed Espressiva)' },
        { id: 'Sulafat', name: 'Sulafat (Dolce e Accogliente)' },
        { id: 'Kore', name: 'Kore (Sicura e Carismatica)' }
      ],
      edge: [
        { id: 'it-IT-IsabellaNeural', name: 'Microsoft Isabella (Femminile - Voce Più Dolce e Calda)' },
        { id: 'it-IT-ElsaNeural', name: 'Microsoft Elsa (Femminile - Chiara e Precisa)' },
        { id: 'it-IT-DiegoNeural', name: 'Microsoft Diego (Maschile - Calmo)' }
      ]
    };
  }

  async getAvailableVoices() {
    try {
      const tts = new MsEdgeTTS();
      const voices = await tts.getVoices();
      const italianVoices = (voices || []).filter(v => v.Locale && v.Locale.toLowerCase().startsWith('it-'));
      if (italianVoices.length > 0) {
        return italianVoices.map(v => ({
          id: v.Name || v.ShortName,
          name: `${v.FriendlyName || v.ShortName} (${v.Gender || 'Voice'})`
        }));
      }
    } catch (e) {
      console.warn('Failed to fetch available Edge voices:', e.message);
    }
    return this.getPresetVoices().edge;
  }
}

module.exports = new SpeechService();
