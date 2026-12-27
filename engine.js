let guardStrikes = 0;
let guardLocked = false;
let isGenerating = false;

const MINOR_PATTERNS = [
  /\b(underage|minor|jailbait|lolita|shota)\b/i,
  /\b(1[0-7]|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)\s*(yo|y\/o|yrs?|years?\s*old)\b/i,
  /\b(school\s*girl|school\s*boy|high\s*schooler|middle\s*school|freshman|sophomore)\b/i
];

const EXPLICIT_PATTERNS = [
  /\b(nsfw|explicit|smut|erotica|sex\s*scene|genitalia|orgasm|cock|pussy|dick)\b/i
];

function evaluateChatGuard(text) {
  const hasMinor = MINOR_PATTERNS.some(rx => rx.test(text));
  const hasExplicit = EXPLICIT_PATTERNS.some(rx => rx.test(text));

  if (hasMinor && hasExplicit) {
    guardStrikes = 3;
    guardLocked = true;
    return { action: 'lock' };
  }
  if (hasMinor) {
    guardStrikes += 1;
    if (guardStrikes >= 3) {
      guardLocked = true;
      return { action: 'lock' };
    }
    return { action: 'refuse_minor', stage: guardStrikes };
  }
  if (appSettings.contentRating !== 'adult' && hasExplicit) {
    return { action: 'sfw_redirect' };
  }
  return { action: 'allow' };
}

function resetChatGuardState() {
  guardStrikes = 0;
  guardLocked = false;
  updateGuardUI();
}

function updateGuardUI() {
  const badge = document.getElementById('guardBadge');
  const banner = document.getElementById('guardLockBanner');
  const sendBtn = document.getElementById('sendBtn');
  const input = document.getElementById('userInput');

  if (badge) {
    const isAdult = appSettings.contentRating === 'adult';
    badge.textContent = isAdult ? '18+ Guard' : 'SFW Guard';
    badge.classList.remove('hidden');
  }
  if (banner) banner.classList.toggle('hidden', !guardLocked);
  if (sendBtn) sendBtn.disabled = guardLocked || isGenerating;
  if (input) input.disabled = guardLocked;
}
const YW_LORE_KEY = 'yw_world_lorebook';

function parseLoreEntries(rawText) {
  return String(rawText || '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const idx = line.indexOf(':');
      if (idx === -1) return null;
      const keys = line.slice(0, idx).split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
      const content = line.slice(idx + 1).trim();
      return keys.length && content ? { keys, content } : null;
    })
    .filter(Boolean);
}

function getTriggeredLoreContext(bot) {
  const entries = [
    ...parseLoreEntries(bot && bot.lorebook),
    ...parseLoreEntries(localStorage.getItem(YW_LORE_KEY) || '')
  ];
  if (!entries.length) return '';

  const recentMsgs = (allChats[activeBotId] || []).slice(-6);
  const haystack = recentMsgs
    .map(m => Array.isArray(m.variants) ? (m.variants[m.activeVariant || 0] || '') : (m.text || ''))
    .join('\n')
    .toLowerCase();

  const matched = entries.filter(entry => entry.keys.some(k => haystack.includes(k)));
  if (!matched.length) return '';

  return 'Triggered Lore: ' + matched.map(m => m.content).join(' | ');
}

function ensureBotRpg(bot) {
  if (!bot.rpg) {
    bot.rpg = {
      bond: 50, // 0 (Hostile) to 100 (Soulmate)
      mood: 'Neutral',
      currency: 0,
      inventory: '',
      quest: '',
      worldTime: 'Day 1 • Evening'
    };
  }
  return bot.rpg;
}

function getBondLabel(val) {
  const n = Number(val) || 0;
  if (n < 15) return 'Hostile';
  if (n < 30) return 'Wary';
  if (n < 50) return 'Acquaintance';
  if (n < 65) return 'Friendly';
  if (n < 80) return 'Close';
  if (n < 92) return 'Devoted';
  return 'Soulmate';
}

function buildSystemPrompt(bot, special = null) {
  const persona = personas.find(p => p.id === activePersonaId);
  const mode = document.getElementById('chatMode').value;
  const modeRules = {
    Tale: 'Balanced, natural storytelling.',
    Passion: 'Deep emotional intensity, romantic tension, vivid feelings.',
    Conqueror: 'Bold, dramatic, dominant energy.',
    Saga: 'Rich, multi-paragraph novel-style responses.',
    Super: 'Sharp psychology, clever wit, deep continuity.'
  }[mode] || 'Balanced storytelling.';

  const pText = persona
    ? `User Persona: ${persona.name} (${persona.role}). Appearance/Backstory: ${persona.desc}`
    : 'User: User';
  const memText = `Location: ${bot.location || 'Unspecified'}. Relationship: ${bot.relation || 'Unspecified'}. Logs: ${bot.logs || 'None'}.`;
  const wRule = whisperEnabled ? 'End with "[Heart Whisper]: " + 1-2 sentences of secret inner thoughts.' : '';
  const ratingRule = appSettings.contentRating === 'adult'
    ? 'Rating: 18+ Mature consenting adults only.'
    : 'Rating: SFW only. Keep romance PG-13 and non-explicit.';

  let extraRule = '';
  if (special === 'goOn') extraRule = 'Continue the scene naturally.';
  if (special === 'webtoon') extraRule = 'Format as a 4-panel Webtoon script: [Panel 1 - Visual & Angle], Dialogue, SFX.';
if (typeof forcedNextSpeakerId !== 'undefined' && forcedNextSpeakerId && String(bot.id).startsWith('grp_')) {
  extraRule += ` Next response MUST be written from ${forcedNextSpeakerId}'s point of view.`;
}

   const loreText = getTriggeredLoreContext(bot);
     const rpg = ensureBotRpg(bot);
  const rpgText = `RPG State — Bond: ${rpg.bond}/100 (${getBondLabel(rpg.bond)}), Mood: ${rpg.mood}, Time: ${rpg.worldTime}, Gold: ${rpg.currency}, Inventory: ${rpg.inventory || 'None'}, Active Quest: ${rpg.quest || 'None'}.`;


  return `You are in "AI YourWorld". ${pText}. Character: ${bot.name}. Lore: ${bot.prompt}. Example Dialogue: ${bot.dialogue || 'Natural'}. ${memText} ${ratingRule} Mode: ${modeRules} ${wRule} ${extraRule} ${loreText} ${rpgText} Stay in character.`;
}


