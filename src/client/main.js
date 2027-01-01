// Main Client Entrypoint: Input Loop, Transport Binding, Canvas Resize & Match Lifecycle

import { GAME_MODES, getDifficultyConfig, normalizeDifficulty } from '../shared/constants.js';
import { loadProfile, saveProfile } from './storage.js';
import { SoundEngine } from './audio.js';
import { LocalTransport, WebSocketTransport } from './transport.js';
import { BattlefieldRenderer } from './renderer.js';
import { GameUI } from './ui.js';
import { TouchControls } from './touchControls.js';

class EndlessWarClient {
  constructor() {
    this.profile = loadProfile();
    this.sound = new SoundEngine();
    this.sound.enabled = this.profile.soundEnabled;

    this.canvas = document.getElementById('battle-canvas');
    this.renderer = new BattlefieldRenderer(this.canvas);
    this.renderer.goreFx = this.profile.goreFx;

    this.transport = null;
    this.inBattle = false;
    this.resultShown = false;
    this.resultModalState = null;
    this.currentHostId = null;
    this.noticeBannerTimer = 0;
    this.activeMatchMeta = null;
    this.lastMatchResult = null;

    this.keys = new Set();
    this.mouseX = 400;
    this.mouseY = 300;
    this.mouseDownLeft = false;
    this.pendingSlot = 0;
    this.pendingReload = false;
    this.pendingQuickGrenade = false;
    this.pendingDash = false;
    this.currentActiveSlot = 1;
    this.lastPlayerWorldPos = null;
    this.lastPlayerAngle = 0;
    this._lastControlsModalHidden = true;

    this.touchControls = new TouchControls({
      onReload: () => {
        this.sound.unlock();
        this.pendingReload = true;
      },
      onDash: () => {
        this.sound.unlock();
        this.pendingDash = true;
      },
      onGrenade: () => {
        this.sound.unlock();
        this.pendingQuickGrenade = true;
      },
      onCycleWeapon: () => {
        this.sound.unlock();
        this.pendingSlot = (this.currentActiveSlot % 4) + 1;
      },
    });

    this.ui = new GameUI({
      profile: this.profile,
      onSaveProfile: (updated) => {
        this.profile = saveProfile(updated);
        this.sound.enabled = this.profile.soundEnabled;
        this.renderer.goreFx = this.profile.goreFx;
        this.ui.profile = this.profile;
      },
      onLaunchMatch: (opts, preferResetRoom = false) => {
        if (preferResetRoom && this.transport?.isMultiplayer) {
          if (this.currentHostId !== this.transport.localPlayerId) {
            return;
          }
          const isCoopOrCamp =
            opts.mode === GAME_MODES.CAMPAIGN || opts.mode === GAME_MODES.COOP_WAVE;
          const matchDifficulty = normalizeDifficulty(opts.difficulty || this.profile.difficulty);
          const perks = this.consumeSortiePerks(isCoopOrCamp);
          if (
            this.transport.resetRoom({
              mapId: opts.mapId,
              mode: opts.mode,
              difficulty: matchDifficulty,
              ...perks,
            })
          ) {
            this.resultShown = false;
            this.resultModalState = null;
            this.lastMatchResult = null;
            this.activeMatchMeta = {
              mapId: opts.mapId,
              mode: opts.mode,
              difficulty: matchDifficulty,
              useWebSocket: true,
            };
            return;
          }
        }
        this.startMatch(opts);
      },
      onReturnToMenu: (fromResultModal = false) => this.stopMatchAndReturn(fromResultModal),
      onSwitchSlot: (slot) => {
        this.pendingSlot = slot;
      },
    });

    this.bindInputs();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
    requestAnimationFrame(() => this.ui.renderEquipmentBays());

    this.lastFrameTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  handleResize() {
    if (!this.inBattle) {
      this.ui.renderEquipmentBays();
    }
    const stage = this.canvas.parentElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width > 10 && rect.height > 10) {
      this.renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
    }
  }

