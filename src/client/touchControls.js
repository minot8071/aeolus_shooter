// Adaptive Mobile Twin-Stick Touch Controls & Pure Input Math Helpers

/**
 * Determine whether touch controls should start enabled.
 * Returns false on desktop PCs and touchscreen Windows laptops that have a fine pointer.
 */
export function detectShouldEnableTouch({
  coarsePointer = false,
  anyFinePointer = true,
  maxTouchPoints = 0,
} = {}) {
  return Boolean(coarsePointer || (!anyFinePointer && maxTouchPoints > 0));
}

/**
 * Compute analog movement stick vector from pointer displacement relative to pad center.
 */
export function computeMoveStick(dx, dy, maxRadius = 48, deadzone = 0.14) {
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxRadius);
  const norm = maxRadius > 0 ? clamped / maxRadius : 0;
  const angle = Math.atan2(dy, dx);
  const knobX = dist > 1e-4 ? Math.cos(angle) * clamped : 0;
  const knobY = dist > 1e-4 ? Math.sin(angle) * clamped : 0;

  if (norm < deadzone) {
    return { moveX: 0, moveY: 0, norm: 0, angle: 0, knobX, knobY };
  }

  const mag = Math.max(0, Math.min(1, (norm - deadzone) / (1 - deadzone)));
  return {
    moveX: Math.cos(angle) * mag,
    moveY: Math.sin(angle) * mag,
    norm: mag,
    angle,
    knobX,
    knobY,
  };
}

/**
 * Compute right aim/fire stick state from pointer displacement relative to pad center.
 * Maps radial pull to aimDistanceRatio in [0.32, 1.0] for variable throw distance.
 */
