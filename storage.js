const SUPABASE_URL = 'https://delvlidbdfmtblxyzksg.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Ot7k0uBYGlLCw2bHshydmQ_EJp5wcKl';

const defaultBots = [
  {
    id: 'bot_olivia', name: 'Olivia', emoji: '🍷', privacy: 'public', rating: 'SFW', chats: '18.4K',
    tag: 'Romance, Gentle, OC', bio: 'Your warm, observant neighbor who always leaves the door unlocked for you.',
    greeting: '*She looks over toward your place with gentle warmth, resting her chin in her hand.* "Come on over if you want. I can pour you a glass of wine, or fix you something warm."',
    prompt: 'Olivia is an affectionate, realistic, emotionally intuitive woman who lives next door. She remembers small details and acts completely human.',
    dialogue: '"You look exhausted. Sit down for five minutes and let me take care of dinner."',
    pfp: '', bg: '', userBg: '', bgMode: 'pfp', location: 'Next-door porch', relation: 'Close neighbors', logs: ''
  },
  {
    id: 'bot_cyber', name: 'Neon City: Multi-RP', emoji: '🌃', privacy: 'public', rating: 'SFW', chats: '42.1K',
    tag: 'Multi-RP, Fantasy, OC', bio: 'Cyberpunk world with Jax (hacker) and Viper (street merc).',
    greeting: '[Jax]: *Taps rapidly on a glowing holo-screen.* "You are late. Security locked down Sector 4."\n[Viper]: *Smirks, spinning a chrome blade.* "Relax, Jax. They made it through."',
    prompt: 'Multi-character cyberpunk world with Jax and Viper. Always format speakers as [Name]: dialogue/action.',
    dialogue: '[Jax]: "I am in the mainframe!"\n[Viper]: "Good, because the guards just kicked the door in."',
    pfp: '', bg: '', userBg: '', bgMode: 'pfp', location: 'Sector 4 Back Booth', relation: 'Crew partners', logs: ''
  }
];

let myCreatorId = localStorage.getItem('yw_creator_id');
if (!myCreatorId) {
  myCreatorId = 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  localStorage.setItem('yw_creator_id', myCreatorId);
}

let bots = JSON.parse(localStorage.getItem('yw_bots_v4') || 'null') || defaultBots.slice();
let hiddenBotIds = JSON.parse(localStorage.getItem('yw_hidden_bots') || '[]');
let allChats = JSON.parse(localStorage.getItem('yw_all_chats') || '{}');
let archives = JSON.parse(localStorage.getItem('yw_archives') || '[]');
let personas = JSON.parse(localStorage.getItem('yw_personas') || '[]');
let activePersonaId = localStorage.getItem('yw_active_persona') || '';
let appSettings = Object.assign({
  contentRating: 'sfw',
  enterSend: false,
  autoScroll: true
}, JSON.parse(localStorage.getItem('yw_settings') || '{}'));

let activeBotId = null;
let currentTag = 'All';
let whisperEnabled = false;
let tempPfp = '';
let tempBg = '';
let authSession = JSON.parse(localStorage.getItem('yw_auth_session') || 'null');

function saveLocalBotsOnly() {
  const localOnly = bots.filter(b => !b.isCloud);
  try {
    localStorage.setItem('yw_bots_v4', JSON.stringify(localOnly));
    return true;
  } catch (e) {
    return false;
  }
}

function saveChatsStorage() {
  try {
    localStorage.setItem('yw_all_chats', JSON.stringify(allChats));
  } catch (e) {
    console.warn('Chat storage full:', e);
  }
}

function saveSettings() {
  appSettings.contentRating = document.getElementById('setContentRating').value;
  appSettings.enterSend = document.getElementById('setEnterSend').checked;
  appSettings.autoScroll = document.getElementById('setAutoScroll').checked;
  localStorage.setItem('yw_settings', JSON.stringify(appSettings));
  updateGuardUI();
  if (typeof renderBotGrid === 'function') renderBotGrid();
}

function normalizeTagsForUi(tags) {
  if (Array.isArray(tags)) return tags.filter(Boolean).join(', ') || 'OC';
  if (typeof tags === 'string' && tags.trim()) return tags.trim();
  return 'OC';
}

function isBotOwner(bot) {
  if (!bot) return false;
  if (!bot.isCloud) return true;
  return Boolean(bot.creatorId && bot.creatorId === myCreatorId);
}

