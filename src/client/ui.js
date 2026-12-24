// Menu, Loadout Console, HUD & Modal Controller

import {
  DIFFICULTIES,
  GAME_MODES,
  RANKS,
  SHOP_ITEMS,
  generateRandomPlayerName,
  getDifficultyConfig,
  getRankForScore,
  normalizeDifficulty,
} from '../shared/constants.js';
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
    this.lastMatchConfig = null;
    this.hasAutoDetectedServer = false;

    this.cacheDom();
    this.buildCartridgeBelt();
    this.bindEvents();
    this.selectMissionByMapId(this.profile.lastMissionId || CAMPAIGNS[0].missions[0]);
  }

  cacheDom() {
    this.menuScreen = document.getElementById('menu-screen');
    this.battleScreen = document.getElementById('battle-screen');
    this.campaignNav = document.getElementById('campaign-nav');
    this.missionTabs = document.getElementById('mission-tabs');
    this.playerNameInput = document.getElementById('player-name-input');
    this.dossierTitle = document.getElementById('dossier-title');
    this.dossierClearBadge = document.getElementById('dossier-clear-badge');
    this.dossierRank = document.getElementById('dossier-rank');
    this.dossierStory = document.getElementById('dossier-story');
    this.dossierTip = document.getElementById('dossier-tip');
    this.difficultyBar = document.getElementById('difficulty-bar');
    this.difficultyPills = Array.from(document.querySelectorAll('.diff-pill'));
    this.difficultyEffectNote = document.getElementById('difficulty-effect-note');
    this.wepDescBanner = document.getElementById('wep-desc-banner');

    this.mpConfigPanel = document.getElementById('mp-config-panel');
    this.mpPlayerNameInput = document.getElementById('mp-player-name');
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

    this.btnOpenShop = document.getElementById('btn-open-shop');
    this.btnShopMerit = document.getElementById('btn-shop-merit');
    this.launchPerksBar = document.getElementById('launch-perks-bar');
    this.shopModal = document.getElementById('shop-modal');
    this.shopRankNote = document.getElementById('shop-rank-note');
    this.shopMeritPill = document.getElementById('shop-merit-pill');
    this.shopEscortStock = document.getElementById('shop-escort-stock');
    this.shopArmorStock = document.getElementById('shop-armor-stock');
    this.shopEscortEquipVal = document.getElementById('shop-escort-equip-val');
    this.btnBuyEscort = document.getElementById('btn-buy-escort');
    this.btnBuyArmor = document.getElementById('btn-buy-armor');
    this.btnEscortMinus = document.getElementById('btn-escort-minus');
    this.btnEscortPlus = document.getElementById('btn-escort-plus');
    this.btnToggleArmorEquip = document.getElementById('btn-toggle-armor-equip');
    this.btnCloseShop = document.getElementById('btn-close-shop');
    this.shopCipherInput = document.getElementById('shop-cipher-input');
    this.btnRedeemCipher = document.getElementById('btn-redeem-cipher');
    this.shopCipherMsg = document.getElementById('shop-cipher-msg');
    this.shopCobraBadge = document.getElementById('shop-cobra-badge');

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
    this.hudDashVal = document.getElementById('hud-dash-val');
    this.hudWepMode = document.getElementById('hud-wep-mode');
    this.hudWepName = document.getElementById('hud-wep-name');
    this.hudMag = document.getElementById('hud-mag');
    this.hudReserve = document.getElementById('hud-reserve');
    this.hudObjectivePill = document.getElementById('hud-objective-pill');
    this.killFeedEl = document.getElementById('kill-feed');
    this.lastKillFeedSig = '';
    this.hudSlotEls = {};
    for (const s of [1, 2, 3, 4]) {
      const btn = document.getElementById(`hud-slot-${s}`);
      if (btn) {
        this.hudSlotEls[s] = {
          btn,
          nameEl: btn.querySelector('.hud-slot-name'),
        };
      }
    }
    this.centerBanner = document.getElementById('center-banner');

    this.controlsModal = document.getElementById('controls-modal');
    this.resultModal = document.getElementById('result-modal');
    this.resultTitle = document.getElementById('result-title');
    this.resultMedalBanner = document.getElementById('result-medal-banner');
    this.resultSub = document.getElementById('result-sub');
    this.resultStats = document.getElementById('result-stats');
    this.resultTip = document.getElementById('result-tip');
    this.resultHostNote = document.getElementById('result-host-note');
    this.btnResultRetry = document.getElementById('btn-result-retry');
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
    this.syncPlayerNameInputs(this.profile.playerName);
    const onNameInput = (el) => {
      const val = el.value;
      if (this.playerNameInput && this.playerNameInput !== el) this.playerNameInput.value = val;
      if (this.mpPlayerNameInput && this.mpPlayerNameInput !== el) this.mpPlayerNameInput.value = val;
      this.profile.playerName = val;
    };
    const onNameCommit = (el) => {
      const cleaned = el.value.replace(/[\r\n\t]/g, ' ').trim().slice(0, 16) || generateRandomPlayerName();
      this.profile.playerName = cleaned;
      this.syncPlayerNameInputs(cleaned);
      this.onSaveProfile(this.profile);
    };
    if (this.playerNameInput) {
      this.playerNameInput.addEventListener('input', () => onNameInput(this.playerNameInput));
      this.playerNameInput.addEventListener('change', () => onNameCommit(this.playerNameInput));
    }
    if (this.mpPlayerNameInput) {
      this.mpPlayerNameInput.addEventListener('input', () => onNameInput(this.mpPlayerNameInput));
      this.mpPlayerNameInput.addEventListener('change', () => onNameCommit(this.mpPlayerNameInput));
    }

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

    for (const pill of this.difficultyPills) {
      pill.addEventListener('click', () => {
        this.profile.difficulty = normalizeDifficulty(pill.dataset.difficulty);
        this.onSaveProfile(this.profile);
        this.renderDifficultySelector();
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

    this.btnOpenShop?.addEventListener('click', () => this.openShopModal());
    this.launchPerksBar?.addEventListener('click', () => this.openShopModal());
    this.btnCloseShop?.addEventListener('click', () => this.shopModal?.classList.add('hidden'));
    this.btnBuyEscort?.addEventListener('click', () => this.buyShopItem('escort'));
    this.btnBuyArmor?.addEventListener('click', () => this.buyShopItem('heavyArmor'));
    this.btnEscortMinus?.addEventListener('click', () => this.adjustEquippedEscorts(-1));
    this.btnEscortPlus?.addEventListener('click', () => this.adjustEquippedEscorts(1));
    this.btnToggleArmorEquip?.addEventListener('click', () => this.toggleEquippedArmor());
    this.btnRedeemCipher?.addEventListener('click', () => this.redeemCipher());
    this.shopCipherInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.redeemCipher();
      }
    });

    document.getElementById('btn-hud-menu').addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.onReturnToMenu(false);
    });

    document.getElementById('btn-result-menu').addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.onReturnToMenu(true);
    });

    document.getElementById('btn-result-retry').addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      if (this.lastMatchConfig) {
        this.onLaunchMatch({ ...this.lastMatchConfig }, true);
      } else {
        this.launchSelectedMatch(true);
      }
    });

    this.btnResultNext.addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      if (this.selectedTab === 'multiplayer' && this.mpModeSelect.value === GAME_MODES.CAMPAIGN) {
        const currentMapId = this.lastMatchConfig?.mapId || this.mpMapSelect?.value;
        const nextMapId = this.getNextCampaignMapId(currentMapId);
        if (nextMapId && this.mpMapSelect) {
          this.mpMapSelect.value = nextMapId;
          this.renderMissionTabsAndDossier();
        }
      } else {
        this.advanceToNextMission();
      }
      this.launchSelectedMatch(true);
    });
  }

  syncPlayerNameInputs(value) {
    if (this.playerNameInput) this.playerNameInput.value = value;
    if (this.mpPlayerNameInput) this.mpPlayerNameInput.value = value;
  }

  getNextCampaignMapId(mapId) {
    const ordered = CAMPAIGNS.flatMap((c) => c.missions);
    const idx = ordered.indexOf(mapId);
    if (idx >= 0 && idx + 1 < ordered.length) {
      return ordered[idx + 1];
    }
    return null;
  }

  syncMultiplayerRoomMeta({ mapId, mode, difficulty }) {
    if (this.selectedTab === 'multiplayer' && mode === GAME_MODES.CAMPAIGN && this.mpMapSelect && mapId) {
      const hasOption = Array.from(this.mpMapSelect.options).some((o) => o.value === mapId);
      if (hasOption) this.mpMapSelect.value = mapId;
    }
    if (this.lastMatchConfig) {
      this.lastMatchConfig = {
        ...this.lastMatchConfig,
        mapId: mapId || this.lastMatchConfig.mapId,
        mode: mode || this.lastMatchConfig.mode,
        difficulty: difficulty || this.lastMatchConfig.difficulty,
      };
    } else if (mapId) {
      this.lastMatchConfig = {
        mapId,
        mode: mode || GAME_MODES.CAMPAIGN,
        difficulty: difficulty || normalizeDifficulty(this.profile.difficulty),
        useWebSocket: true,
        wsUrl: this.mpWsUrl.value.trim(),
        roomId: this.mpRoomId.value.trim() || 'room-1',
      };
    }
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

  getMissionMeta(mapId) {
    for (let campIdx = 0; campIdx < CAMPAIGNS.length; campIdx++) {
      const camp = CAMPAIGNS[campIdx];
      const missionIdx = camp.missions.indexOf(mapId);
      if (missionIdx >= 0) {
        return {
          campIdx,
          campId: camp.id,
          missionIdx,
          code: `${campIdx + 1}-${missionIdx + 1}`,
          mapDef: MAPS[mapId],
        };
      }
    }
    return null;
  }

  getSelectedCampaignMapId() {
    const camp = CAMPAIGNS.find((c) => c.id === this.selectedTab) || CAMPAIGNS[0];
    return camp.missions[this.selectedMissionIdx] || camp.missions[0];
  }

  selectMissionByMapId(mapId) {
    const meta = this.getMissionMeta(mapId);
    if (meta) {
      this.selectedTab = meta.campId;
      this.selectedMissionIdx = meta.missionIdx;
    } else {
      this.selectedTab = CAMPAIGNS[0].id;
      this.selectedMissionIdx = 0;
    }
    this.renderAllMenu();
  }

  openShopModal() {
    if (this.shopCipherMsg) {
      this.shopCipherMsg.classList.remove('ok', 'err');
      this.shopCipherMsg.textContent = this.profile.cobraReady
        ? '✅ 眼鏡蛇跑車已就緒，下次進入戰役／合作關卡將隨隊登場！'
        : '輸入秘密軍方電報代碼，即可於下場戰役／合作關卡空投特別支援載具！';
      if (this.profile.cobraReady) this.shopCipherMsg.classList.add('ok');
    }
    this.renderShopUi();
    this.shopModal?.classList.remove('hidden');
  }

  redeemCipher() {
    if (!this.shopCipherInput || !this.shopCipherMsg) return;
    const code = this.shopCipherInput.value.trim().toLowerCase().replace(/\s+/g, ' ');
    this.shopCipherMsg.classList.remove('ok', 'err');

    if (code === 'how do you turn this on') {
      this.profile.cobraReady = true;
      this.onSaveProfile(this.profile);
      this.shopCipherInput.value = '';
      this.shopCipherMsg.textContent =
        '✅ 密文解碼成功！下場出擊將自動空投「🏎️ 眼鏡蛇跑車」隊友支援！';
      this.shopCipherMsg.classList.add('ok');
      this.renderShopUi();
      return;
    }

    this.shopCipherMsg.textContent = '❌ 無效的電報密文，軍方無法辨識該組代碼。';
    this.shopCipherMsg.classList.add('err');
  }

  buyShopItem(itemKey) {
    const item = SHOP_ITEMS[itemKey];
    if (!item || (this.profile.meritPoints || 0) < item.cost) return;
    this.profile.meritPoints -= item.cost;
    if (itemKey === 'escort') {
      this.profile.escortStock = (this.profile.escortStock || 0) + 1;
      if ((this.profile.equipEscorts || 0) < item.maxPerSortie) {
        this.profile.equipEscorts = (this.profile.equipEscorts || 0) + 1;
      }
    } else if (itemKey === 'heavyArmor') {
      this.profile.armorStock = (this.profile.armorStock || 0) + 1;
      this.profile.equipHeavyArmor = true;
    }
    this.onSaveProfile(this.profile);
    this.renderAllMenu();
  }

  adjustEquippedEscorts(delta) {
    const maxAllowed = Math.min(SHOP_ITEMS.escort.maxPerSortie, this.profile.escortStock || 0);
    const next = Math.max(0, Math.min(maxAllowed, (this.profile.equipEscorts || 0) + delta));
    this.profile.equipEscorts = next;
    this.onSaveProfile(this.profile);
    this.renderShopUi();
  }

  toggleEquippedArmor() {
    if ((this.profile.armorStock || 0) <= 0) return;
    this.profile.equipHeavyArmor = !this.profile.equipHeavyArmor;
    this.onSaveProfile(this.profile);
    this.renderShopUi();
  }

  renderShopUi() {
    const merit = this.profile.meritPoints || 0;
    const escortStock = this.profile.escortStock || 0;
    const armorStock = this.profile.armorStock || 0;
    const equipEscorts = Math.min(SHOP_ITEMS.escort.maxPerSortie, escortStock, this.profile.equipEscorts || 0);
    const equipArmor = armorStock > 0 && Boolean(this.profile.equipHeavyArmor);
    this.profile.equipEscorts = equipEscorts;
    this.profile.equipHeavyArmor = equipArmor;

    if (this.btnShopMerit) this.btnShopMerit.textContent = String(merit);
    if (this.shopMeritPill) this.shopMeritPill.textContent = `可用戰功: ${merit}`;
    if (this.shopRankNote) {
      this.shopRankNote.textContent = `累計戰功: ${this.profile.totalScore} · 兌換戰術物資不會降低軍階`;
    }
    if (this.shopEscortStock) this.shopEscortStock.textContent = String(escortStock);
    if (this.shopArmorStock) this.shopArmorStock.textContent = String(armorStock);
    if (this.shopEscortEquipVal) this.shopEscortEquipVal.textContent = `${equipEscorts} / 2`;

    if (this.btnBuyEscort) {
      this.btnBuyEscort.disabled = merit < SHOP_ITEMS.escort.cost;
    }
    if (this.btnBuyArmor) {
      this.btnBuyArmor.disabled = merit < SHOP_ITEMS.heavyArmor.cost;
    }
    if (this.btnEscortMinus) {
      this.btnEscortMinus.disabled = equipEscorts <= 0;
    }
    if (this.btnEscortPlus) {
      this.btnEscortPlus.disabled = equipEscorts >= Math.min(2, escortStock);
    }
    if (this.btnToggleArmorEquip) {
      this.btnToggleArmorEquip.disabled = armorStock <= 0;
      this.btnToggleArmorEquip.textContent = equipArmor ? '已啟用 (200 護甲)' : '未啟用';
      this.btnToggleArmorEquip.classList.toggle('active', equipArmor);
    }

    const cobraActive = Boolean(this.profile.cobraReady);
    if (this.shopCobraBadge) {
      this.shopCobraBadge.classList.toggle('hidden', !cobraActive);
    }

    if (this.launchPerksBar) {
      const armorSummary = equipArmor ? '重型護甲 200 已就緒' : `重型護甲 未啟用 (庫存 ${armorStock})`;
      const escortSummary = equipEscorts > 0 ? `戰術護衛 ${equipEscorts} 名隨行` : `戰術護衛 0 名 (庫存 ${escortStock})`;
      const cobraSummary = cobraActive ? ' ｜ 🏎️ 眼鏡蛇跑車待命' : '';
      this.launchPerksBar.textContent = `🏪 軍需整備：${armorSummary} ｜ ${escortSummary}${cobraSummary}（點此兌換）`;
      this.launchPerksBar.classList.toggle('has-perks', equipArmor || equipEscorts > 0 || cobraActive);
    }
  }

  renderAllMenu() {
    this.renderCampaignNav();
    this.renderMissionTabsAndDossier();
    this.renderDifficultySelector();
    this.renderEquipmentBays();
    this.renderOptionsLeds();
    this.renderShopUi();
  }

  getMissionClearInfo(mapId) {
    const diffId = this.profile.clearedDifficulties?.[mapId];
    if (diffId && DIFFICULTIES[diffId]) {
      return { cleared: true, hasMedal: true, config: DIFFICULTIES[diffId] };
    }
    if (this.profile.clearedMissions?.includes(mapId)) {
      return { cleared: true, hasMedal: false, config: null };
    }
    return { cleared: false, hasMedal: false, config: null };
  }

  renderDifficultySelector() {
    if (!this.difficultyBar) return;
    const isPvp =
      this.selectedTab === 'multiplayer' &&
      (this.mpModeSelect.value === GAME_MODES.PVP_TDM ||
        this.mpModeSelect.value === GAME_MODES.PVP_FFA);
    this.difficultyBar.classList.toggle('hidden', isPvp);

    const curDiff = getDifficultyConfig(this.profile.difficulty);
    for (const pill of this.difficultyPills) {
      const id = pill.dataset.difficulty;
      pill.classList.toggle('active', id === curDiff.id);
    }
    if (this.difficultyEffectNote) {
      this.difficultyEffectNote.textContent = `${curDiff.summary}（通關授${curDiff.medalLabel}）`;
    }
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
      const clearedCount = camp.missions.filter((id) =>
        this.profile.clearedMissions.includes(id)
      ).length;
      const medalDotsHtml = camp.missions
        .map((id) => {
          const info = this.getMissionClearInfo(id);
          if (!info.hasMedal) return '';
          return `<span class="camp-medal-dot ${info.config.medal}" title="${info.config.fullLabel} (${info.config.medalLabel})"></span>`;
        })
        .join('');
      const dotsWrap = medalDotsHtml ? `<span class="camp-medal-dots">${medalDotsHtml}</span>` : '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `campaign-btn ${this.selectedTab === camp.id ? 'active' : ''}`;
      btn.innerHTML = `
        <span class="camp-badge"><span>${camp.badge} · ${clearedCount}/${camp.missions.length}</span>${dotsWrap}</span>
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
    this.dossierRank.textContent = `階級: ${rank.title} | 可用戰功: ${this.profile.meritPoints || 0}`;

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
      if (this.dossierClearBadge) {
        if (isCoopCamp) {
          this.renderDossierClearBadge(selectedMapId);
        } else {
          this.dossierClearBadge.classList.add('hidden');
        }
      }
      this.renderDifficultySelector();
      this.checkMultiplayerHealth(true);
      this.renderShopUi();
      return;
    }

    this.mpConfigPanel.classList.add('hidden');
    const campIdx = CAMPAIGNS.findIndex((c) => c.id === this.selectedTab);
    const camp = CAMPAIGNS[campIdx >= 0 ? campIdx : 0];
    const chapNum = (campIdx >= 0 ? campIdx : 0) + 1;

    camp.missions.forEach((mId, idx) => {
      const clearInfo = this.getMissionClearInfo(mId);
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `mission-tab ${idx === this.selectedMissionIdx ? 'active' : ''}`;
      let flagHtml;
      if (clearInfo.hasMedal) {
        flagHtml = `<span class="mission-flag medal-${clearInfo.config.medal}">★ ${clearInfo.config.name}</span>`;
        tab.title = `已以 ${clearInfo.config.fullLabel} 難度通關（${clearInfo.config.medalLabel}）`;
      } else if (clearInfo.cleared) {
        flagHtml = '<span class="mission-flag">★</span>';
        tab.title = '已通關（再通關即可登錄難度獎章）';
      } else {
        const icon = camp.id === 'mutant_ops' ? '☣' : '🎯';
        flagHtml = `<span class="mission-flag">${icon}</span>`;
      }
      tab.innerHTML = `<span>${chapNum}-${idx + 1}</span>${flagHtml}`;
      tab.addEventListener('click', () => {
        this.selectedMissionIdx = idx;
        this.renderMissionTabsAndDossier();
      });
      this.missionTabs.appendChild(tab);
    });

    const activeMapId = camp.missions[this.selectedMissionIdx];
    const mapDef = MAPS[activeMapId];
    if (mapDef) {
      this.dossierTitle.textContent = `${chapNum}-${this.selectedMissionIdx + 1} ${mapDef.name} (${mapDef.enName})`;
      this.dossierStory.textContent = mapDef.story;
      this.dossierTip.textContent = mapDef.subNote;
    }
    this.renderDossierClearBadge(activeMapId);
    this.renderDifficultySelector();
    this.renderShopUi();
  }

  renderDossierClearBadge(mapId) {
    if (!this.dossierClearBadge) return;
    const clearInfo = this.getMissionClearInfo(mapId);
    if (clearInfo.hasMedal) {
      this.dossierClearBadge.className = `dossier-clear-badge medal-${clearInfo.config.medal}`;
      this.dossierClearBadge.textContent = `★ ${clearInfo.config.medalLabel}通關：${clearInfo.config.name} (${clearInfo.config.tierLabel})`;
    } else if (clearInfo.cleared) {
      this.dossierClearBadge.className = 'dossier-clear-badge';
      this.dossierClearBadge.textContent = '★ 已通關';
    } else {
      this.dossierClearBadge.className = 'dossier-clear-badge hidden';
      this.dossierClearBadge.textContent = '';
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
    const rawName = (this.mpPlayerNameInput?.value || this.playerNameInput?.value || '')
      .replace(/[\r\n\t]/g, ' ')
      .trim()
      .slice(0, 16);
    const finalName = rawName || generateRandomPlayerName();
    this.profile.playerName = finalName;
    this.syncPlayerNameInputs(finalName);
    this.onSaveProfile(this.profile);

    if (this.selectedTab === 'multiplayer') {
      const mode = this.mpModeSelect.value;
      const useWs = this.mpNetSelect.value === 'websocket';
      const mapId =
        mode === GAME_MODES.CAMPAIGN
          ? (this.mpMapSelect?.value || 'compound_breach')
          : 'pvp_crossfire';
      const cfg = {
        mapId,
        mode,
        difficulty: normalizeDifficulty(this.profile.difficulty),
        useWebSocket: useWs,
        wsUrl: this.mpWsUrl.value.trim(),
        roomId: this.mpRoomId.value.trim() || 'room-1',
      };
      this.lastMatchConfig = { ...cfg };
      this.onLaunchMatch(cfg, preferResetRoom);
    } else {
      const camp = CAMPAIGNS.find((c) => c.id === this.selectedTab) || CAMPAIGNS[0];
      const mapId = camp.missions[this.selectedMissionIdx];
      const cfg = {
        mapId,
        mode: GAME_MODES.CAMPAIGN,
        difficulty: normalizeDifficulty(this.profile.difficulty),
        useWebSocket: false,
      };
      this.lastMatchConfig = { ...cfg };
      this.onLaunchMatch(cfg);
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
      this.hudArmorBar.classList.toggle('heavy-armor', me.maxArmor > 100);
      this.hudKickback.textContent = Math.round(me.kickback);
      if (this.hudDashVal) {
        const dashReady = (me.dashCooldown || 0) <= 0.05;
        this.hudDashVal.textContent = dashReady ? 'SPACE' : `${me.dashCooldown.toFixed(1)}s`;
        this.hudDashVal.classList.toggle('ready', dashReady);
      }

      const activeDef = WEAPONS[me.weaponId] || WEAPONS.g36;
      this.hudWepMode.textContent = me.reloading ? 'RELOADING...' : activeDef.modeLabel;
      this.hudWepName.textContent = activeDef.name;
      this.hudMag.textContent = activeDef.projectileType === 'melee' ? '∞' : me.mag;
      this.hudReserve.textContent = activeDef.slot === 3 || activeDef.projectileType === 'melee'
        ? me.grenadesLeft
        : me.reserve;

      for (const s of [1, 2, 3, 4]) {
        const cached = this.hudSlotEls[s];
        if (!cached) continue;
        cached.btn.classList.toggle('active', me.activeSlot === s);
        const sw = me.slotWeapons?.[s];
        if (sw && cached.nameEl) {
          const sDef = WEAPONS[sw.id];
          const label = s === 3 ? `${sDef.name} (${sw.mag})` : sDef.name;
          if (cached.nameEl.textContent !== label) {
            cached.nameEl.textContent = label;
          }
        }
      }
    }

    // Objective / Score Pill
    const netBadge = isMultiplayer ? ` | 🌐 ${pingMs}ms` : '';
    const missionMeta = this.getMissionMeta(snapshot.mapId);
    const diffCfg = getDifficultyConfig(snapshot.difficulty || this.profile.difficulty);
    const codePrefix = missionMeta ? `${missionMeta.code} [${diffCfg.name}] | ` : `[${diffCfg.name}] | `;
    if (snapshot.mode === GAME_MODES.CAMPAIGN) {
      if (me && !me.alive && !snapshot.missionFailed) {
        this.hudObjectivePill.textContent = `${codePrefix}隊友作戰中 | 剩餘敵軍: ${snapshot.enemiesLeft}${netBadge}`;
        this.centerBanner.textContent = `陣亡重整中... ${me.respawnTimer.toFixed(1)} 秒後於隊友身旁復活`;
        this.centerBanner.classList.remove('hidden');
      } else if (snapshot.sectorCleared) {
        this.hudObjectivePill.textContent = `${codePrefix}前往 [撤離直升機]！${netBadge}`;
        this.centerBanner.textContent = '區域敵軍全數肅清！跟著 [撤離直升機 ➔] 搭機離開！';
        this.centerBanner.classList.remove('hidden');
      } else {
        this.hudObjectivePill.textContent = `${codePrefix}剩餘敵軍: ${snapshot.enemiesLeft}${netBadge}`;
        if (!holdBanner) this.centerBanner.classList.add('hidden');
      }
    } else if (snapshot.mode === GAME_MODES.COOP_WAVE) {
      this.hudObjectivePill.textContent = `[${diffCfg.name}] 波次 WAVE ${snapshot.wave} | 剩餘敵軍: ${snapshot.enemiesLeft}${netBadge}`;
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

    // Kill Feed (only rebuild DOM when contents actually change)
    const topKills = (snapshot.killFeed || []).slice(0, 4);
    const killSig = topKills.map((item) => `${item.killer}>${item.victim}:${item.time ?? ''}`).join('|');
    if (killSig !== this.lastKillFeedSig) {
      this.lastKillFeedSig = killSig;
      this.killFeedEl.innerHTML = '';
      for (const item of topKills) {
        const div = document.createElement('div');
        div.className = 'kill-item';
        div.textContent = `${item.killer} ➔ ${item.victim}`;
        this.killFeedEl.appendChild(div);
      }
    }
  }

  updateResultModalHostControls({ victory, isMultiplayer, isHost, mapId, mode }) {
    const hasNext =
      (mode || GAME_MODES.CAMPAIGN) === GAME_MODES.CAMPAIGN &&
      Boolean(this.getNextCampaignMapId(mapId));
    if (!isMultiplayer || isHost) {
      this.btnResultRetry?.classList.remove('hidden');
      this.btnResultNext?.classList.toggle('hidden', !(victory && hasNext));
      if (this.resultHostNote) {
        this.resultHostNote.classList.add('hidden');
        this.resultHostNote.textContent = '';
      }
    } else {
      this.btnResultRetry?.classList.add('hidden');
      this.btnResultNext?.classList.add('hidden');
      if (this.resultHostNote) {
        this.resultHostNote.textContent =
          '⏳ 等待房長選擇再次挑戰或下一關…（可自行返回大廳，不會影響其他隊友）';
        this.resultHostNote.classList.remove('hidden');
      }
    }
  }

  showResultModal({ victory, me, mapId, difficulty, mode = GAME_MODES.CAMPAIGN, isMultiplayer = false, isHost = true }) {
    const meta = this.getMissionMeta(mapId);
    const diffCfg = getDifficultyConfig(difficulty || this.profile.difficulty);
    const stageText = meta ? `關卡 ${meta.code} ${meta.mapDef?.name || ''} — ` : '';
    this.resultTitle.textContent = victory
      ? '任務完成！MISSION ACCOMPLISHED'
      : '行動失敗！KILLED IN ACTION';
    this.resultTitle.style.color = victory ? '#facc15' : '#ef4444';
    if (this.resultMedalBanner) {
      if (victory) {
        this.resultMedalBanner.className = `result-medal-banner medal-${diffCfg.medal}`;
        this.resultMedalBanner.innerHTML = `<span class="diff-medal-dot ${diffCfg.medal}"></span><span>${diffCfg.medalLabel}通關 ｜ ${diffCfg.fullLabel} 難度達成！</span>`;
      } else {
        this.resultMedalBanner.className = 'result-medal-banner hidden';
        this.resultMedalBanner.innerHTML = '';
      }
    }
    this.resultSub.textContent = victory
      ? `${stageText}以【${diffCfg.fullLabel}】成功突破敵軍防線並搭上直升機撤離！戰功已計入軍階與軍需處。`
      : `${stageText}你在激戰中倒下了，回大廳將停留在本關或可隨時重整裝備再戰！`;

    const acc =
      me && me.shotsFired > 0
        ? Math.min(100, Math.round((me.shotsHit / me.shotsFired) * 100))
        : 0;
    const rank = getRankForScore(this.profile.totalScore);

    this.resultStats.innerHTML = `
      <div>殲滅敵軍: <strong style="color:#facc15">${me?.kills || 0}</strong></div>
      <div>命中率: <strong style="color:#4ade80">${acc}%</strong></div>
      <div>本場戰功: <strong style="color:#38bdf8">+${me?.score || 0}</strong></div>
      <div>可用戰功 / 階級: <strong>${this.profile.meritPoints || 0} / ${rank.title}</strong></div>
    `;

    if (this.resultTip) {
      if (victory) {
        this.resultTip.classList.add('hidden');
      } else {
        const diffHint =
          diffCfg.id !== 'recruit' ? '若覺得太硬，也可回大廳切換為「新兵 (簡單)」難度！' : '';
        this.resultTip.textContent =
          `💡 戰術提示：善用戰術翻滾 (Space) 可閃避敵人子彈、殭屍撲擊並大幅減輕戰車砲彈爆風傷害；對付重甲戰車別忘了切 RPG-7 或手榴彈！${diffHint}`;
        this.resultTip.classList.remove('hidden');
      }
    }

    this.updateResultModalHostControls({
      victory,
      isMultiplayer,
      isHost,
      mapId,
      mode,
    });
    this.resultModal.classList.remove('hidden');
  }
}