  bindInputs() {
    // Use event.code so WASD / 1234 / R work smoothly even if Chinese IME (注音) is active!
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!this.inBattle) return;

      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space' ||
        code === 'KeyR' ||
        code === 'KeyG' ||
        code === 'Digit1' ||
        code === 'Digit2' ||
        code === 'Digit3' ||
        code === 'Digit4' ||
        code === 'Numpad1' ||
        code === 'Numpad2' ||
        code === 'Numpad3' ||
        code === 'Numpad4'
      ) {
        this.touchControls?.notifyKeyboardInput();
      }

      this.keys.add(code);

      if (code === 'Digit1' || code === 'Numpad1') this.pendingSlot = 1;
      else if (code === 'Digit2' || code === 'Numpad2') this.pendingSlot = 2;
      else if (code === 'Digit3' || code === 'Numpad3') this.pendingSlot = 3;
      else if (code === 'Digit4' || code === 'Numpad4') this.pendingSlot = 4;
      else if (code === 'KeyR') this.pendingReload = true;
      else if (code === 'KeyG') this.pendingQuickGrenade = true;
      else if (code === 'Space') this.pendingDash = true;
      else if (code === 'Escape') {
        const modal = document.getElementById('controls-modal');
        modal?.classList.toggle('hidden');
        this.touchControls?.syncVisibility();
      }
    });

    const touchToggleBtn = document.getElementById('btn-hud-touch');
    touchToggleBtn?.addEventListener('click', () => {
      this.sound.unlock();
      this.touchControls?.toggleManual();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDownLeft = false;
    });

    this.canvas.addEventListener('mousemove', (e) => {
      if (this.touchControls?.isRecentTouch()) return;
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      this.sound.unlock();
      if (this.touchControls?.isRecentTouch()) return;
      this.canvas.focus();
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;

      if (e.button === 0) {
        this.mouseDownLeft = true;
      } else if (e.button === 2) {
        e.preventDefault();
        this.pendingQuickGrenade = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDownLeft = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.inBattle) return;
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        const next = ((this.currentActiveSlot - 1 + dir + 4) % 4) + 1;
        this.pendingSlot = next;
      },
      { passive: false }
    );
  }

  consumeSortiePerks(applyPerks) {
    let startArmor = 100;
    let escortCount = 0;
    let spawnCobra = false;
    if (applyPerks) {
      escortCount = Math.min(2, this.profile.escortStock || 0, this.profile.equipEscorts || 0);
      const useHeavyArmor =
        (this.profile.armorStock || 0) > 0 && Boolean(this.profile.equipHeavyArmor);
      if (useHeavyArmor) {
        startArmor = 200;
        this.profile.armorStock = Math.max(0, (this.profile.armorStock || 0) - 1);
        if (this.profile.armorStock <= 0) {
          this.profile.equipHeavyArmor = false;
        }
      }
      if (escortCount > 0) {
        this.profile.escortStock = Math.max(0, (this.profile.escortStock || 0) - escortCount);
        this.profile.equipEscorts = Math.min(
          this.profile.equipEscorts || 0,
          this.profile.escortStock
        );
      }
      if (this.profile.cobraReady) {
        spawnCobra = true;
        this.profile.cobraReady = false;
      }
    }
    this.profile = saveProfile(this.profile);
    this.ui.profile = this.profile;
    return { startArmor, escortCount, spawnCobra };
  }

  startMatch({ mapId, mode, difficulty, useWebSocket, wsUrl, roomId }) {
    this.sound.unlock();
    if (this.transport) {
      this.transport.disconnect();
      this.transport = null;
    }

    const matchDifficulty = normalizeDifficulty(difficulty || this.profile.difficulty);
    this.keys.clear();
    this.mouseDownLeft = false;
    this.resultShown = false;
    this.lastMatchResult = null;
    this.lastPlayerWorldPos = null;
    this.lastPlayerAngle = 0;
    this.inBattle = true;
    this.touchControls.setInBattle(true);
    this.activeMatchMeta = {
      mapId,
      mode,
      difficulty: matchDifficulty,
      useWebSocket: Boolean(useWebSocket && wsUrl),
    };

    if (!useWebSocket && mode === GAME_MODES.CAMPAIGN) {
      this.profile.lastMissionId = mapId;
    }
    const isCoopOrCamp = mode === GAME_MODES.CAMPAIGN || mode === GAME_MODES.COOP_WAVE;
    const { startArmor, escortCount, spawnCobra } = this.consumeSortiePerks(isCoopOrCamp);

    this.ui.showBattleScreen();
    this.handleResize();
    this.canvas.focus();

    if (useWebSocket && wsUrl) {
      this.transport = new WebSocketTransport({
        wsUrl,
        roomId,
        mode,
        mapId,
        difficulty: matchDifficulty,
        playerName: this.profile.playerName,
        loadout: this.profile.loadout,
        startArmor,
        escortCount,
        spawnCobra,
        onReady: (packet) => {
          this.resultShown = false;
          this.resultModalState = null;
          this.currentHostId = packet?.hostId || packet?.snapshot?.hostId || null;
          const syncedDiff = normalizeDifficulty(
            packet?.difficulty || packet?.snapshot?.difficulty || matchDifficulty
          );
          if (packet?.mapId) {
            this.activeMatchMeta = {
              mapId: packet.mapId,
              mode: packet.mode || mode,
              difficulty: syncedDiff,
              useWebSocket: true,
            };
            this.ui.syncMultiplayerRoomMeta({
              mapId: packet.mapId,
              mode: packet.mode || mode,
              difficulty: syncedDiff,
            });
          }
          this.noticeBannerTimer = 0;
          document.getElementById('result-modal')?.classList.add('hidden');
          const mapDef = this.transport.getMapDef();
          this.renderer.initMap(mapDef);
          const sp = mapDef.playerSpawn;
          if (sp) {
            this.lastPlayerWorldPos = { x: sp.x, y: sp.y };
            this.renderer.camX = Math.max(0, sp.x - this.renderer.viewW / 2);
            this.renderer.camY = Math.max(0, sp.y - this.renderer.viewH / 2);
          }
          this.touchControls.setInBattle(true);
        },
        onError: (msg) => {
          // Fallback gracefully to Local Bot Arena if server isn't reachable
          this.noticeBannerTimer = 4.5;
          const banner = document.getElementById('center-banner');
          banner.textContent = `${msg} — 已自動切換為本地 AI 模擬模式`;
          banner.classList.remove('hidden');
          this.activeMatchMeta = {
            mapId,
            mode,
            difficulty: matchDifficulty,
            useWebSocket: false,
          };
          this.transport = new LocalTransport({
            mapId,
            mode,
            difficulty: matchDifficulty,
            playerName: this.profile.playerName,
            loadout: this.profile.loadout,
            enableAllies: this.profile.enableAllies,
            botCount: 5,
            startArmor,
            escortCount,
            spawnCobra,
          });
          this.renderer.initMap(this.transport.getMapDef());
        },
      });
      this.renderer.initMap(this.transport.getMapDef());
    } else {
      this.transport = new LocalTransport({
        mapId,
        mode,
        difficulty: matchDifficulty,
        playerName: this.profile.playerName,
        loadout: this.profile.loadout,
        enableAllies: this.profile.enableAllies,
        botCount: 5,
        startArmor,
        escortCount,
        spawnCobra,
      });
      this.renderer.initMap(this.transport.getMapDef());

      // Center camera on player spawn immediately
      const sp = this.transport.getMapDef().playerSpawn;
      if (sp) {
        this.lastPlayerWorldPos = { x: sp.x, y: sp.y };
        this.renderer.camX = Math.max(0, sp.x - this.renderer.viewW / 2);
        this.renderer.camY = Math.max(0, sp.y - this.renderer.viewH / 2);
      }
    }
  }

  stopMatchAndReturn(fromResultModal = false) {
    if (this.transport) {
      this.transport.disconnect();
      this.transport = null;
    }
    this.inBattle = false;
    this.touchControls.setInBattle(false);
    this.lastPlayerWorldPos = null;
    this.currentHostId = null;
    this.resultModalState = null;
    this.keys.clear();
    this.mouseDownLeft = false;
    this.ui.showMenuScreen();

    if (
      fromResultModal &&
      this.lastMatchResult?.victory &&
      !this.lastMatchResult.useWebSocket &&
      this.lastMatchResult.mode === GAME_MODES.CAMPAIGN
    ) {
      this.ui.selectMissionByMapId(this.lastMatchResult.mapId);
      this.ui.advanceToNextMission();
      this.profile.lastMissionId = this.ui.getSelectedCampaignMapId();
      this.profile = saveProfile(this.profile);
      this.ui.profile = this.profile;
    } else if (
      this.activeMatchMeta &&
      !this.activeMatchMeta.useWebSocket &&
      this.activeMatchMeta.mode === GAME_MODES.CAMPAIGN
    ) {
      this.ui.selectMissionByMapId(this.activeMatchMeta.mapId);
    }
  }

  gatherInputCommand() {
    let moveX = 0;
    let moveY = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    if (this.touchControls?.enabled) {
      moveX += this.touchControls.moveX;
      moveY += this.touchControls.moveY;
      const mag = Math.hypot(moveX, moveY);
      if (mag > 1) {
        moveX /= mag;
        moveY /= mag;
      }

      const maxAimDist = Math.min(310, Math.min(this.renderer.viewW, this.renderer.viewH) * 0.44);
      const aimDist = Math.max(85, maxAimDist * (this.touchControls.aimDistanceRatio || 0.6));
      const anchorX = this.lastPlayerWorldPos
        ? this.lastPlayerWorldPos.x
        : this.renderer.camX + this.renderer.viewW / 2;
      const anchorY = this.lastPlayerWorldPos
        ? this.lastPlayerWorldPos.y
        : this.renderer.camY + this.renderer.viewH / 2;
      const effectiveAimAngle = this.touchControls.hasAimAngle
        ? this.touchControls.aimAngle
        : this.lastPlayerAngle || 0;
      const aimX = anchorX + Math.cos(effectiveAimAngle) * aimDist;
      const aimY = anchorY + Math.sin(effectiveAimAngle) * aimDist;
      this.mouseX = aimX - this.renderer.camX;
      this.mouseY = aimY - this.renderer.camY;
    }

    const worldMouse = this.renderer.screenToWorld(this.mouseX, this.mouseY);

    const cmd = {
      moveX,
      moveY,
      aimX: worldMouse.x,
      aimY: worldMouse.y,
      shooting: this.touchControls?.enabled
        ? Boolean(this.touchControls.shooting)
        : this.mouseDownLeft,
      selectSlot: this.pendingSlot,
      reload: this.pendingReload,
      quickGrenade: this.pendingQuickGrenade,
      dash: this.pendingDash,
    };

    this.pendingSlot = 0;
    this.pendingReload = false;
    this.pendingQuickGrenade = false;
    this.pendingDash = false;
    return cmd;
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.inBattle && this.transport) {
      const controlsModal = document.getElementById('controls-modal');
      const modalHidden = !controlsModal || controlsModal.classList.contains('hidden');
      if (modalHidden !== this._lastControlsModalHidden) {
        this._lastControlsModalHidden = modalHidden;
        this.touchControls?.syncVisibility();
      }

      if (this.noticeBannerTimer > 0) {
        this.noticeBannerTimer = Math.max(0, this.noticeBannerTimer - dt);
      }

      const cmd = this.gatherInputCommand();
      this.transport.sendInput(cmd);

      const { snapshot, events, localPlayerId, pingMs, hostId } = this.transport.update(dt);

      if (snapshot) {
        const activeHostId = hostId || snapshot.hostId || null;
        if (this.transport.isMultiplayer && activeHostId && activeHostId !== this.currentHostId) {
          const prevHost = this.currentHostId;
          this.currentHostId = activeHostId;
          if (this.resultShown && this.resultModalState) {
            this.ui.updateResultModalHostControls({
              ...this.resultModalState,
              isHost: this.currentHostId === localPlayerId,
            });
          } else if (prevHost && this.currentHostId === localPlayerId) {
            this.noticeBannerTimer = 3.0;
            const banner = document.getElementById('center-banner');
            if (banner) {
              banner.textContent = '房長已離開，你已自動接任新房長！';
              banner.classList.remove('hidden');
            }
          }
        }

        const me = snapshot.units.find((u) => u.id === localPlayerId);
        if (me) {
          this.currentActiveSlot = me.activeSlot;
          this.lastPlayerWorldPos = { x: me.x, y: me.y };
          if (typeof me.angle === 'number' && Number.isFinite(me.angle)) {
            this.lastPlayerAngle = me.angle;
          }
        }

        const lx = me ? me.x : this.renderer.camX + this.renderer.viewW / 2;
        const ly = me ? me.y : this.renderer.camY + this.renderer.viewH / 2;

        this.renderer.handleEvents(events, this.sound, lx, ly);
        this.renderer.updateVisuals(dt, me, this.mouseX, this.mouseY);
        this.renderer.render(snapshot, localPlayerId, this.mouseX, this.mouseY);
        this.ui.updateCombatHud(
          snapshot,
          localPlayerId,
          this.transport.isMultiplayer,
          pingMs,
          this.noticeBannerTimer > 0
        );

        // Handle Campaign Mission Victory / Defeat
        if (!this.resultShown && (snapshot.missionCompleted || snapshot.missionFailed)) {
          this.resultShown = true;
          this.touchControls.setInBattle(false);
          const matchDifficulty = normalizeDifficulty(
            snapshot.difficulty || this.activeMatchMeta?.difficulty || this.profile.difficulty
          );
          this.lastMatchResult = {
            victory: snapshot.missionCompleted,
            mapId: snapshot.mapId,
            mode: snapshot.mode,
            difficulty: matchDifficulty,
            useWebSocket: this.transport.isMultiplayer,
          };
          if (me && me.score > 0) {
            this.profile.totalScore += me.score;
            this.profile.meritPoints = (this.profile.meritPoints || 0) + me.score;
          }
          if (snapshot.missionCompleted) {
            if (!this.profile.clearedMissions.includes(snapshot.mapId)) {
              this.profile.clearedMissions.push(snapshot.mapId);
            }
            if (!this.profile.clearedDifficulties || typeof this.profile.clearedDifficulties !== 'object') {
              this.profile.clearedDifficulties = {};
            }
            const prevDiff = this.profile.clearedDifficulties[snapshot.mapId];
            if (
              !prevDiff ||
              getDifficultyConfig(matchDifficulty).rankOrder >=
                getDifficultyConfig(prevDiff).rankOrder
            ) {
              this.profile.clearedDifficulties[snapshot.mapId] = matchDifficulty;
            }
          }
          this.profile = saveProfile(this.profile);
          this.ui.profile = this.profile;
          const isHost =
            !this.transport.isMultiplayer ||
            (activeHostId || this.currentHostId) === localPlayerId;
          this.resultModalState = {
            victory: snapshot.missionCompleted,
            isMultiplayer: this.transport.isMultiplayer,
            mapId: snapshot.mapId,
            mode: snapshot.mode,
          };
          setTimeout(() => {
            if (this.inBattle) {
              this.ui.showResultModal({
                victory: snapshot.missionCompleted,
                me,
                mapId: snapshot.mapId,
                difficulty: matchDifficulty,
                mode: snapshot.mode,
                isMultiplayer: this.transport.isMultiplayer,
                isHost,
              });
            }
          }, 550);
        }
      } else if (this.transport.isMultiplayer) {
        const banner = document.getElementById('center-banner');
        if (banner && this.noticeBannerTimer <= 0) {
          banner.textContent = '🌐 正在連線至多人房間...';
          banner.classList.remove('hidden');
        }
      }
    }

    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__ENDLESS_WAR__ = new EndlessWarClient();
});