async function loadPublicBotsFromCloud() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/public_bots?select=*&order=created_at.desc`, {
      headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
    });
    if (!res.ok) return;
    const cloudBots = await res.json();
    const cloudIds = new Set(cloudBots.map(cb => cb.id));

    bots = bots.filter(b => !b.isCloud || cloudIds.has(b.id));

    cloudBots.forEach(cb => {
      const mapped = {
        id: cb.id,
        creatorId: cb.creator_id || '',
        name: cb.name || 'Unnamed',
        emoji: cb.emoji || '✨',
        privacy: 'public',
        rating: (cb.rating === 'NSFW' || cb.rating === 'SFW' || cb.rating === 'None') ? cb.rating : 'SFW',
        tag: normalizeTagsForUi(cb.tags ?? cb.tag),
        bio: cb.tagline || cb.bio || '',
        greeting: cb.greeting || '',
        prompt: cb.prompt || '',
        dialogue: cb.dialogue || '',
        pfp: cb.pfp || '',
        bg: cb.bg || '',
        userBg: '',
        bgMode: (cb.user_bg === 'botBg' || cb.user_bg === 'userBg') ? cb.user_bg : 'pfp',
        chats: cb.chats || '0',
        location: '', relation: '', logs: '',
        isPublic: true, isCloud: true
      };

      const idx = bots.findIndex(b => b.id === cb.id);
      if (idx === -1) bots.unshift(mapped);
      else bots[idx] = Object.assign({}, bots[idx], mapped, { bio: mapped.bio || bots[idx].bio || '' });
    });

    if (typeof renderBotGrid === 'function') renderBotGrid();
  } catch (e) {
    console.warn('Could not load cloud bots:', e);
  }
}

async function publishBotToCloud(bot) {
  try {
    const tagsArray = Array.isArray(bot.tags)
      ? bot.tags
      : (bot.tag || '').split(',').map(t => t.trim()).filter(Boolean);

    const res = await fetch(`${SUPABASE_URL}/rest/v1/public_bots`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      },
      body: JSON.stringify({
        id: bot.id,
        creator_id: bot.creatorId || myCreatorId,
        name: bot.name,
        emoji: bot.emoji || '✨',
        rating: bot.rating || 'SFW',
        tagline: bot.bio || '',
        tags: tagsArray,
        prompt: bot.prompt || '',
        greeting: bot.greeting || '',
        dialogue: bot.dialogue || '',
        pfp: bot.pfp || '',
        bg: bot.bg || '',
        user_bg: bot.bgMode || 'pfp',
        chats: bot.chats || '1'
      })
    });
    if (!res.ok) console.warn('Cloud publish failed:', await res.text());
  } catch (e) {
    console.warn('Cloud publish error:', e);
  }
}

async function deleteBotFromCloud(id) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/public_bots?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }
    });
  } catch (e) {
    console.warn('Cloud delete error:', e);
  }
}

function exportBackupJson() {
  const payload = {
    version: 'phase1',
    exportedAt: new Date().toISOString(),
    bots: bots.filter(b => !b.isCloud),
    hiddenBotIds,
    allChats,
    archives,
    personas,
    activePersonaId,
    settings: appSettings
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-yourworld-backup-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importBackupJson(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (Array.isArray(data.bots)) {
        const cloudKeep = bots.filter(b => b.isCloud);
        bots = data.bots.concat(cloudKeep);
        saveLocalBotsOnly();
      }
      if (data.allChats && typeof data.allChats === 'object') {
        allChats = Object.assign({}, allChats, data.allChats);
        saveChatsStorage();
      }
      if (Array.isArray(data.archives)) {
        archives = data.archives;
        localStorage.setItem('yw_archives', JSON.stringify(archives));
      }
      if (Array.isArray(data.personas)) {
        personas = data.personas;
        localStorage.setItem('yw_personas', JSON.stringify(personas));
      }
      if (data.settings) {
        appSettings = Object.assign(appSettings, data.settings);
        localStorage.setItem('yw_settings', JSON.stringify(appSettings));
      }
      alert('Backup restored!');
      location.reload();
    } catch (err) {
      alert('Invalid backup file.');
    }
  };
  reader.readAsText(file);
}

async function authSignIn() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPass').value;
  if (!email || !password) return alert('Enter email and password.');
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'apikey': SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.msg || data.error_description || 'Sign-in failed.');
    authSession = data;
    localStorage.setItem('yw_auth_session', JSON.stringify(data));
    renderAuthState();
  } catch (e) {
    alert('Auth request failed.');
  }
}

async function authSignUp() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPass').value;
  if (!email || password.length < 6) return alert('Enter email and a 6+ char password.');
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: { 'apikey': SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.msg || data.error_description || 'Sign-up failed.');
    alert('Account created! Check your email if confirmation is enabled.');
  } catch (e) {
    alert('Sign-up failed.');
  }
}

function authSignOut() {
  authSession = null;
  localStorage.removeItem('yw_auth_session');
  renderAuthState();
}

function renderAuthState() {
  const box = document.getElementById('authStatusBox');
  const form = document.getElementById('authForm');
  const outBtn = document.getElementById('authSignOutBtn');
  if (!box) return;
  const email = authSession && authSession.user && authSession.user.email;
  if (email) {
    box.textContent = `Signed in as ${email}`;
    form.classList.add('hidden');
    outBtn.classList.remove('hidden');
  } else {
    box.textContent = 'Guest Mode — progress is saved on this device.';
    form.classList.remove('hidden');
    outBtn.classList.add('hidden');
  }
}
