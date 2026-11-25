// Menu, Loadout Console, HUD & Modal Controller

import { GAME_MODES, RANKS, getRankForScore } from '../shared/constants.js';
import { CAMPAIGNS, MAPS } from '../shared/maps.js';
import { WEAPONS, WEAPONS_BY_SLOT } from '../shared/weapons.js';
import { drawWeaponSideProfile } from './renderer.js';

export class GameUI {
  constructor({ profile, onSaveProfile, onLaunchMatch, onReturnToMenu, onSwitchSlot }) {
    this.profile = profile;
    this.onSaveProfile = onSaveProfile;
    this.onLaunchMatch = onLaunchMatch;
    this.onReturnToMenu = onReturnToMenu;
    this.onSwitchSlot = onSwitchSlot;

    this.selectedTab = CAMPAIGNS[0].id; // or 'multiplayer'
    this.selectedMissionIdx = 0;
    this.hasAutoDetectedServer = false;

    this.cacheDom();
    this.buildCartridgeBelt();
    this.bindEvents();
    this.renderAllMenu();
  }

  cacheDom() {
    this.menuScreen = document.getElementById('menu-screen');
    this.battleScreen = document.getElementById('battle-screen');
    this.campaignNav = document.getElementById('campaign-nav');
    this.missionTabs = document.getElementById('mission-tabs');
    this.playerNameInput = document.getElementById('player-name-input');
    this.dossierTitle = document.getElementById('dossier-title');
    this.dossierRank = document.getElementById('dossier-rank');
    this.dossierStory = document.getElementById('dossier-story');
    this.dossierTip = document.getElementById('dossier-tip');
    this.wepDescBanner = document.getElementById('wep-desc-banner');

    this.mpConfigPanel = document.getElementById('mp-config-panel');
    this.mpModeSelect = document.getElementById('mp-mode-select');
    this.mpMapField = document.getElementById('mp-map-field');
    this.mpMapSelect = document.getElementById('mp-map-select');
    this.mpNetSelect = document.getElementById('mp-net-select');
    this.mpWsFields = document.getElementById('mp-ws-fields');
    this.mpWsUrl = document.getElementById('mp-ws-url');
    this.mpRoomId = document.getElementById('mp-room-id');
    this.mpServerStatus = document.getElementById('mp-server-status');

    this.optAllGuns = document.getElementById('opt-all-guns');
    this.optAllies = document.getElementById('opt-allies');
    this.optGore = document.getElementById('opt-gore');
    this.optSound = document.getElementById('opt-sound');

    if (this.mpMapSelect) {
      this.mpMapSelect.innerHTML = '';
      CAMPAIGNS.forEach((camp, cIdx) => {
        camp.missions.forEach((mId, mIdx) => {
          const m = MAPS[mId];
          if (!m) return;
          const opt = document.createElement('option');
          opt.value = mId;
          opt.textContent = `${cIdx + 1}-${mIdx + 1} ${m.name}`;
          this.mpMapSelect.appendChild(opt);
        });
      });
    }

    this.hudHpNum = document.getElementById('hud-hp-num');
    this.hudHpBar = document.getElementById('hud-hp-bar');
    this.hudArmorNum = document.getElementById('hud-armor-num');
    this.hudArmorBar = document.getElementById('hud-armor-bar');
    this.hudKickback = document.getElementById('hud-kickback-val');
    this.hudWepMode = document.getElementById('hud-wep-mode');
    this.hudWepName = document.getElementById('hud-wep-name');
    this.hudMag = document.getElementById('hud-mag');
    this.hudReserve = document.getElementById('hud-reserve');
    this.hudObjectivePill = document.getElementById('hud-objective-pill');
    this.killFeedEl = document.getElementById('kill-feed');
    this.centerBanner = document.getElementById('center-banner');

    this.controlsModal = document.getElementById('controls-modal');
    this.resultModal = document.getElementById('result-modal');
    this.resultTitle = document.getElementById('result-title');
    this.resultSub = document.getElementById('result-sub');
    this.resultStats = document.getElementById('result-stats');
    this.btnResultNext = document.getElementById('btn-result-next');

    // Default WebSocket URL when running over http(s)
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.mpWsUrl.value = `${wsProto}//${window.location.host}/ws`;
    } else {
      this.mpWsUrl.value = 'ws://localhost:3000/ws';
    }
  }

  buildCartridgeBelt() {
    const belt = document.getElementById('decorative-belt');
    if (!belt) return;
    belt.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const row = document.createElement('div');
      row.className = 'cartridge-row';
      row.innerHTML = '<div class="cart-rim"></div><div class="cart-case"></div><div class="cart-tip"></div>';
      belt.appendChild(row);
    }
  }

  bindEvents() {
    this.playerNameInput.value = this.profile.playerName;
    this.playerNameInput.addEventListener('change', () => {
      this.profile.playerName = this.playerNameInput.value.trim() || 'Aeolus_01';
      this.onSaveProfile(this.profile);
    });

    this.optAllGuns.addEventListener('click', () => {
      this.profile.allGunsUnlocked = !this.profile.allGunsUnlocked;
      this.onSaveProfile(this.profile);
      this.renderAllMenu();
    });

    if (this.optAllies) {
      this.optAllies.addEventListener('click', () => {
        this.profile.enableAllies = !this.profile.enableAllies;
        this.onSaveProfile(this.profile);
        this.renderOptionsLeds();
      });
    }

    this.optGore.addEventListener('click', () => {
      this.profile.goreFx = !this.profile.goreFx;
      this.onSaveProfile(this.profile);
      this.renderOptionsLeds();
    });

    this.optSound.addEventListener('click', () => {
      this.profile.soundEnabled = !this.profile.soundEnabled;
      this.onSaveProfile(this.profile);
      this.renderOptionsLeds();
    });

    document.getElementById('btn-open-controls').addEventListener('click', () => {
      this.controlsModal.classList.remove('hidden');
    });
    document.getElementById('btn-hud-info').addEventListener('click', () => {
      this.controlsModal.classList.remove('hidden');
    });
    document.getElementById('btn-close-controls').addEventListener('click', () => {
      this.controlsModal.classList.add('hidden');
    });

    this.mpNetSelect.addEventListener('change', () => {
      const isWs = this.mpNetSelect.value === 'websocket';
      this.mpWsFields.classList.toggle('hidden', !isWs);
      this.checkMultiplayerHealth(false);
    });

    this.mpModeSelect.addEventListener('change', () => {
      this.renderMissionTabsAndDossier();
    });

    if (this.mpMapSelect) {
      this.mpMapSelect.addEventListener('change', () => {
        this.renderMissionTabsAndDossier();
      });
    }

    for (const slot of [1, 2, 3, 4]) {
      document.getElementById(`prev-slot-${slot}`).addEventListener('click', () => {
        this.cycleWeapon(slot, -1);
      });
      document.getElementById(`next-slot-${slot}`).addEventListener('click', () => {
        this.cycleWeapon(slot, 1);
      });
      document.querySelector(`.weapon-bay[data-slot="${slot}"]`).addEventListener('mouseenter', () => {
        const def = WEAPONS[this.profile.loadout[slot]];
        if (def) {
          const rangeText =
            def.slot === 3
              ? `（拋投 ${def.throwRange}m，爆破半徑 ${def.blastRadius}m）`
              : def.projectileType === 'melee'
                ? `（近戰範圍 ${def.range}m）`
                : `（有效射程 ${def.falloffStart}m，最遠 ${def.range}m）`;
          this.wepDescBanner.textContent = `【${def.cnName}｜${def.rangeTag || def.modeLabel}】${def.desc}${rangeText}`;
        }
      });
      document.getElementById(`hud-slot-${slot}`).addEventListener('click', () => {
        this.onSwitchSlot(slot);
      });
    }

    document.getElementById('btn-play-launch').addEventListener('click', () => {
      this.launchSelectedMatch();
    });

    document.getElementById('btn-hud-menu').addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.onReturnToMenu();
    });

    document.getElementById('btn-result-menu').addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.onReturnToMenu();
    });

    document.getElementById('btn-result-retry').addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.launchSelectedMatch(true);
    });

    this.btnResultNext.addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.advanceToNextMission();
      this.launchSelectedMatch(true);
    });
  }

  getUnlockedRankIndex() {
    const curRank = getRankForScore(this.profile.totalScore);
    return RANKS.indexOf(curRank);
  }

  isWeaponUnlocked(weaponId) {
    if (this.profile.allGunsUnlocked) return true;
    const def = WEAPONS[weaponId];
    return (def?.unlockRank || 0) <= this.getUnlockedRankIndex();
  }

  cycleWeapon(slot, dir) {
    const list = WEAPONS_BY_SLOT[slot];
    const currentId = this.profile.loadout[slot];
    let idx = list.indexOf(currentId);
    if (idx < 0) idx = 0;

    for (let step = 0; step < list.length; step++) {
      idx = (idx + dir + list.length) % list.length;
      const cand = list[idx];
      if (this.isWeaponUnlocked(cand)) {
        this.profile.loadout[slot] = cand;
        this.onSaveProfile(this.profile);
        this.renderEquipmentBays();
        const def = WEAPONS[cand];
        if (def) {
          const rangeText =
            def.slot === 3
              ? `（拋投 ${def.throwRange}m，爆破半徑 ${def.blastRadius}m）`
              : def.projectileType === 'melee'
                ? `（近戰範圍 ${def.range}m）`
                : `（有效射程 ${def.falloffStart}m，最遠 ${def.range}m）`;
          this.wepDescBanner.textContent = `【${def.cnName}｜${def.rangeTag || def.modeLabel}】${def.desc}${rangeText}`;
        }
        return;
      }
    }
  }

  renderAllMenu() {
    this.renderCampaignNav();
    this.renderMissionTabsAndDossier();
    this.renderEquipmentBays();
    this.renderOptionsLeds();
  }

  renderOptionsLeds() {
    this.optAllGuns.querySelector('.led-dot').classList.toggle('on', this.profile.allGunsUnlocked);
    if (this.optAllies) {
      this.optAllies.querySelector('.led-dot').classList.toggle('on', this.profile.enableAllies);
    }
    this.optGore.querySelector('.led-dot').classList.toggle('on', this.profile.goreFx);
    this.optSound.querySelector('.led-dot').classList.toggle('on', this.profile.soundEnabled);
  }

  renderCampaignNav() {
    this.campaignNav.innerHTML = '';
    for (const camp of CAMPAIGNS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `campaign-btn ${this.selectedTab === camp.id ? 'active' : ''}`;
      btn.innerHTML = `
        <span class="camp-badge">${camp.badge}</span>
        <span class="camp-title">${camp.title}</span>
        <span class="camp-en">${camp.enTitle}</span>
      `;
      btn.addEventListener('click', () => {
        this.selectedTab = camp.id;
        this.selectedMissionIdx = 0;
        this.renderCampaignNav();
        this.renderMissionTabsAndDossier();
      });
      this.campaignNav.appendChild(btn);
    }

    // Multiplayer & Co-op Arena Tab
    const mpBtn = document.createElement('button');
    mpBtn.type = 'button';
    mpBtn.className = `campaign-btn ${this.selectedTab === 'multiplayer' ? 'active' : ''}`;
    mpBtn.innerHTML = `
      <span class="camp-badge">ONLINE & ARENA</span>
      <span class="camp-title">多人連線 / 競技場</span>
      <span class="camp-en">PvP / Co-op / WebSocket</span>
    `;
    mpBtn.addEventListener('click', () => {
      this.selectedTab = 'multiplayer';
      this.renderCampaignNav();
      this.renderMissionTabsAndDossier();
    });
    this.campaignNav.appendChild(mpBtn);
  }

  renderMissionTabsAndDossier() {
    const rank = getRankForScore(this.profile.totalScore);
    this.dossierRank.textContent = `階級: ${rank.title} | 戰功: ${this.profile.totalScore}`;

    this.missionTabs.innerHTML = '';
    if (this.selectedTab === 'multiplayer') {
      this.mpConfigPanel.classList.remove('hidden');
      const isCoopCamp = this.mpModeSelect.value === GAME_MODES.CAMPAIGN;
      if (this.mpMapField) {
        this.mpMapField.classList.toggle('hidden', !isCoopCamp);
      }
      const selectedMapId = isCoopCamp
        ? (this.mpMapSelect?.value || 'compound_breach')
        : 'pvp_crossfire';
      const map = MAPS[selectedMapId] || MAPS.pvp_crossfire;
      this.dossierTitle.textContent = isCoopCamp
        ? `多人合作戰役：${map.name}`
        : map.name;
      this.dossierStory.textContent = isCoopCamp
        ? `${map.story}（多人合作模式可與隊友連線組隊共闖戰役，隊友存活時陣亡可於 5.5 秒後重返戰場！）`
        : map.story;
      this.dossierTip.textContent = map.subNote;

      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'mission-tab active';
      tab.innerHTML = `<span>${isCoopCamp ? 'CO-OP' : 'MP'}</span><span class="mission-flag">${isCoopCamp ? '🤝' : '⚔️'}</span>`;
      this.missionTabs.appendChild(tab);
      this.checkMultiplayerHealth(true);
      return;
    }

    this.mpConfigPanel.classList.add('hidden');
    const camp = CAMPAIGNS.find((c) => c.id === this.selectedTab) || CAMPAIGNS[0];

    camp.missions.forEach((mId, idx) => {
      const cleared = this.profile.clearedMissions.includes(mId);
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `mission-tab ${idx === this.selectedMissionIdx ? 'active' : ''}`;
      const badge = cleared ? '★' : camp.id === 'mutant_ops' ? '☣' : '🎯';
      tab.innerHTML = `<span>${idx + 1}</span><span class="mission-flag">${badge}</span>`;
      tab.addEventListener('click', () => {
        this.selectedMissionIdx = idx;
        this.renderMissionTabsAndDossier();
      });
      this.missionTabs.appendChild(tab);
    });

    const activeMapId = camp.missions[this.selectedMissionIdx];
    const mapDef = MAPS[activeMapId];
    if (mapDef) {
      this.dossierTitle.textContent = `${mapDef.name} (${mapDef.enName})`;
      this.dossierStory.textContent = mapDef.story;
      this.dossierTip.textContent = mapDef.subNote;
    }
  }

  renderEquipmentBays() {
    for (const slot of [1, 2, 3, 4]) {
      let wepId = this.profile.loadout[slot];
      if (!this.isWeaponUnlocked(wepId)) {
        wepId = WEAPONS_BY_SLOT[slot][0];
        this.profile.loadout[slot] = wepId;
      }
      const def = WEAPONS[wepId];
      const canvas = document.getElementById(`preview-slot-${slot}`);
      drawWeaponSideProfile(canvas, wepId);

      document.getElementById(`name-slot-${slot}`).textContent = def.name;
      const statsEl = document.getElementById(`stats-slot-${slot}`);
      if (slot === 3) {
        statsEl.innerHTML = `<span>威力: ${def.damage}</span><span>範圍: ${def.blastRadius}m</span><span>攜帶: ${def.magSize}枚</span>`;
      } else if (def.projectileType === 'melee') {
        statsEl.innerHTML = `<span>斬擊: ${def.damage}</span><span>移速: +16%</span><span>${def.rangeTag || '反彈子彈'}</span>`;
      } else {
        const dmgStr = def.pellets > 1 ? `${def.damage}x${def.pellets}` : `${def.damage}`;
        statsEl.innerHTML = `<span>傷害: ${dmgStr}</span><span>射程: ${def.falloffStart}-${def.range}</span><span>${def.rangeTag || `${def.rpm}RPM`}</span>`;
      }
    }
  }

  launchSelectedMatch(preferResetRoom = false) {
    this.profile.playerName = this.playerNameInput.value.trim() || 'Aeolus_01';
    this.onSaveProfile(this.profile);

    if (this.selectedTab === 'multiplayer') {
      const mode = this.mpModeSelect.value;
      const useWs = this.mpNetSelect.value === 'websocket';
      const mapId =
        mode === GAME_MODES.CAMPAIGN
          ? (this.mpMapSelect?.value || 'compound_breach')
          : 'pvp_crossfire';
      this.onLaunchMatch(
        {
          mapId,
          mode,
          useWebSocket: useWs,
          wsUrl: this.mpWsUrl.value.trim(),
          roomId: this.mpRoomId.value.trim() || 'room-1',
        },
        preferResetRoom
      );
    } else {
      const camp = CAMPAIGNS.find((c) => c.id === this.selectedTab) || CAMPAIGNS[0];
      const mapId = camp.missions[this.selectedMissionIdx];
      this.onLaunchMatch({
        mapId,
        mode: GAME_MODES.CAMPAIGN,
        useWebSocket: false,
      });
    }
  }

  advanceToNextMission() {
    if (this.selectedTab === 'multiplayer') {
      if (this.mpModeSelect.value === GAME_MODES.CAMPAIGN && this.mpMapSelect) {
        const nextIdx = this.mpMapSelect.selectedIndex + 1;
        if (nextIdx < this.mpMapSelect.options.length) {
          this.mpMapSelect.selectedIndex = nextIdx;
          this.renderMissionTabsAndDossier();
        }
      }
      return;
    }
    const campIdx = CAMPAIGNS.findIndex((c) => c.id === this.selectedTab);
    const camp = CAMPAIGNS[campIdx];
    if (this.selectedMissionIdx + 1 < camp.missions.length) {
      this.selectedMissionIdx += 1;
    } else if (campIdx + 1 < CAMPAIGNS.length) {
      this.selectedTab = CAMPAIGNS[campIdx + 1].id;
      this.selectedMissionIdx = 0;
    }
    this.renderAllMenu();
  }

  showBattleScreen() {
    this.menuScreen.classList.add('hidden');
    this.battleScreen.classList.remove('hidden');
  }

  showMenuScreen() {
    this.battleScreen.classList.add('hidden');
    this.menuScreen.classList.remove('hidden');
    this.renderAllMenu();
  }

  async checkMultiplayerHealth(allowAutoSelect = false) {
    if (!this.mpServerStatus) return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
      this.mpServerStatus.textContent = '💡 目前為單機檔案模式：若要連線同房，請選 WebSocket 並填入主機網址 (如 ws://192.168.1.201:3000/ws)';
      this.mpServerStatus.classList.add('warn');
      this.mpServerStatus.classList.remove('hidden');
      return;
    }

    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.ok) {
        if (allowAutoSelect && !this.hasAutoDetectedServer) {
          this.hasAutoDetectedServer = true;
          this.mpNetSelect.value = 'websocket';
          this.mpWsFields.classList.remove('hidden');
        }
        this.mpServerStatus.textContent = '🟢 多人伺服器已就緒！與朋友填寫相同「房號」即可組隊出擊（伺服器網址已自動帶入）';
        this.mpServerStatus.classList.remove('warn', 'hidden');
        return;
      }
    } catch {
      // Static server without /api/health
    }
    this.mpServerStatus.textContent = '💡 未偵測到多人伺服器：請先在主機執行 node server/index.js 再切換 WebSocket 連線';
    this.mpServerStatus.classList.add('warn');
    this.mpServerStatus.classList.remove('hidden');
  }

  updateCombatHud(snapshot, localPlayerId, isMultiplayer, pingMs, holdBanner = false) {
    if (!snapshot) return;
    const me = snapshot.units.find((u) => u.id === localPlayerId);

    if (me) {
      this.hudHpNum.textContent = Math.max(0, me.hp);
      this.hudHpBar.style.width = `${Math.max(0, (me.hp / me.maxHp) * 100)}%`;
      this.hudArmorNum.textContent = Math.max(0, me.armor);
      this.hudArmorBar.style.width = `${Math.max(0, (me.armor / me.maxArmor) * 100)}%`;
      this.hudKickback.textContent = Math.round(me.kickback);

      const activeDef = WEAPONS[me.weaponId] || WEAPONS.g36;
      this.hudWepMode.textContent = me.reloading ? 'RELOADING...' : activeDef.modeLabel;
      this.hudWepName.textContent = activeDef.name;
      this.hudMag.textContent = activeDef.projectileType === 'melee' ? '∞' : me.mag;
      this.hudReserve.textContent = activeDef.slot === 3 || activeDef.projectileType === 'melee'
        ? me.grenadesLeft
        : me.reserve;

      for (const s of [1, 2, 3, 4]) {
        const btn = document.getElementById(`hud-slot-${s}`);
        btn.classList.toggle('active', me.activeSlot === s);
        const sw = me.slotWeapons?.[s];
        if (sw) {
          const sDef = WEAPONS[sw.id];
          const label = s === 3 ? `${sDef.name} (${sw.mag})` : sDef.name;
          btn.querySelector('.hud-slot-name').textContent = label;
        }
      }
    }

    // Objective / Score Pill
    const netBadge = isMultiplayer ? ` | 🌐 ${pingMs}ms` : '';
    if (snapshot.mode === GAME_MODES.CAMPAIGN) {
      if (me && !me.alive && !snapshot.missionFailed) {
        this.hudObjectivePill.textContent = `隊友作戰中 | 剩餘敵軍: ${snapshot.enemiesLeft}${netBadge}`;
        this.centerBanner.textContent = `陣亡重整中... ${me.respawnTimer.toFixed(1)} 秒後於隊友身旁復活`;
        this.centerBanner.classList.remove('hidden');
      } else if (snapshot.sectorCleared) {
        this.hudObjectivePill.textContent = `目標達成：前往 [撤離熱氣球]！${netBadge}`;
        this.centerBanner.textContent = '區域敵軍全數肅清！跟著 [撤離熱氣球 ➔] 搭機離開！';
        this.centerBanner.classList.remove('hidden');
      } else {
        this.hudObjectivePill.textContent = `剩餘敵軍: ${snapshot.enemiesLeft}${netBadge}`;
        if (!holdBanner) this.centerBanner.classList.add('hidden');
      }
    } else if (snapshot.mode === GAME_MODES.COOP_WAVE) {
      this.hudObjectivePill.textContent = `波次 WAVE ${snapshot.wave} | 剩餘敵軍: ${snapshot.enemiesLeft}${netBadge}`;
      if (!holdBanner) this.centerBanner.classList.add('hidden');
    } else if (snapshot.mode === GAME_MODES.PVP_TDM) {
      const a = snapshot.teamScores?.[1] || 0;
      const b = snapshot.teamScores?.[2] || 0;
      this.hudObjectivePill.textContent = `ALPHA ${a} : ${b} BRAVO | 擊殺: ${me?.kills || 0}${netBadge}`;
      if (me && !me.alive) {
        this.centerBanner.textContent = `陣亡重整中... ${me.respawnTimer.toFixed(1)} 秒後復活`;
        this.centerBanner.classList.remove('hidden');
      } else if (!holdBanner) {
        this.centerBanner.classList.add('hidden');
      }
    } else {
      this.hudObjectivePill.textContent = `FFA 混戰 | 擊殺: ${me?.kills || 0} / 死亡: ${me?.deaths || 0}${netBadge}`;
      if (me && !me.alive) {
        this.centerBanner.textContent = `陣亡重整中... ${me.respawnTimer.toFixed(1)} 秒後復活`;
        this.centerBanner.classList.remove('hidden');
      } else if (!holdBanner) {
        this.centerBanner.classList.add('hidden');
      }
    }

    // Kill Feed
    this.killFeedEl.innerHTML = '';
    for (const item of (snapshot.killFeed || []).slice(0, 4)) {
      const div = document.createElement('div');
      div.className = 'kill-item';
      div.textContent = `${item.killer} ➔ ${item.victim}`;
      this.killFeedEl.appendChild(div);
    }
  }

  showResultModal({ victory, me, mapId }) {
    this.resultTitle.textContent = victory
      ? '任務完成！MISSION ACCOMPLISHED'
      : '行動失敗！KILLED IN ACTION';
    this.resultTitle.style.color = victory ? '#facc15' : '#ef4444';
    this.resultSub.textContent = victory
      ? '成功突破敵軍防線並完成撤離！戰功已計入軍階檔案。'
      : '你在激戰中倒下了，可隨時調整裝備再次出擊！';

    const acc =
      me && me.shotsFired > 0
        ? Math.min(100, Math.round((me.shotsHit / me.shotsFired) * 100))
        : 0;
    const rank = getRankForScore(this.profile.totalScore);

    this.resultStats.innerHTML = `
      <div>殲滅敵軍: <strong style="color:#facc15">${me?.kills || 0}</strong></div>
      <div>命中率: <strong style="color:#4ade80">${acc}%</strong></div>
      <div>本場戰功: <strong style="color:#38bdf8">+${me?.score || 0}</strong></div>
      <div>當前階級: <strong>${rank.title}</strong></div>
    `;

    const hasNextCoop =
      this.selectedTab === 'multiplayer' &&
      this.mpModeSelect.value === GAME_MODES.CAMPAIGN &&
      this.mpMapSelect &&
      this.mpMapSelect.selectedIndex + 1 < this.mpMapSelect.options.length;
    this.btnResultNext.classList.toggle(
      'hidden',
      !victory || (this.selectedTab === 'multiplayer' && !hasNextCoop)
    );
    this.resultModal.classList.remove('hidden');
    void mapId;
  }
}
