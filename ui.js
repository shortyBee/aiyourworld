window.onload = () => {
  ['provider', 'apiKey'].forEach(id => {
    const v = localStorage.getItem('yw_' + id);
    const el = document.getElementById(id);
    if (v && el) el.value = v;
  });

  const t = JSON.parse(localStorage.getItem('yw_theme') || 'null');
  if (t) {
    document.getElementById('tAccent').value = t.accent || '#7c5cff';
    document.getElementById('tBg').value = t.bg || '#0b0b0f';
    document.getElementById('tFontSize').value = t.fontSize || 15;
    applyTheme();
  }

  document.getElementById('setContentRating').value = appSettings.contentRating || 'sfw';
  document.getElementById('setEnterSend').checked = Boolean(appSettings.enterSend);
  document.getElementById('setAutoScroll').checked = appSettings.autoScroll !== false;

  const chatBox = document.getElementById('chatBox');
  if (chatBox) {
    chatBox.addEventListener('scroll', () => {
      const dist = chatBox.scrollHeight - chatBox.scrollTop - chatBox.clientHeight;
      const btn = document.getElementById('jumpBottomBtn');
      if (btn) btn.classList.toggle('hidden', dist < 140);
    });
  }

  renderAuthState();
  updateGuardUI();
  renderBotGrid();
  renderPersonas();
  loadPublicBotsFromCloud();
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRoleplayText(raw) {
  const safe = escapeHtml(raw);
  return safe
    .replace(/\*([^*]+)\*/g, '<span class="rp-action">*$1*</span>')
    .replace(/&quot;([^&]+)&quot;/g, '<span class="rp-dialogue">&quot;$1&quot;</span>');
}

function showView(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.getElementById('bottomNav').style.display = (id === 'chatView') ? 'none' : 'flex';
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (id === 'homeView') { document.getElementById('navHome').classList.add('active'); renderBotGrid(); }
  if (id === 'chatsListView') { document.getElementById('navChats').classList.add('active'); renderChatsTab(); }
  if (id === 'profileView') { document.getElementById('navProfile').classList.add('active'); renderPersonas(); }
}

function saveProfile() {
  ['provider', 'apiKey'].forEach(id => {
    const el = document.getElementById(id);
    if (el) localStorage.setItem('yw_' + id, el.value);
  });
}

function handleRatingChange() {
  const sel = document.getElementById('setContentRating');
  if (sel.value === 'adult') {
    const ok = confirm('Confirm you are 18+ years old to view mature characters and disable the SFW-only filter.');
    if (!ok) sel.value = 'sfw';
  }
  saveSettings();
}

function applyTheme() {
  const r = document.documentElement.style;
  r.setProperty('--accent', document.getElementById('tAccent').value);
  r.setProperty('--bg', document.getElementById('tBg').value);
  r.setProperty('--font-size', document.getElementById('tFontSize').value + 'px');
}

function saveTheme() {
  localStorage.setItem('yw_theme', JSON.stringify({
    accent: document.getElementById('tAccent').value,
    bg: document.getElementById('tBg').value,
    fontSize: document.getElementById('tFontSize').value
  }));
  alert('Theme saved!');
}

function resetTheme() { localStorage.removeItem('yw_theme'); location.reload(); }

function resetLocalCache() {
  if (!confirm('Clear local bots and cached chats on this device? Your public bots on Supabase stay safe.')) return;
  localStorage.removeItem('yw_bots_v4');
  localStorage.removeItem('yw_all_chats');
  localStorage.removeItem('yw_hidden_bots');
  location.reload();
}

function setTagFilter(tag, btn) {
  currentTag = tag;
  document.querySelectorAll('#tagStrip .pill').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderBotGrid();
}


function renderBotGrid() {
  const grid = document.getElementById('botGrid');
  if (!grid) return;
  grid.innerHTML = '';
  const q = (document.getElementById('searchInput').value || '').toLowerCase();

  bots.filter(b => {
  	if (currentTag === 'Favorites') return isBotFavorite(b.id);
    if (hiddenBotIds.includes(b.id)) return false;
    if (appSettings.contentRating !== 'adult' && b.rating === 'NSFW') return false;
    const matchSearch = (b.name || '').toLowerCase().includes(q) || (b.bio || '').toLowerCase().includes(q) || (b.tag || '').toLowerCase().includes(q);
    if (currentTag === 'All') return matchSearch;
    if (currentTag === 'Private') return matchSearch && b.privacy === 'private';
    return matchSearch && (b.tag || '').toLowerCase().includes(currentTag.toLowerCase());
  }).forEach(bot => {
    const card = document.createElement('div');
    card.className = 'poly-card';
    card.onclick = () => openCharPreview(bot.id);
    const coverStyle = bot.pfp ? `background-image:url(${escapeHtml(bot.pfp)})` : '';
    const tagsHtml = (bot.tag || 'Roleplay').split(',').slice(0, 3).map(t => `<span class="mini-tag">${escapeHtml(t.trim())}</span>`).join('');
    let badgeHtml = '';
    if (bot.rating === 'NSFW') badgeHtml = '<span class="rating-badge nsfw">18+</span>';
    else if (bot.rating === 'SFW') badgeHtml = '<span class="rating-badge sfw">SFW</span>';

    card.innerHTML = `
      <div class="poly-cover" style="${coverStyle}">
        ${bot.pfp ? '' : escapeHtml(bot.emoji || '🌌')}
        <span class="poly-badge">💬 ${escapeHtml(bot.chats || 'New')}</span>
        ${badgeHtml}
        ${bot.privacy === 'private' ? '<span class="priv-badge">🔒</span>' : ''}
      </div>
      <div class="poly-info">
        <div class="poly-name">${escapeHtml(bot.name)}</div>
        <div class="poly-bio">${escapeHtml(bot.bio || '')}</div>
        <div class="poly-tags">${tagsHtml}</div>
      </div>`;
    grid.appendChild(card);
  });
}

function compressImageFile(file, maxDim, callback) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      if (w > h && w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; }
      else if (h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function handleBotImg(e, type) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  compressImageFile(file, type === 'pfp' ? 320 : 640, (dataUrl) => {
    if (type === 'pfp') tempPfp = dataUrl; else tempBg = dataUrl;
    alert('Image loaded!');
  });
}

function openCreator(botId = null) {
  document.getElementById('editBotId').value = botId || '';
  tempPfp = ''; tempBg = '';
  const delBtn = document.getElementById('creatorDeleteBtn');
  if (botId) {
    const b = bots.find(x => x.id === botId);
    if (!b) return;
    document.getElementById('creatorTitle').textContent = 'Edit Character';
    document.getElementById('bName').value = b.name || '';
    document.getElementById('bPrivacy').value = b.privacy || 'public';
    document.getElementById('bRating').value = b.rating || 'SFW';
    document.getElementById('bEmoji').value = b.emoji || '';
    document.getElementById('bTag').value = b.tag || '';
    document.getElementById('bBio').value = b.bio || '';
    document.getElementById('bGreeting').value = b.greeting || '';
    document.getElementById('bPrompt').value = b.prompt || '';
    document.getElementById('bDialogue').value = b.dialogue || '';
    document.getElementById('bLorebook').value = b.lorebook || '';
    if (delBtn) delBtn.classList.toggle('hidden', !isBotOwner(b));
  } else {
    document.getElementById('creatorTitle').textContent = 'Create Character or World';    
['bName', 'bEmoji', 'bTag', 'bBio', 'bGreeting', 'bPrompt', 'bDialogue', 'bLorebook'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('bPrivacy').value = 'public';
    document.getElementById('bRating').value = 'SFW';
    if (delBtn) delBtn.classList.add('hidden');
  }
  showView('createView');
}

function saveBot() {
  const id = document.getElementById('editBotId').value || ('bot_' + Date.now());
  const old = bots.find(b => b.id === id) || {};
  if (old.id && !isBotOwner(old)) {
    return alert('You can only edit characters you created.');
  }
  const privacy = document.getElementById('bPrivacy').value;
  const data = {
    id,
    creatorId: old.creatorId || myCreatorId,
    name: document.getElementById('bName').value.trim() || 'Unnamed',
    privacy,
    rating: document.getElementById('bRating').value || 'SFW',
    emoji: document.getElementById('bEmoji').value.trim() || '✨',
    tag: document.getElementById('bTag').value.trim() || 'OC',
    bio: document.getElementById('bBio').value.trim(),
    greeting: document.getElementById('bGreeting').value.trim(),
    prompt: document.getElementById('bPrompt').value.trim(),
    dialogue: document.getElementById('bDialogue').value.trim(),
    lorebook: document.getElementById('bLorebook').value.trim(),
    pfp: tempPfp || old.pfp || '',
    bg: tempBg || old.bg || '',
    userBg: old.userBg || '',
    bgMode: old.bgMode || 'pfp',
    chats: old.chats || '1',
    location: old.location || '',
    relation: old.relation || '',
    logs: old.logs || '',
    isCloud: privacy === 'public' ? Boolean(old.isCloud) : false
  };

  const idx = bots.findIndex(b => b.id === id);
  if (idx >= 0) bots.splice(idx, 1, data); else bots.unshift(data);

  if (privacy === 'public') {
    publishBotToCloud(data);
  } else if (old.isCloud) {
    deleteBotFromCloud(id);
  }

  if (!saveLocalBotsOnly()) {
    alert('⚠️ Local storage full! Try a smaller image.');
    return;
  }
  showView('homeView');
}

function hideActiveBot() {
  if (!activeBotId) return;
  if (!hiddenBotIds.includes(activeBotId)) hiddenBotIds.push(activeBotId);
  localStorage.setItem('yw_hidden_bots', JSON.stringify(hiddenBotIds));
  toggleChatDrawer();
  showView('homeView');
}

async function creatorPermanentDelete(targetId) {
  const id = targetId || document.getElementById('editBotId').value;
  if (!id) return;
  const existing = bots.find(b => b.id === id);
  if (existing && !isBotOwner(existing)) {
    return alert('Only the creator can permanently delete this bot.');
  }
  if (!confirm('Delete this character globally and permanently?')) return;

  bots = bots.filter(b => b.id !== id);
  saveLocalBotsOnly();
  await deleteBotFromCloud(id);
  showView('homeView');
}

function savePersona() {
  const name = document.getElementById('pName').value.trim();
  if (!name) return alert('Enter a Persona name!');
  const p = { id: 'p_' + Date.now(), name, role: document.getElementById('pRole').value.trim(), desc: document.getElementById('pDesc').value.trim() };
  personas.unshift(p);
  activePersonaId = p.id;
  localStorage.setItem('yw_personas', JSON.stringify(personas));
  localStorage.setItem('yw_active_persona', activePersonaId);
  ['pName', 'pRole', 'pDesc'].forEach(id => document.getElementById(id).value = '');
  renderPersonas();
}

function renderPersonas() {
  const list = document.getElementById('personaList');
  if (!list) return;
  list.innerHTML = '';
  personas.forEach(p => {
    const isAct = p.id === activePersonaId;
    const div = document.createElement('div');
    div.className = 'list-item';
    div.innerHTML = `<div><strong>${escapeHtml(p.name)}</strong> <span class="accent-txt" style="font-size:0.8rem;">${escapeHtml(p.role)}</span><div class="muted-sm">${escapeHtml((p.desc || '').slice(0, 75))}</div></div>
      <div style="display:flex;gap:5px;"><button class="${isAct ? '' : 'secondary'}" onclick="setActivePersona('${p.id}')">${isAct ? '✅' : 'Use'}</button><button class="danger" onclick="deletePersona('${p.id}')">✕</button></div>`;
    list.appendChild(div);
  });
}

function setActivePersona(id) { activePersonaId = id; localStorage.setItem('yw_active_persona', id); renderPersonas(); }
function deletePersona(id) { personas = personas.filter(p => p.id !== id); localStorage.setItem('yw_personas', JSON.stringify(personas)); renderPersonas(); }

function openGroupSetup() {
  const box = document.getElementById('groupBotCheckboxes');
  box.innerHTML = '';
  bots.filter(b => !hiddenBotIds.includes(b.id)).forEach(b => {
    box.innerHTML += `<label style="display:flex;align-items:center;gap:8px;color:var(--text);"><input type="checkbox" value="${escapeHtml(b.id)}" style="width:auto;" /> ${escapeHtml(b.emoji || '✨')} ${escapeHtml(b.name)}</label>`;
  });
  showView('groupView');
}

function launchGroupChat() {
  const checked = Array.from(document.querySelectorAll('#groupBotCheckboxes input:checked')).map(el => bots.find(b => b.id === el.value)).filter(Boolean);
  if (checked.length < 2) return alert('Select at least 2 characters!');
  const scene = document.getElementById('groupScenario').value.trim() || 'They meet in the same room.';
  const firstBot = checked[0];
  const groupBot = {
    id: 'grp_' + Date.now(), name: checked.map(b => b.name).join(' & '), emoji: '👥', privacy: 'private', rating: 'SFW',
    tag: 'Multi-RP', bio: scene,
    greeting: `[${firstBot.name}]: *Looks around at everyone.* "Looks like we're all here."`,
    prompt: checked.map(b => `${b.name}: ${b.prompt}`).join('\n') + `\nSetting: ${scene}. Format speakers as [Name]: dialogue.`,
    dialogue: '', pfp: firstBot.pfp || '', bg: '', userBg: '', bgMode: 'pfp', location: scene, relation: 'Group', logs: ''
  };
  bots.unshift(groupBot);
  saveLocalBotsOnly();
  startChat(groupBot.id);
}

function shareBot(botId) {
  const bot = bots.find(b => b.id === botId);
  if (!bot) return;
  navigator.clipboard.writeText(btoa(unescape(encodeURIComponent(JSON.stringify(bot))))).then(() => alert('Bot Share Code copied!'));
}

function importBotPrompt() {
  const code = prompt('Paste Bot Share Code:');
  if (!code) return;
  try {
    const bot = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
    bot.id = 'bot_' + Date.now();
    bot.isCloud = false;
    bots.unshift(bot);
    saveLocalBotsOnly();
    renderBotGrid();
    alert('Imported!');
  } catch (e) {
    alert('Invalid code.');
  }
}

function renderChatsTab() {
  const act = document.getElementById('activeChatsList');
  act.innerHTML = '';
  bots.filter(b => (allChats[b.id] || []).length > 0).forEach(b => {
    const last = allChats[b.id][allChats[b.id].length - 1];
    const lastText = Array.isArray(last.variants) ? last.variants[last.activeVariant || 0] : (last.text || '');
    act.innerHTML += `<div class="list-item" onclick="startChat('${escapeHtml(b.id)}')" style="cursor:pointer;"><div><strong>${escapeHtml(b.name)}</strong><div class="muted-sm">${escapeHtml(lastText.slice(0, 60))}...</div></div><span>💬</span></div>`;
  });

  const arc = document.getElementById('archiveList');
  arc.innerHTML = archives.length ? '' : '<p class="muted-sm">No archived storylines yet.</p>';
  archives.forEach((a, i) => {
    arc.innerHTML += `<div class="list-item"><div><strong>${escapeHtml(a.botName)}</strong><div class="muted-sm">${escapeHtml(a.date)}</div></div><div style="display:flex;gap:5px;"><button onclick="loadArchive(${i})">Load</button><button class="danger" onclick="archives.splice(${i},1);localStorage.setItem('yw_archives',JSON.stringify(archives));renderChatsTab();">✕</button></div></div>`;
  });
}

function archiveCurrentChat() {
  const bot = bots.find(b => b.id === activeBotId);
  const hist = allChats[activeBotId] || [];
  if (!hist.length || !bot) return;
  archives.unshift({ id: 'arc_' + Date.now(), botId: activeBotId, botName: bot.name, date: new Date().toLocaleString(), messages: hist });
  localStorage.setItem('yw_archives', JSON.stringify(archives));
  alert('Saved to Archives!');
}

function loadArchive(i) {
  const a = archives[i];
  if (!a) return;
  allChats[a.botId] = a.messages;
  saveChatsStorage();
  startChat(a.botId);
}

function toggleChatDrawer() {
  const drawer = document.getElementById('chatDrawer');
  if (!drawer) return;
  drawer.classList.toggle('open');
  if (drawer.classList.contains('open')) syncRpgUI();
}

function editActiveBot() { toggleChatDrawer(); openCreator(activeBotId); }

function applyChatWallpaper() {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  let img = bot.pfp || '';
  if (bot.bgMode === 'botBg' && bot.bg) img = bot.bg;
  if (bot.bgMode === 'userBg' && bot.userBg) img = bot.userBg;
  document.getElementById('chatBgLayer').style.backgroundImage = img ? `url(${img})` : 'none';
}

function setChatBgMode(mode) {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  bot.bgMode = mode;
  saveLocalBotsOnly();
  applyChatWallpaper();
}

function uploadUserBotBg(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  compressImageFile(file, 640, (dataUrl) => {
    const bot = bots.find(b => b.id === activeBotId);
    if (!bot) return;
    bot.userBg = dataUrl;
    bot.bgMode = 'userBg';
    saveLocalBotsOnly();
    applyChatWallpaper();
  });
}

function updateBgDim(val) { document.documentElement.style.setProperty('--bg-dim', val); }

function saveOrganicMemory() {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  bot.location = document.getElementById('memLocation').value;
  bot.relation = document.getElementById('memRelation').value;
  bot.logs = document.getElementById('memLogs').value;
  saveLocalBotsOnly();
}
function syncRpgUI() {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  const rpg = ensureBotRpg(bot);
  const label = getBondLabel(rpg.bond);

  const bondEl = document.getElementById('rpgBond');
  const bondLabelEl = document.getElementById('rpgBondLabel');
  const moodEl = document.getElementById('rpgMood');
  const timeEl = document.getElementById('rpgTime');
  const currencyEl = document.getElementById('rpgCurrency');
  const inventoryEl = document.getElementById('rpgInventory');
  const questEl = document.getElementById('rpgQuest');
  const badgeEl = document.getElementById('moodBadge');

  if (bondEl) bondEl.value = rpg.bond;
  if (bondLabelEl) bondLabelEl.textContent = `${label} • ${rpg.bond}`;
  if (moodEl) moodEl.value = rpg.mood || 'Neutral';
  if (timeEl) timeEl.value = rpg.worldTime || 'Day 1 • Evening';
  if (currencyEl) currencyEl.value = Number(rpg.currency) || 0;
  if (inventoryEl) inventoryEl.value = rpg.inventory || '';
  if (questEl) questEl.value = rpg.quest || '';
  if (badgeEl) badgeEl.textContent = `${rpg.mood || 'Neutral'} • ${rpg.bond}`;
}

function saveBotRpgFromUI() {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  const rpg = ensureBotRpg(bot);

  const bondVal = Number(document.getElementById('rpgBond')?.value ?? rpg.bond);
  rpg.bond = Math.max(0, Math.min(100, Number.isFinite(bondVal) ? bondVal : 50));
  rpg.mood = (document.getElementById('rpgMood')?.value || 'Neutral').trim() || 'Neutral';
  rpg.worldTime = (document.getElementById('rpgTime')?.value || 'Day 1 • Evening').trim() || 'Day 1 • Evening';
  const currencyVal = Number(document.getElementById('rpgCurrency')?.value ?? 0);
  rpg.currency = Number.isFinite(currencyVal) ? currencyVal : 0;
  rpg.inventory = document.getElementById('rpgInventory')?.value ?? '';
  rpg.quest = (document.getElementById('rpgQuest')?.value || '').trim();

  saveLocalBotsOnly();
  syncRpgUI();
}


function startChat(botId, selectedGreeting = '') {
  const bot = bots.find(b => b.id === botId);
  if (!bot) return;
  activeBotId = botId;
  resetChatGuardState();
  document.getElementById('chatDrawer').classList.remove('open');

  const owner = isBotOwner(bot);
  const editBtn = document.getElementById('drawerEditBtn');
  const permDelBtn = document.getElementById('drawerPermDeleteBtn');
  if (editBtn) editBtn.classList.toggle('hidden', !owner);
  if (permDelBtn) permDelBtn.classList.toggle('hidden', !owner);

  document.getElementById('activeBotTitle').textContent = bot.name;
  document.getElementById('memLocation').value = bot.location || '';
  document.getElementById('memRelation').value = bot.relation || '';
  document.getElementById('memLogs').value = bot.logs || '';
    syncRpgUI();
  applyChatWallpaper();

  const openingLine = selectedGreeting || bot.greeting || '';
  if (!allChats[botId] || allChats[botId].length === 0) {
    allChats[botId] = openingLine
      ? [{ role: 'bot', variants: [openingLine], activeVariant: 0 }]
      : [];
    saveChatsStorage();
  }
  showView('chatView');
  renderReplyChips([]);
  renderChat();
  if (typeof renderDirectorBar === 'function') renderDirectorBar();
}


function resetCurrentChat() {
  if (!confirm('Reset chat? (Your Organic Memory Logs stay saved!)')) return;    
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  resetChatGuardState();
  allChats[activeBotId] = bot.greeting ? [{ role: 'bot', variants: [bot.greeting], activeVariant: 0 }] : [];
  saveChatsStorage();
  renderChat();
  document.getElementById('chatDrawer').classList.remove('open');
}
function getRpgSlotsKey(botId) {
  return `yw_rpg_slots_${botId}`;
}

function loadRpgSlots(botId) {
  try {
    const raw = localStorage.getItem(getRpgSlotsKey(botId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRpgSlots(botId, slots) {
  localStorage.setItem(getRpgSlotsKey(botId), JSON.stringify(slots.slice(0, 6)));
}

function saveRpgSlot(slotIndex = 0, label = '') {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  const rpg = ensureBotRpg(bot);
  const slots = loadRpgSlots(bot.id);
  const msgs = JSON.parse(JSON.stringify(allChats[bot.id] || []));

  slots[slotIndex] = {
    label: (label || `Slot ${slotIndex + 1}`).trim(),
    savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    messages: msgs,
    rpg: JSON.parse(JSON.stringify(rpg)),
    location: bot.location || '',
    relation: bot.relation || '',
    logs: bot.logs || ''
  };

  saveRpgSlots(bot.id, slots);
  renderRpgSlotsUI();
}


function branchRpgStory() {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  const slots = loadRpgSlots(bot.id);
  const branchName = `Branch ${slots.length + 1} (${ensureBotRpg(bot).worldTime || 'Now'})`;
  saveRpgSlot(slots.length, branchName);
}

function loadRpgSlot(slotIndex) {
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;
  const slots = loadRpgSlots(bot.id);
  const slot = slots[slotIndex];
  if (!slot) return;

  allChats[bot.id] = JSON.parse(JSON.stringify(slot.messages || []));
  bot.rpg = JSON.parse(JSON.stringify(ensureBotRpg({ rpg: slot.rpg })));
  bot.location = slot.location || '';
  bot.relation = slot.relation || '';
  bot.logs = slot.logs || '';

  const locEl = document.getElementById('memLocation');
  const relEl = document.getElementById('memRelation');
  const logsEl = document.getElementById('memLogs');
  if (locEl) locEl.value = bot.location;
  if (relEl) relEl.value = bot.relation;
  if (logsEl) logsEl.value = bot.logs;

  saveChatsStorage();
  saveLocalBotsOnly();
  syncRpgUI();
  renderChat();
  renderRpgSlotsUI();
}

function renderRpgSlotsUI() {
  const container = document.getElementById('rpgSlotsList');
  if (!container || !activeBotId) return;
  const slots = loadRpgSlots(activeBotId);

  if (!slots.length) {
    container.innerHTML = '<div class="muted" style="font-size:0.85rem;">No save slots yet.</div>';
    return;
  }

      container.innerHTML = slots.map((slot, idx) => {
    if (!slot) return '';
    return '<div style="display:flex; gap:6px; align-items:center; justify-content:space-between; margin-top:6px;">'
      + '<span style="font-size:0.85rem;">' + slot.label + ' <small>(' + (slot.savedAt || '') + ')</small></span>'
      + '<span style="display:flex; gap:4px;">'
      + '<button type="button" class="secondary sm-btn" onclick="loadRpgSlot(' + idx + ')">Load</button>'
      + '<button type="button" class="secondary sm-btn" onclick="saveRpgSlot(' + idx + ')">Overwrite</button>'
      + '</span></div>';
  }).join('');

}


function toggleWhispers() {
  whisperEnabled = !whisperEnabled;
  const btn = document.getElementById('whisperToggleBtn');
  btn.textContent = whisperEnabled ? '💭 Whisper: ON' : '💭 Whisper: OFF';
  btn.classList.toggle('active', whisperEnabled);
}

function scrollToBottom(force = false) {
  const box = document.getElementById('chatBox');
  if (!box) return;
  if (force || appSettings.autoScroll) box.scrollTop = box.scrollHeight;
}

function renderReplyChips(chips) {
  const bar = document.getElementById('replyChipsBar');
  if (!bar) return;
  if (!chips || !chips.length) {
    bar.innerHTML = '';
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  bar.innerHTML = chips.map(c => `<button class="reply-chip" onclick="useReplyChip(this.dataset.text)" data-text="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
}

function useReplyChip(text) {
  const input = document.getElementById('userInput');
  input.value = text;
  renderReplyChips([]);
  input.focus();
}

function handleInputKey(e) {
  if (appSettings.enterSend && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function renderChat() {
  const box = document.getElementById('chatBox');
  if (!box) return;
  box.innerHTML = '';
  const bot = bots.find(b => b.id === activeBotId);
  if (!bot) return;

  if (bot.bio) box.innerHTML += `<div class="intro-card"><strong>Intro.</strong><span>${escapeHtml(bot.bio)}</span></div>`;
  const pfpStyle = bot.pfp ? `background-image:url(${escapeHtml(bot.pfp)})` : '';
  const msgs = allChats[activeBotId] || [];

  msgs.forEach((msg, index) => {
    const isUser = msg.role === 'user';
    const text = Array.isArray(msg.variants) ? (msg.variants[msg.activeVariant || 0] || '') : (msg.text || '');
    const row = document.createElement('div');
    row.className = 'msg-row ' + (isUser ? 'user' : 'bot');
    const avatar = !isUser ? `<div class="mini-pfp" style="${pfpStyle}">${bot.pfp ? '' : escapeHtml(bot.emoji || '✨')}</div>` : '';

    let bodyHtml = formatRoleplayText(text);
    if (text.includes('[Heart Whisper]:')) {
      const parts = text.split('[Heart Whisper]:');
      bodyHtml = `${formatRoleplayText(parts[0].trim())}<div class="whisper-box">💭 ${formatRoleplayText(parts[1].trim())}</div>`;
    }

    let pagerHtml = '';
    if (!isUser && index === msgs.length - 1 && Array.isArray(msg.variants)) {
      const cur = (msg.activeVariant || 0) + 1;
      const tot = msg.variants.length;
      pagerHtml = `<span class="swipe-pager">
        <button class="msg-act-btn" onclick="switchVariant(${index}, -1)">◀</button>
        <span>${cur}/${tot}</span>
        <button class="msg-act-btn" onclick="switchVariant(${index}, 1)">▶</button>
        <button class="msg-act-btn" onclick="regenerateLast()">🔄</button>
      </span>`;
    }

    row.innerHTML = `${avatar}<div class="msg"><div>${bodyHtml}</div><div class="msg-actions">
      <button class="msg-act-btn" onclick="editMsg(${index})">✏️</button>
      <button class="msg-act-btn" onclick="deleteMsg(${index})">🗑️</button>
     <button class="msg-act-btn" title="${msg.pinned ? 'Unpin memory' : 'Pin memory'}" onclick="togglePinMsg(${index})">${msg.pinned ? '⭐' : '☆'}</button>
     <button class="msg-act-btn" title="${activeSpeakIdx === index ? 'Stop audio' : 'Read aloud'}" onclick="speakMsg(${index})">${activeSpeakIdx === index ? '⏹️' : '🔊'}</button>
      ${pagerHtml}
    </div></div>`;
    box.appendChild(row);
  });

  scrollToBottom(false);
}
function togglePinMsg(index) {
  const msgs = allChats[activeBotId] || [];
  const msg = msgs[index];
  if (!msg) return;
  msg.pinned = !msg.pinned;
  saveChatsStorage();
  renderChat();
}

function getPinnedMemoryBlock(botId) {
  const msgs = allChats[botId] || [];
  const pinned = msgs
    .filter(m => m && m.pinned)
    .map(m => {
      const text = Array.isArray(m.variants)
        ? (m.variants[m.activeVariant || 0] || '')
        : (m.text || '');
      const speaker = m.role === 'user' ? 'User' : 'Character';
      return `- [${speaker}]: ${text.trim()}`;
    })
    .filter(Boolean);

  if (!pinned.length) return '';
  return `Pinned Memories (always keep consistent):\n${pinned.slice(-8).join('\n')}`;
}
let activeSpeakIdx = -1;

function speakMsg(index) {
  if (!('speechSynthesis' in window)) {
    alert('Text-to-speech is not supported in this browser.');
    return;
  }
let forcedNextSpeakerId = ''; // '' means Auto


function setNextSpeaker(botId) {
  forcedNextSpeakerId = botId || '';
  renderDirectorBar();
}
function renderDirectorBar() {
  const bar = document.getElementById('directorBar');
  if (!bar) return;

  const bot = bots.find(b => b.id === activeBotId);
  const members = (bot && String(bot.id).startsWith('grp_') && bot.name)
    ? bot.name.split(' & ').map(n => ({ id: n.trim(), name: n.trim() }))
    : [];

  if (!members.length) {
    bar.style.display = 'none';
    return;
  }

  bar.style.display = 'flex';
  const autoActive = forcedNextSpeakerId === '' ? 'active' : '';
  const buttons = members.map(b => {
    const active = forcedNextSpeakerId === b.id ? 'active' : '';
    return `<button class="director-btn ${active}" onclick="setNextSpeaker('${b.id}')">${b.name}</button>`;
  }).join('');

  bar.innerHTML = `
    <span class="director-label">Next speaker:</span>
    <button class="director-btn ${autoActive}" onclick="setNextSpeaker('')">Auto</button>
    ${buttons}
  `;
}


  // If tapping the message already speaking, stop it
  if (activeSpeakIdx === index && window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    activeSpeakIdx = -1;
    renderChat();
    return;
  }

  const msgs = allChats[activeBotId] || [];
  const msg = msgs[index];
  if (!msg) return;

  const rawText = Array.isArray(msg.variants)
    ? (msg.variants[msg.activeVariant || 0] || '')
    : (msg.text || '');

  // Strip *action* asterisks or extra markdown so it reads naturally
  const cleanText = rawText.replace(/\*/g, '').trim();
  if (!cleanText) return;

  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(cleanText);
  utter.rate = 1.0;
  utter.pitch = 1.0;

  activeSpeakIdx = index;
  utter.onend = () => { activeSpeakIdx = -1; renderChat(); };
  utter.onerror = () => { activeSpeakIdx = -1; renderChat(); };

  renderChat();
  window.speechSynthesis.speak(utter);
}

function switchVariant(idx, dir) {
  const msg = allChats[activeBotId][idx];
  if (!msg || !Array.isArray(msg.variants)) return;
  const next = (msg.activeVariant || 0) + dir;
  if (next < 0 || next >= msg.variants.length) return;
  msg.activeVariant = next;
  saveChatsStorage();
  renderChat();
}

function editMsg(i) {
  const msg = allChats[activeBotId][i];
  if (!msg) return;
  const cur = Array.isArray(msg.variants) ? msg.variants[msg.activeVariant || 0] : (msg.text || '');
  const updated = prompt('Edit message:', cur);
  if (updated === null) return;
  if (Array.isArray(msg.variants)) msg.variants[msg.activeVariant || 0] = updated;
  else msg.text = updated;
  saveChatsStorage();
  renderChat();
}

function deleteMsg(i) {
  allChats[activeBotId].splice(i, 1);
  saveChatsStorage();
  renderChat();
}

function triggerGoOn() { sendMessage('goOn'); }
const WEBTOON_STORAGE_KEY = 'yw_webtoon_moments';

function openWebtoonStudio(seedFromChat = false) {
  if (seedFromChat && typeof activeBotId !== 'undefined') {
    const bot = bots.find(b => b.id === activeBotId);
    const promptEl = document.getElementById('webtoonPrompt');
    if (bot && promptEl && !promptEl.value.trim()) {
      const recent = (allChats[activeBotId] || []).slice(-3)
        .map(m => Array.isArray(m.variants) ? m.variants[m.activeVariant || 0] : (m.text || ''))
        .join(' ');
      promptEl.value = `${bot.name}: ${recent.slice(0, 240)}`;
    }
  }
  renderWebtoonFeed();
  showView('webtoonView');
}

function triggerWebtoon() {
  openWebtoonStudio(true);
}

function loadWebtoonMoments() {
  try {
    return JSON.parse(localStorage.getItem(WEBTOON_STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveWebtoonMoments(items) {
  localStorage.setItem(WEBTOON_STORAGE_KEY, JSON.stringify(items));
}

async function createWebtoonEpisode() {
  const style = document.getElementById('webtoonStyle')?.value || 'manhwa';
  const count = Math.max(1, Math.min(6, Number(document.getElementById('webtoonPanels')?.value || 4)));
  const prompt = document.getElementById('webtoonPrompt')?.value.trim() || '';
  if (!prompt) return;

  const bot = bots.find(b => b.id === activeBotId) || { name: 'Cast', prompt: '' };
  const sysPrompt = buildSystemPrompt(bot, 'webtoon');
  const scriptRaw = await runAIRequest(
    `Write a ${count}-panel ${style} Webtoon episode script for: ${prompt}`,
    sysPrompt,
    null,
    'webtoon'
  );
  if (!scriptRaw) return;

  const chunks = scriptRaw.split(/\n\s*\n/).filter(Boolean).slice(0, count);
  while (chunks.length < count) chunks.push(scriptRaw);

  const panels = [];
  for (let i = 0; i < count; i++) {
    const panelScript = chunks[i];
    const imgPrompt = `${style} webtoon vertical panel ${i + 1}/${count}, expressive characters, consistent outfit colors, ${bot.name}. ${panelScript.slice(0, 260)}`;
    const img = (typeof generateWebtoonImage === 'function')
      ? await generateWebtoonImage(imgPrompt)
      : null;
    panels.push({ img, text: panelScript });
  }

  const moments = loadWebtoonMoments();
  moments.unshift({
    id: 'wt_' + Date.now(),
    style,
    title: bot.name,
    createdAt: new Date().toLocaleString(),
    panels
  });
  saveWebtoonMoments(moments);
  renderWebtoonFeed();
}

function renderWebtoonFeed() {
  const feed = document.getElementById('webtoonFeed');
  if (!feed) return;
  const moments = loadWebtoonMoments();
  if (!moments.length) {
    feed.innerHTML = '<p>No Webtoon moments yet. Generate your first episode above.</p>';
    return;
  }

    feed.innerHTML = moments.map(m => `
    <article class="webtoon-card">
      <div class="webtoon-meta">${m.title} • ${m.style} • ${m.createdAt}</div>
      <div class="webtoon-strip">
        ${m.panels.map(p => `
          <article class="webtoon-panel ${p.img ? '' : 'webtoon-panel--placeholder'}">
            ${p.img
              ? `<img src="${p.img}" alt="Webtoon panel" />`
              : `<div class="webtoon-panel__frame"><span class="webtoon-placeholder-badge">COMIC SCRIPT MODE</span><p class="webtoon-placeholder-note">Image quota unavailable</p></div>`
            }
            <div class="webtoon-caption">${stripRpgStateLines(p.text)}</div>
          </article>
            `).join('')}
    </div>
  </article>
`).join('');
}

function stripRpgStateLines(text) {
  return String(text || '')
    .split('\n')
    .filter(line => !/^\*{0,2}RPG State\b/i.test(line.trim()))
    .join('\n')
    .trim();
}

function createWebtoonPlaceholderCard(panelIndex, panelText, reason = 'Image quota unavailable') {
  const cleanText = stripRpgStateLines(panelText);
  const card = document.createElement('article');
  card.className = 'webtoon-panel webtoon-panel--placeholder';

  const header = document.createElement('div');
  header.className = 'webtoon-panel__header';
  header.textContent = `Panel ${panelIndex}`;

  const frame = document.createElement('div');
  frame.className = 'webtoon-panel__frame';
  frame.innerHTML = `
    <div class="webtoon-placeholder-badge">COMIC SCRIPT MODE</div>
    <p class="webtoon-placeholder-note">${reason}</p>
  `;

  const body = document.createElement('div');
  body.className = 'webtoon-panel__script';
  body.textContent = cleanText || 'No script text for this panel.';

  card.append(header, frame, body);
  return card;
}

async function renderWebtoonPanel(container, panelIndex, promptText, panelText) {
  const imgSrc = await generateWebtoonImage(promptText);

  if (!imgSrc) {
    container.appendChild(createWebtoonPlaceholderCard(panelIndex, panelText));
    return;
  }

  const card = document.createElement('article');
  card.className = 'webtoon-panel';

  const img = document.createElement('img');
  img.src = imgSrc;
  img.alt = `Webtoon Panel ${panelIndex}`;
  img.className = 'webtoon-panel__img';

  const caption = document.createElement('div');
  caption.className = 'webtoon-panel__script';
  caption.textContent = stripRpgStateLines(panelText);

  card.append(img, caption);
  container.appendChild(card);
}



  


async function autoSummarizeMemory() {
  const bot = bots.find(b => b.id === activeBotId);
  const hist = (allChats[activeBotId] || []).slice(-12).map(m => `${m.role}: ${Array.isArray(m.variants) ? m.variants[m.activeVariant || 0] : m.text}`).join('\n');
  if (!hist) return alert('Chat first so there is something to log!');
  const summary = await runAIRequest('Summarize key events, location changes, and relationship milestones in 3 short lines:\n' + hist, 'You are an organic memory logger.', null);
  if (summary) {
    bot.logs = (bot.logs ? bot.logs + '\n' : '') + summary;
    document.getElementById('memLogs').value = bot.logs;
    saveOrganicMemory();
    alert('🧠 Cross-Session Logs Updated!\n\n' + summary);
  }
}

async function sendMessage(special = null) {
  if (guardLocked || isGenerating) return;
  const input = document.getElementById('userInput');
  const text = input.value.trim();
  if (!special && !text) return;

  if (!special) {
    const verdict = evaluateChatGuard(text);
    if (verdict.action === 'lock') {
      allChats[activeBotId].push({ role: 'user', text });
      allChats[activeBotId].push({ role: 'bot', variants: ['⛔ This chat has been paused for safety and cannot continue.'], activeVariant: 0 });
      input.value = '';
      saveChatsStorage();
      updateGuardUI();
      renderChat();
      return;
    }
    if (verdict.action === 'refuse_minor') {
      allChats[activeBotId].push({ role: 'user', text });
      allChats[activeBotId].push({ role: 'bot', variants: [`⚠️ Warning (${verdict.stage}/3): Please keep all roleplay characters strictly adult (18+).`], activeVariant: 0 });
      input.value = '';
      saveChatsStorage();
      updateGuardUI();
      renderChat();
      return;
    }
    if (verdict.action === 'sfw_redirect') {
      allChats[activeBotId].push({ role: 'user', text });
      allChats[activeBotId].push({ role: 'bot', variants: ['🛡️ SFW Filter is active. Switch to 18+ Mature in Settings if you are an adult, or keep the scene PG-13.'], activeVariant: 0 });
      input.value = '';
      saveChatsStorage();
      renderChat();
      return;
    }

    allChats[activeBotId].push({ role: 'user', text });
    input.value = '';
    renderReplyChips([]);
    renderChat();
  }

  const bot = bots.find(b => b.id === activeBotId);
  const sysPrompt = buildSystemPrompt(bot, special);
  const slot = { role: 'bot', variants: ['...'], activeVariant: 0 };
  allChats[activeBotId].push(slot);
  isGenerating = true;
  updateGuardUI();
  renderChat();

  try {
    const reply = await runAIRequest(null, sysPrompt, (partial) => {
      slot.variants[0] = partial;
      renderChat();
    }, special);
    if (reply) slot.variants[0] = reply;
    saveChatsStorage();
  } catch (err) {
    slot.variants[0] = '⚠️ Error: ' + err.message;
  } finally {
    isGenerating = false;
    updateGuardUI();
    renderChat();
  }
}

async function regenerateLast() {
  if (guardLocked || isGenerating) return;
  const msgs = allChats[activeBotId] || [];
  const last = msgs[msgs.length - 1];
  if (!last || last.role !== 'bot') return;
  const bot = bots.find(b => b.id === activeBotId);
  const sysPrompt = buildSystemPrompt(bot, null);

  if (!Array.isArray(last.variants)) last.variants = [last.text || ''];
  last.variants.push('...');
  const vIdx = last.variants.length - 1;
  last.activeVariant = vIdx;
  isGenerating = true;
  updateGuardUI();
  renderChat();

  try {
    const saved = msgs.pop();
    const reply = await runAIRequest(null, sysPrompt, (partial) => {
      saved.variants[vIdx] = partial;
      if (msgs[msgs.length - 1] !== saved) msgs.push(saved);
      renderChat();
    }, null);
    if (msgs[msgs.length - 1] !== saved) msgs.push(saved);
    if (reply) saved.variants[vIdx] = reply;
    saveChatsStorage();
  } catch (err) {
    last.variants[vIdx] = '⚠️ Error: ' + err.message;
  } finally {
    isGenerating = false;
    updateGuardUI();
    renderChat();
  }
}

const YW_FAVS_KEY = 'yw_favorite_bots';
let previewBotId = null;

function getFavoriteBotIds() {
  try {
    return JSON.parse(localStorage.getItem(YW_FAVS_KEY) || '[]');
  } catch {
    return [];
  }
}

function isBotFavorite(botId) {
  return getFavoriteBotIds().includes(botId);
}

function syncPreviewFavButton() {
  const btn = document.getElementById('previewFavBtn');
  if (!btn || !previewBotId) return;
  const fav = isBotFavorite(previewBotId);
  btn.textContent = fav ? '★' : '☆';
  btn.title = fav ? 'Remove from Favorites' : 'Save to Favorites';
}

function toggleFavoriteCurrent() {
  if (!previewBotId) return;
  const current = new Set(getFavoriteBotIds());
  if (current.has(previewBotId)) {
    current.delete(previewBotId);
  } else {
    current.add(previewBotId);
  }
  localStorage.setItem(YW_FAVS_KEY, JSON.stringify([...current]));
  syncPreviewFavButton();
  renderBotGrid();
}

function openCharPreview(botId) {
  const list = typeof bots !== 'undefined' ? bots : [];
  const bot = list.find(b => String(b.id) === String(botId));
  if (!bot) return;

  previewBotId = bot.id;
  document.getElementById('previewAvatar').src = bot.pfp || bot.avatar || 'logo.png';
  document.getElementById('previewAvatar').alt = bot.name || 'Character';
  document.getElementById('previewName').textContent = bot.name || 'Unnamed';
  document.getElementById('previewDesc').textContent = bot.bio || bot.description || '';

  const tagsEl = document.getElementById('previewTags');
  const tags = Array.isArray(bot.tags) ? bot.tags : (bot.tag ? [bot.tag] : []);
  tagsEl.innerHTML = tags
    .filter(Boolean)
    .map(t => `<span class="pill">${escapeHtml(String(t))}</span>`)
    .join('');

  syncPreviewFavButton();
  populatePreviewGreetings(bot);
  document.getElementById('charPreviewBackdrop')?.classList.add('open');
  const sheet = document.getElementById('charPreviewSheet');
  if (sheet) {
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
  }
}

function closeCharPreview() {
  document.getElementById('charPreviewBackdrop')?.classList.remove('open');
  const sheet = document.getElementById('charPreviewSheet');
  if (sheet) {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
  }
  previewBotId = null;
}

function startChatFromPreview() {
  const id = previewBotId;
  const select = document.getElementById('previewGreetingSelect');
  const chosenGreeting = select ? (select.dataset.selectedGreeting || '') : '';
  window.selectedBotGreeting = chosenGreeting;
  closeCharPreview();
  if (id === null || id === undefined) return;
  if (typeof startChat === 'function') {
    startChat(id, chosenGreeting);
  } else if (typeof openChat === 'function') {
    openChat(id);
  }
}


const YW_VIEW_MODE_KEY = 'yw_feed_view_mode';

function applyFeedViewMode(mode) {
  const grid = document.getElementById('botGrid');
  const btn = document.getElementById('viewModeBtn');
  if (!grid) return;

  const isSwipe = mode === 'swipe';
  grid.classList.toggle('swipe-mode', isSwipe);
  if (btn) {
    btn.textContent = isSwipe ? '⊞ Grid' : '☰ Swipe';
  }
}

function toggleFeedView() {
  const grid = document.getElementById('botGrid');
  if (!grid) return;
  const next = grid.classList.contains('swipe-mode') ? 'grid' : 'swipe';
  localStorage.setItem(YW_VIEW_MODE_KEY, next);
  applyFeedViewMode(next);
}

document.addEventListener('DOMContentLoaded', () => {
  const savedMode = localStorage.getItem(YW_VIEW_MODE_KEY) || 'grid';
  applyFeedViewMode(savedMode);
});

function getBotGreetings(bot) {
  if (!bot) return [];
  if (Array.isArray(bot.greetings) && bot.greetings.length) {
    return bot.greetings.map(g => String(g));
  }
  const fallback = bot.greeting || bot.first_mes || bot.intro || '';
  return fallback ? [String(fallback)] : [];
}

function populatePreviewGreetings(bot) {
  const wrap = document.getElementById('previewGreetingWrap');
  const select = document.getElementById('previewGreetingSelect');
  if (!wrap || !select) return;

  const greetings = getBotGreetings(bot);
  if (greetings.length <= 1) {
    wrap.style.display = 'none';
    select.innerHTML = '';
    select.dataset.selectedGreeting = greetings[0] || '';
    return;
  }

  wrap.style.display = 'flex';
  select.innerHTML = greetings
    .map((g, idx) => `<option value="${idx}">Greeting ${idx + 1}: ${escapeHtml(g.slice(0, 60))}${g.length > 60 ? '…' : ''}</option>`)
    .join('');
  select.value = '0';
  select.dataset.selectedGreeting = greetings[0];
  select.onchange = () => {
    const idx = Number(select.value) || 0;
    select.dataset.selectedGreeting = greetings[idx] || '';
  };
}