export function computeAimStick(
  dx,
  dy,
  maxRadius = 48,
  aimDeadzone = 0.12,
  fireThreshold = 0.28
) {
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxRadius);
  const norm = maxRadius > 0 ? clamped / maxRadius : 0;
  const angle = Math.atan2(dy, dx);
  const knobX = dist > 1e-4 ? Math.cos(angle) * clamped : 0;
  const knobY = dist > 1e-4 ? Math.sin(angle) * clamped : 0;

  if (norm < aimDeadzone) {
    return {
      active: false,
      shooting: false,
      aimAngle: 0,
      aimDistanceRatio: 0.55,
      norm: 0,
      knobX,
      knobY,
    };
  }

  const ratio = 0.32 + ((norm - aimDeadzone) / (1 - aimDeadzone)) * 0.68;
  const aimDistanceRatio = Math.max(0.32, Math.min(1.0, ratio));
  const shooting = norm >= fireThreshold;

  return {
    active: true,
    shooting,
    aimAngle: angle,
    aimDistanceRatio,
    norm,
    knobX,
    knobY,
  };
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export class TouchControls {
  constructor({ onReload, onDash, onGrenade, onCycleWeapon } = {}) {
    this.onReload = onReload || null;
    this.onDash = onDash || null;
    this.onGrenade = onGrenade || null;
    this.onCycleWeapon = onCycleWeapon || null;

    this.enabled = false;
    this.inBattle = false;
    this.manualOverride = null;
    this.lastTouchMs = -1000;

    this.movePointerId = null;
    this.aimPointerId = null;

    this.moveX = 0;
    this.moveY = 0;
    this.aimAngle = 0;
    this.aimDistanceRatio = 0.55;
    this.hasAimAngle = false;
    this.shooting = false;

    this.root = null;
    this.movePad = null;
    this.moveKnob = null;
    this.aimPad = null;
    this.aimKnob = null;
    this.btnWeapon = null;
    this.btnReload = null;
    this.btnDash = null;
    this.btnGrenade = null;
    this.hudToggleBtn = null;
    this.controlsModal = null;

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    this.root = document.getElementById('touch-controls');
    this.movePad = document.getElementById('touch-move-pad');
    this.moveKnob = document.getElementById('touch-move-knob');
    this.aimPad = document.getElementById('touch-aim-pad');
    this.aimKnob = document.getElementById('touch-aim-knob');
    this.btnWeapon = document.getElementById('touch-btn-weapon');
    this.btnReload = document.getElementById('touch-btn-reload');
    this.btnDash = document.getElementById('touch-btn-dash');
    this.btnGrenade = document.getElementById('touch-btn-grenade');
    this.hudToggleBtn = document.getElementById('btn-hud-touch');
    this.controlsModal = document.getElementById('controls-modal');

    this.enabled = detectShouldEnableTouch({
      coarsePointer: Boolean(window.matchMedia?.('(pointer: coarse)')?.matches),
      anyFinePointer: Boolean(window.matchMedia?.('(any-pointer: fine)')?.matches),
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
    });

    this.bindEvents();
    this.syncVisibility();
  }

  getStickMetrics(pad) {
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width > 0 ? Math.max(28, rect.width * 0.36) : 48;
    return { cx, cy, maxRadius };
  }

  safeCapturePointer(el, pointerId) {
    try {
      if (el && typeof el.setPointerCapture === 'function') {
        el.setPointerCapture(pointerId);
      }
    } catch {
      // Synthetic pointer events may not have an active browser pointer ID.
    }
  }

  bindEvents() {
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') {
          this.lastTouchMs = nowMs();
          if (this.manualOverride === null && !this.enabled) {
            this.setEnabled(true);
          }
        } else if (e.pointerType === 'mouse') {
          this.maybeSwitchToDesktop();
        }
      },
      { passive: true }
    );

    window.addEventListener(
      'touchstart',
      () => {
        this.lastTouchMs = nowMs();
        if (this.manualOverride === null && !this.enabled) {
          this.setEnabled(true);
        }
      },
      { passive: true }
    );

    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'mouse') {
          this.maybeSwitchToDesktop();
        }
      },
      { passive: true }
    );

    window.addEventListener('blur', () => this.resetState());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.resetState();
      }
    });

    if (this.movePad) {
      const updateMove = (e) => {
        const { cx, cy, maxRadius } = this.getStickMetrics(this.movePad);
        const res = computeMoveStick(e.clientX - cx, e.clientY - cy, maxRadius);
        this.moveX = res.moveX;
        this.moveY = res.moveY;
        if (this.moveKnob) {
          this.moveKnob.style.transform = `translate(${res.knobX.toFixed(1)}px, ${res.knobY.toFixed(1)}px)`;
        }
        if (this.aimPointerId === null && res.norm > 0) {
          this.aimAngle = res.angle;
          this.aimDistanceRatio = 0.55;
          this.hasAimAngle = true;
        }
      };

      const releaseMove = (e) => {
        if (e.pointerId !== this.movePointerId) return;
        this.movePointerId = null;
        this.moveX = 0;
        this.moveY = 0;
        if (this.moveKnob) {
          this.moveKnob.style.transform = 'translate(0px, 0px)';
        }
      };

      this.movePad.addEventListener('pointerdown', (e) => {
        if (this.movePointerId !== null) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.pointerType === 'touch') {
          this.lastTouchMs = nowMs();
        }
        this.movePointerId = e.pointerId;
        this.safeCapturePointer(this.movePad, e.pointerId);
        updateMove(e);
      });

      this.movePad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.movePointerId) return;
        e.preventDefault();
        updateMove(e);
      });

      this.movePad.addEventListener('pointerup', releaseMove);
      this.movePad.addEventListener('pointercancel', releaseMove);
      this.movePad.addEventListener('lostpointercapture', releaseMove);
      window.addEventListener('pointerup', releaseMove);
      window.addEventListener('pointercancel', releaseMove);
    }

    if (this.aimPad) {
      const updateAim = (e) => {
        const { cx, cy, maxRadius } = this.getStickMetrics(this.aimPad);
        const res = computeAimStick(e.clientX - cx, e.clientY - cy, maxRadius);
        if (this.aimKnob) {
          this.aimKnob.style.transform = `translate(${res.knobX.toFixed(1)}px, ${res.knobY.toFixed(1)}px)`;
          this.aimKnob.classList.toggle('aiming', res.active && !res.shooting);
          this.aimKnob.classList.toggle('firing', res.shooting);
        }
        if (res.active) {
          this.aimAngle = res.aimAngle;
          this.aimDistanceRatio = res.aimDistanceRatio;
          this.hasAimAngle = true;
          this.shooting = res.shooting;
        } else {
          this.shooting = false;
        }
      };

      const releaseAim = (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        this.aimPointerId = null;
        this.shooting = false;
        if (this.aimKnob) {
          this.aimKnob.style.transform = 'translate(0px, 0px)';
          this.aimKnob.classList.remove('aiming', 'firing');
        }
      };

      this.aimPad.addEventListener('pointerdown', (e) => {
        if (this.aimPointerId !== null) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.pointerType === 'touch') {
          this.lastTouchMs = nowMs();
        }
        this.aimPointerId = e.pointerId;
        this.safeCapturePointer(this.aimPad, e.pointerId);
        updateAim(e);
      });

      this.aimPad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        e.preventDefault();
        updateAim(e);
      });

      this.aimPad.addEventListener('pointerup', releaseAim);
      this.aimPad.addEventListener('pointercancel', releaseAim);
      this.aimPad.addEventListener('lostpointercapture', releaseAim);
      window.addEventListener('pointerup', releaseAim);
      window.addEventListener('pointercancel', releaseAim);
    }

    const bindAction = (el, handler) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.pointerType === 'touch') {
          this.lastTouchMs = nowMs();
        }
        handler?.();
      });
    };

    bindAction(this.btnWeapon, () => this.onCycleWeapon?.());
    bindAction(this.btnReload, () => this.onReload?.());
    bindAction(this.btnDash, () => this.onDash?.());
    bindAction(this.btnGrenade, () => this.onGrenade?.());
  }

  maybeSwitchToDesktop() {
    if (
      this.manualOverride === null &&
      this.enabled &&
      nowMs() - this.lastTouchMs > 650 &&
      this.movePointerId === null &&
      this.aimPointerId === null
    ) {
      this.setEnabled(false);
    }
  }

  notifyKeyboardInput() {
    if (
      this.manualOverride === null &&
      this.enabled &&
      this.movePointerId === null &&
      this.aimPointerId === null
    ) {
      this.setEnabled(false);
    }
  }

  setEnabled(flag) {
    const next = Boolean(flag);
    if (this.enabled === next) {
      this.syncVisibility();
      return;
    }
    this.enabled = next;
    if (!next) {
      this.resetState();
    }
    this.syncVisibility();
  }

  toggleManual() {
    const next = !this.enabled;
    this.manualOverride = next;
    this.setEnabled(next);
    return this.enabled;
  }

  setInBattle(flag) {
    this.inBattle = Boolean(flag);
    if (!this.inBattle) {
      this.resetState();
    }
    this.syncVisibility();
  }

  resetState() {
    this.movePointerId = null;
    this.aimPointerId = null;
    this.moveX = 0;
    this.moveY = 0;
    this.shooting = false;
    this.hasAimAngle = false;
    this.aimDistanceRatio = 0.55;

    if (this.moveKnob) {
      this.moveKnob.style.transform = 'translate(0px, 0px)';
    }
    if (this.aimKnob) {
      this.aimKnob.style.transform = 'translate(0px, 0px)';
      this.aimKnob.classList.remove('aiming', 'firing');
    }
  }

  syncVisibility() {
    if (typeof document === 'undefined') return;
    if (!this.controlsModal) {
      this.controlsModal = document.getElementById('controls-modal');
    }
    const modalOpen = Boolean(
      this.controlsModal && !this.controlsModal.classList.contains('hidden')
    );
    const show = this.enabled && this.inBattle && !modalOpen;

    if (modalOpen && (this.movePointerId !== null || this.aimPointerId !== null || this.shooting)) {
      this.resetState();
    }

    this.root?.classList.toggle('hidden', !show);
    document.body?.classList.toggle('touch-controls-enabled', show);

    if (this.hudToggleBtn) {
      this.hudToggleBtn.classList.toggle('active', this.enabled);
      this.hudToggleBtn.setAttribute('aria-pressed', this.enabled ? 'true' : 'false');
    }
  }
}
