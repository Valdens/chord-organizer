const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');

function cleanTitle(title) {
  if (!title) return "";
  let cleaned = title.trim();
  cleaned = cleaned.replace(/\s+\d{4,9}$/, '');
  cleaned = cleaned.replace(/\s+Chords$/i, '').replace(/\s+Tabs$/i, '');
  if (cleaned.toLowerCase().includes("importing google doc")) return "";
  return cleaned.trim();
}

function standardizeGenre(genreStr) {
  if (!genreStr) return 'Misc / Unknown';
  return genreStr.trim();
}

function stripUgTags(text) {
  if (!text) return "";
  let clean = text;
  // Decode HTML entities
  clean = clean
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  // Remove [tab] and [/tab] tags
  clean = clean.replace(/\[\/?tab\]/gi, "");
  // Replace [ch]Chord[/ch] with just the chord
  clean = clean.replace(/\[ch\](.*?)\[\/ch\]/gi, "$1");
  // Remove any stray [ch] or [/ch]
  clean = clean.replace(/\[\/?ch\]/gi, "");
  return clean;
}

/**
 * Converts ChordPro / inline bracket chord notation (e.g. "[Am]Pick up another bottle")
 * into professional two-line sheet notation (chords on top line, lyrics on bottom line).
 */
function convertInlineChords(text) {
  if (!text) return "";
  const lines = text.split(/\r?\n/);
  
  // Check if text uses inline bracket chords like [Am]Lyrics
  const hasInlineChords = /\[[A-G][#b]?(?:m|maj|min|dim|aug|sus|add|[0-9])*(?:\/[A-G][#b]?)?\]/i.test(text);
  if (!hasInlineChords) return text;

  const chordRegex = /\[([A-G][#b]?(?:m|maj|min|dim|aug|sus|add|[0-9])*(?:\/[A-G][#b]?)?)\]/gi;
  const resultLines = [];

  for (const line of lines) {
    // Preserve section headers like [Verse 1], [Chorus], [Intro]
    if (/^\[(Intro|Verse|Chorus|Bridge|Outro|Pre-Chorus|Solo|Hook|Interlude)[^\]]*\]$/i.test(line.trim())) {
      resultLines.push(line.trim());
      continue;
    }

    if (!line.includes('[')) {
      resultLines.push(line);
      continue;
    }

    let chordLine = "";
    let lyricLine = "";
    let lastIndex = 0;
    let match;
    const regex = new RegExp(chordRegex);

    while ((match = regex.exec(line)) !== null) {
      const lyricsBefore = line.substring(lastIndex, match.index);
      lyricLine += lyricsBefore;

      if (chordLine.length < lyricLine.length) {
        chordLine = chordLine.padEnd(lyricLine.length, " ");
      } else if (chordLine.length > 0 && !chordLine.endsWith(" ")) {
        chordLine += " ";
      }

      chordLine += match[1];
      lastIndex = regex.lastIndex;
    }

    lyricLine += line.substring(lastIndex);

    if (chordLine.trim()) {
      resultLines.push(chordLine);
    }
    if (lyricLine.trim()) {
      resultLines.push(lyricLine);
    }
  }

  return resultLines.join('\n');
}

function unjamChords(text) {
  if (!text) return "";
  let cleaned = stripUgTags(text);
  cleaned = convertInlineChords(cleaned);
  cleaned = cleaned.replace(/([a-z\]\)])([A-G][#b]?(m|maj|min|dim|aug|sus|add|[2-9])?)/g, "$1 $2");
  cleaned = cleaned.replace(/\]([A-G])/g, "]\n$1");
  return cleaned;
}

/**
 * Modular Standalone Scraping & AI Core Engine.
 * Decoupled from Express and Firestore database architectures.
 * 
 * @param {Object} params
 * @param {string} params.url - The original Ultimate Guitar or Google Doc link.
 * @param {string} params.scrapeDoToken - API Token for Scrape.do residential proxy.
 * @param {string} params.geminiApiKey - API Key for Google Gemini.
 * @param {string} params.appsScriptUrl - URL proxy for Google Doc reading.
 * @param {string} params.appsScriptSecret - Shared secret token for Apps Script proxy.
 * @returns {Promise<Object>} Standardized metadata and clean aligned chords.
 */
async function scrapeAndCleanChords({ url, scrapeDoToken, geminiApiKey, appsScriptUrl, appsScriptSecret }) {
  if (!url) throw new Error("No URL provided.");
  if (!geminiApiKey) throw new Error("Missing Gemini API Key.");

  let rawContent = "";
  let html = "";
  let docTitleHint = "";

  // Strategy 1: Google Doc integration (Direct Export with Apps Script Fallback)
  if (url.includes("docs.google.com")) {
    console.log(`[CORE ENGINE] Google Doc detected: ${url}`);
    const docIdMatch = url.match(/[-\w]{25,}/);
    if (!docIdMatch) {
      throw new Error("Could not extract Google Doc ID from URL.");
    }
    const docId = docIdMatch[0];

    // 1.1 Direct Export Strategy (Works for any link-shared document with view permissions)
    try {
      console.log(`[CORE ENGINE] Attempting direct Google Doc export for ID: ${docId}`);
      const exportUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;
      const exportRes = await fetch(exportUrl, { redirect: 'follow' });
      
      if (exportRes.ok) {
        const disposition = exportRes.headers.get('content-disposition');
        if (disposition) {
          const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
          if (match) {
            docTitleHint = decodeURIComponent(match[1] || match[2] || '').replace(/\.txt$/i, '').trim();
            console.log(`[CORE ENGINE] Extracted Google Doc filename: "${docTitleHint}"`);
          }
        }

        const textContent = await exportRes.text();
        // Ensure it's valid plaintext and not a Google Accounts login HTML redirect
        if (textContent && textContent.trim().length > 20 && !textContent.includes('<!DOCTYPE html>')) {
          rawContent = textContent;
          console.log(`[CORE ENGINE] Direct Google Doc export succeeded. Length: ${rawContent.length} characters.`);
        }
      } else {
        console.warn(`[CORE ENGINE] Direct export returned status ${exportRes.status}, falling back to Apps Script proxy.`);
      }
    } catch (directErr) {
      console.warn(`[CORE ENGINE] Direct export fetch failed: ${directErr.message}, falling back to Apps Script proxy.`);
    }

    // 1.2 Apps Script Proxy Fallback (For private documents in owner's Google Drive)
    if (!rawContent) {
      if (!appsScriptUrl) throw new Error("Missing Apps Script URL for Google Doc fetch fallback.");
      console.log(`[CORE ENGINE] Fetching Google Doc text via Apps Script proxy: ${docId}`);
      let proxyUrl = `${appsScriptUrl}?action=getDoc&id=${docId}`;
      if (appsScriptSecret) {
        proxyUrl += `&secret=${appsScriptSecret}`;
      }
      const response = await fetch(proxyUrl);
      if (!response.ok) throw new Error(`Google Doc Apps Script proxy failed! Status: ${response.status}`);
      const result = await response.json();
      if (result.success && result.data) {
        rawContent = result.data;
        if (result.title) docTitleHint = result.title;
        console.log(`[CORE ENGINE] Google Doc text fetched via Apps Script. Length: ${rawContent.length} characters.`);
      } else {
        throw new Error(result.error || "Failed to extract text from Google Doc.");
      }
    }
  } else {
    // Strategy 2: Fetch raw HTML via Scrape.do proxy (guarantees Cloudflare bypass using residential IPs)
    if (!scrapeDoToken) throw new Error("Missing Scrape.do token for Ultimate Guitar proxy fetch.");
    console.log(`[CORE ENGINE] Fetching raw HTML via Scrape.do: ${url}`);
    const proxyUrl = `https://api.scrape.do?token=${scrapeDoToken}&url=${encodeURIComponent(url)}`;
    
    const response = await fetch(proxyUrl);
    if (!response.ok) throw new Error(`Scrape.do HTTP error! Status: ${response.status}`);
    
    html = await response.text();
    if (!html || html.length < 500) throw new Error("Fetched HTML is too short or empty.");

    console.log(`[CORE ENGINE] Successfully fetched HTML. Length: ${html.length} characters.`);

    // Strategy 2.1: Extract structured JSON from class="js-store" data-content (Standard Ultimate Guitar format)
    const jsStoreMatch = html.match(/class="js-store"\s+data-content="([^"]+)"/);
    if (jsStoreMatch && jsStoreMatch[1]) {
      try {
        const unescaped = jsStoreMatch[1]
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>');
        const data = JSON.parse(unescaped);
        const content = data?.store?.page?.data?.tab_view?.wiki_tab?.content;
        if (content) {
          rawContent = stripUgTags(content);
          console.log(`[CORE ENGINE] Strategy 2.1 (UG js-store) succeeded. Length: ${rawContent.length} characters.`);
        }
      } catch (e) {
        console.warn("[CORE ENGINE] UG js-store parse failed:", e.message);
      }
    }

    // Strategy 2.2: Extract structured JSON data block from window.UGAPP if present
    if (!rawContent) {
      const ugAppRegex = /window\.UGAPP\.store\.page\s*=\s*(\{.*?\});/i;
      const ugAppMatch = html.match(ugAppRegex);
      if (ugAppMatch && ugAppMatch[1]) {
        try {
          const data = JSON.parse(ugAppMatch[1]);
          const content = data?.data?.tab_view?.wiki_tab?.content;
          if (content) {
            rawContent = stripUgTags(content);
            console.log("[CORE ENGINE] Strategy 2.2 (UGAPP Store) succeeded.");
          }
        } catch (e) {
          console.warn("[CORE ENGINE] UGAPP JSON parse failed:", e.message);
        }
      }
    }

    // Strategy 2.3: Universal Content Matcher
    if (!rawContent) {
      const universalRegex = /"content"\s*:\s*"((?:[^"\\]|\\.)*)"/;
      const matches = html.match(universalRegex);
      if (matches && matches[1] && matches[1].length > 100) {
         const content = matches[1].replace(/\\r\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
         rawContent = stripUgTags(content);
         console.log("[CORE ENGINE] Strategy 2.3 (Universal Content Matcher) succeeded.");
      }
    }
  }

  // Pre-process inline bracket chords (e.g. [Am]Lyrics) to chord-over-lyric notation
  rawContent = convertInlineChords(rawContent);

  // Stage 2: Clean and format chords using Gemini API (with robust model fallback)
  const MODELS = [
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-flash-latest'
  ];

  let prompt = "";
  if (rawContent && rawContent.length > 20) {
    const unjammed = unjamChords(rawContent);
    const titleInstruction = docTitleHint ? ` The document filename is "${docTitleHint}".` : '';
    prompt = `Task: Professional music engraver. Align chords over lyrics. If chords are formatted inline in brackets like [Am]Lyrics (ChordPro format), convert them so chords sit on their own line cleanly above the corresponding lyrics. Remove any [ch], [/ch], [tab], [/tab] tags, bracket markup, website ads or navigation garbage, leaving ONLY clean chords and lyrics.${titleInstruction} If no song title is given, infer a likely song title from the lyrics. Return JSON {"cleanChords": "...", "title": "...", "artist": "...", "genre": "...", "tags": []}. TEXT: ${unjammed.substring(0, 12000)}`;
  } else {
    // Universal Fallback: If we couldn't isolate the chords block, pass the HTML page to Gemini Flash
    console.log("[CORE ENGINE] Strategy 3 (Universal HTML Extraction) active.");
    prompt = `Task: You are a professional music scraper and engraver. You are provided with the raw HTML of a song chord page. Extract the song's chords and lyrics, remove all [ch], [/ch], [tab], [/tab] bracket tags, align the chords correctly over the lyrics, and return a clean JSON object containing {"cleanChords": "...", "title": "...", "artist": "...", "genre": "...", "tags": []}. Here is the HTML: ${html.substring(0, 50000)}`;
  }

  // Permissive safety settings so songs with edgy, humorous, or rock/punk lyrics are not blocked
  const safetySettings = [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
  ];

  let aiText = "";
  let success = false;
  let lastError = "";
  const genAI = new GoogleGenerativeAI(geminiApiKey);

  for (const modelName of MODELS) {
    try {
      console.log(`[CORE ENGINE] Trying model: ${modelName}`);
      const model = genAI.getGenerativeModel({ model: modelName, safetySettings });
      const result = await model.generateContent(prompt);
      aiText = await result.response.text();
      if (aiText) {
        success = true;
        console.log(`[CORE ENGINE] SUCCESS with model: ${modelName}`);
        break;
      }
    } catch (e) {
      lastError = e.message;
      console.warn(`[CORE ENGINE] FAILED ${modelName}: ${e.message.substring(0, 80)}...`);
    }
  }

  if (!success) {
    throw new Error(`Gemini AI clean failed. Last error: ${lastError}`);
  }

  // Parse result and standardize outputs
  try {
    const cleanedText = aiText.replace(/```json|```/g, "").trim().replace(/\t/g, "  ");
    const cleanJson = JSON.parse(cleanedText);
    let sanitizedChords = stripUgTags(cleanJson.cleanChords || "");
    sanitizedChords = convertInlineChords(sanitizedChords);

    const inferredTitle = cleanTitle(cleanJson.title) || cleanTitle(docTitleHint) || "Untitled Song";

    return {
      title: inferredTitle,
      artist: cleanJson.artist || "Unknown Artist",
      genre: standardizeGenre(cleanJson.genre),
      cleanChords: sanitizedChords,
      tags: Array.isArray(cleanJson.tags) ? cleanJson.tags : []
    };
  } catch (e) {
    console.error("[CORE ENGINE] AI Response was not valid JSON:", aiText);
    throw new Error("Failed to parse cleaned metadata JSON from AI response.");
  }
}

module.exports = {
  scrapeAndCleanChords,
  unjamChords,
  cleanTitle,
  standardizeGenre,
  stripUgTags,
  convertInlineChords
};