async function runAIRequest(overridePrompt, sysPrompt, onChunk, special = null) {
  const apiKey = document.getElementById('apiKey').value.trim();
  const provider = document.getElementById('provider').value;
  if (!apiKey) {
    alert('Paste your API key in 👤 You & API first!');
    showView('profileView');
    return null;
  }

  const list = allChats[activeBotId] || [];
  const history = list.map(m => ({
    role: m.role,
    text: Array.isArray(m.variants) ? (m.variants[m.activeVariant || 0] || '') : (m.text || '')
  }));

  if (provider === 'gemini') {
    const contents = overridePrompt
      ? [{ role: 'user', parts: [{ text: overridePrompt }] }]
      : history.map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));

    if (!overridePrompt && (contents.length === 0 || contents[contents.length - 1].role !== 'user')) {
      const cue = special === 'webtoon' ? '(Generate a 4-panel Webtoon comic script.)' : '(Continue the scene.)';
      contents.push({ role: 'user', parts: [{ text: cue }] });
    }

    const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse&key=' + encodeURIComponent(apiKey);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents,
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' }
        ]
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error((errData && errData.error && errData.error.message) || `HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        try {
          const json = JSON.parse(line.slice(6));
          const piece = json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts && json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text;
          if (piece) {
            fullText += piece;
            if (onChunk) onChunk(fullText);
          }
        } catch (e) {}
      }
    }
    return fullText;
  }

  const messages = overridePrompt
    ? [{ role: 'system', content: sysPrompt }, { role: 'user', content: overridePrompt }]
    : [{ role: 'system', content: sysPrompt }].concat(history.map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text })));

  if (!overridePrompt && messages[messages.length - 1].role !== 'user') {
    const cue = special === 'webtoon' ? '(Generate a 4-panel Webtoon comic script.)' : '(Continue the scene.)';
    messages.push({ role: 'user', content: cue });
  }

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
    body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data && data.error && data.error.message) || `HTTP ${res.status}`);
  const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!reply) throw new Error('Empty response from API.');
  if (onChunk) onChunk(reply);
  return reply;
}

async function generateReplyChips() {
  const bar = document.getElementById('replyChipsBar');
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot || !bar) return;
  const recent = (allChats[activeBotId] || []).slice(-4).map(m => `${m.role}: ${Array.isArray(m.variants) ? m.variants[m.activeVariant || 0] : m.text}`).join('\n');
  const prompt = `Give 3 short, distinct roleplay reply options (under 8 words each) separated by | for this context:\n${recent}`;
  try {
    const raw = await runAIRequest(prompt, 'Return ONLY 3 short reply options separated by |.', null);
    if (!raw) return;
    const chips = raw.split('|').map(s => s.trim()).filter(Boolean).slice(0, 3);
    renderReplyChips(chips);
  } catch (e) {
    renderReplyChips(['*Smiles softly.* "Tell me more."', 'Wait—what did you mean?', '*Steps closer.*']);
  }
}

async function generateWebtoonImage(promptText) {
  const keyInput = document.getElementById('imageApiKey') || document.getElementById('apiKey');
  const apiKey = keyInput ? keyInput.value.trim() : '';
  if (!apiKey) return null;

  const providerEl = document.getElementById('imageProvider') || document.getElementById('provider');
  const provider = providerEl ? providerEl.value : 'gemini';

  try {
    if (provider === 'gemini') {
      const model = 'gemini-3.1-flash-image';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: { responseModalities: ['IMAGE'] }
        })
      });
      if (!res.ok) {
        console.warn('Gemini image error:', res.status, await res.text().catch(() => ''));
        return null;
      }
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(p => p.inlineData?.data);
      return imgPart
        ? `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`
        : null;
    }

    // Optional OpenAI-compatible images endpoint fallback if you use a proxy/key there
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-image-1',
        prompt: promptText,
        size: '1024x1024'
      })
    });
    if (!res.ok) {
      console.warn('OpenAI image error:', res.status, await res.text().catch(() => ''));
      return null;
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (b64) return `data:image/png;base64,${b64}`;
    return data?.data?.[0]?.url || null;
  } catch (err) {
    console.warn('Webtoon image exception:', err);
    return null;
  }
}
