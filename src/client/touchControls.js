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
 * Strictly classify whether a viewport X coordinate belongs to the left movement half.
 */
export function isLeftHalfTouch(clientX, viewportWidth) {
  return Number(clientX) < Number(viewportWidth) * 0.5;
}

/**
 * Compute right shoot / drag-to-aim stick state from pointer displacement relative
 * to the finger's touch-down origin (aimOriginX, aimOriginY).
 * Pressing without dragging fires immediately WITHOUT turning the character.
 * Dragging beyond aimDragThresholdPx aims and scales aimDistanceRatio in [0.35, 1.0].
 */
export function computeAimStick(
  dx,
  dy,
  maxRadius = 52,
  aimDragThresholdPx = 18,
  alreadyDragging = false
) {
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxRadius);
  const threshold = alreadyDragging
    ? Math.min(8, aimDragThresholdPx * 0.45)
    : aimDragThresholdPx;

  if (dist < threshold) {
    return {
      active: false,
      dragged: false,
      shooting: true,
      aimAngle: 0,
      aimDistanceRatio: 0.6,
      norm: 0,
      knobX: 0,
      knobY: 0,
    };
  }

  const angle = Math.atan2(dy, dx);
  const knobX = Math.cos(angle) * clamped;
  const knobY = Math.sin(angle) * clamped;
  const span = Math.max(1, maxRadius - aimDragThresholdPx);
  const dragNorm = Math.max(0, Math.min(1, (clamped - aimDragThresholdPx) / span));
  const aimDistanceRatio = 0.35 + dragNorm * 0.65;

  return {
    active: true,
    dragged: true,
    shooting: true,
    aimAngle: angle,
    aimDistanceRatio,
    norm: maxRadius > 0 ? clamped / maxRadius : 0,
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
    this.moveOriginX = 0;
    this.moveOriginY = 0;
    this.aimOriginX = 0;
    this.aimOriginY = 0;
    this.aimDragged = false;
    this.lastManualAimMs = -1000;

    this.moveX = 0;
    this.moveY = 0;
    this.aimAngle = 0;
    this.aimDistanceRatio = 0.55;
    this.hasAimAngle = false;
    this.shooting = false;

    this.root = null;
    this.leftZone = null;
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
    this.leftZone = document.getElementById('touch-left-zone') || this.movePad;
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
    const padRadius = rect.width > 0 ? rect.width / 2 : 56;
    const maxRadius = rect.width > 0 ? Math.max(28, rect.width * 0.36) : 48;
    return { cx, cy, padRadius, maxRadius };
  }

  isRecentTouch() {
    return Boolean(this.enabled || nowMs() - this.lastTouchMs < 800);
  }

  resetMovePadVisual() {
    if (this.moveKnob) {
      this.moveKnob.style.transform = 'translate(0px, 0px)';
    }
    if (this.movePad) {
      this.movePad.classList.remove('floating');
      this.movePad.style.left = '';
      this.movePad.style.top = '';
      this.movePad.style.bottom = '';
    }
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

    if (this.leftZone) {
      const updateMove = (e) => {
        const { maxRadius } = this.movePad
          ? this.getStickMetrics(this.movePad)
          : { maxRadius: 48 };
        const res = computeMoveStick(
          e.clientX - this.moveOriginX,
          e.clientY - this.moveOriginY,
          maxRadius
        );
        this.moveX = res.moveX;
        this.moveY = res.moveY;
        if (this.moveKnob) {
          this.moveKnob.style.transform = `translate(${res.knobX.toFixed(1)}px, ${res.knobY.toFixed(1)}px)`;
        }
        // Only follow movement facing when not aiming and after 450ms post-aim hold
        if (
          res.norm > 0 &&
          this.aimPointerId === null &&
          nowMs() - this.lastManualAimMs > 450
        ) {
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
        this.resetMovePadVisual();
      };

      this.leftZone.addEventListener('pointerdown', (e) => {
        if (
          this.movePointerId !== null ||
          e.pointerId === this.aimPointerId ||
          !isLeftHalfTouch(e.clientX, window.innerWidth)
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (e.pointerType === 'touch') {
          this.lastTouchMs = nowMs();
        }
        this.movePointerId = e.pointerId;
        this.moveOriginX = e.clientX;
        this.moveOriginY = e.clientY;
        this.moveX = 0;
        this.moveY = 0;
        this.safeCapturePointer(this.leftZone, e.pointerId);

        if (this.movePad) {
          const { padRadius } = this.getStickMetrics(this.movePad);
          const minX = padRadius + 8;
          const maxX = Math.max(minX, window.innerWidth * 0.5 - padRadius - 8);
          const minY = padRadius + 8;
          const maxY = Math.max(minY, window.innerHeight - padRadius - 70);
          const floatX = Math.max(minX, Math.min(maxX, e.clientX));
          const floatY = Math.max(minY, Math.min(maxY, e.clientY));
          const zoneRect =
            this.leftZone !== this.movePad ? this.leftZone.getBoundingClientRect() : { left: 0, top: 0 };
          this.movePad.classList.add('floating');
          this.movePad.style.left = `${(floatX - zoneRect.left).toFixed(1)}px`;
          this.movePad.style.top = `${(floatY - zoneRect.top).toFixed(1)}px`;
          this.movePad.style.bottom = 'auto';
        }
        if (this.moveKnob) {
          this.moveKnob.style.transform = 'translate(0px, 0px)';
        }
      });

      this.leftZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.movePointerId) return;
        e.preventDefault();
        updateMove(e);
      });

      this.leftZone.addEventListener('pointerup', releaseMove);
      this.leftZone.addEventListener('pointercancel', releaseMove);
      this.leftZone.addEventListener('lostpointercapture', releaseMove);
      window.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.movePointerId) return;
        updateMove(e);
      }, { passive: true });
      window.addEventListener('pointerup', releaseMove);
      window.addEventListener('pointercancel', releaseMove);
    }

    if (this.aimPad) {
      const updateAim = (e) => {
        const { maxRadius } = this.getStickMetrics(this.aimPad);
        const res = computeAimStick(
          e.clientX - this.aimOriginX,
          e.clientY - this.aimOriginY,
          maxRadius,
          18,
          this.aimDragged
        );
        this.shooting = true;
        if (res.active) {
          this.aimDragged = true;
          this.aimAngle = res.aimAngle;
          this.aimDistanceRatio = res.aimDistanceRatio;
          this.hasAimAngle = true;
          this.lastManualAimMs = nowMs();
          if (this.aimKnob) {
            this.aimKnob.style.transform = `translate(${res.knobX.toFixed(1)}px, ${res.knobY.toFixed(1)}px)`;
            this.aimKnob.classList.remove('aiming');
            this.aimKnob.classList.add('firing');
          }
        } else if (this.aimKnob) {
          this.aimKnob.style.transform = 'translate(0px, 0px)';
          this.aimKnob.classList.remove('aiming');
          this.aimKnob.classList.add('firing');
        }
      };

      const releaseAim = (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        this.aimPointerId = null;
        this.aimDragged = false;
        this.shooting = false;
        if (this.aimKnob) {
          this.aimKnob.style.transform = 'translate(0px, 0px)';
          this.aimKnob.classList.remove('aiming', 'firing');
        }
      };

      this.aimPad.addEventListener('pointerdown', (e) => {
        if (
          this.aimPointerId !== null ||
          e.pointerId === this.movePointerId ||
          isLeftHalfTouch(e.clientX, window.innerWidth)
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (e.pointerType === 'touch') {
          this.lastTouchMs = nowMs();
        }
        this.aimPointerId = e.pointerId;
        this.aimOriginX = e.clientX;
        this.aimOriginY = e.clientY;
        this.aimDragged = false;
        this.shooting = true;
        this.safeCapturePointer(this.aimPad, e.pointerId);
        if (this.aimKnob) {
          this.aimKnob.style.transform = 'translate(0px, 0px)';
          this.aimKnob.classList.remove('aiming');
          this.aimKnob.classList.add('firing');
        }
      });

      this.aimPad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        e.preventDefault();
        updateAim(e);
      });

      this.aimPad.addEventListener('pointerup', releaseAim);
      this.aimPad.addEventListener('pointercancel', releaseAim);
      this.aimPad.addEventListener('lostpointercapture', releaseAim);
      window.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        updateAim(e);
      }, { passive: true });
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
    this.moveOriginX = 0;
    this.moveOriginY = 0;
    this.aimOriginX = 0;
    this.aimOriginY = 0;
    this.aimDragged = false;
    this.lastManualAimMs = -1000;
    this.moveX = 0;
    this.moveY = 0;
    this.shooting = false;
    this.hasAimAngle = false;
    this.aimDistanceRatio = 0.55;

    this.resetMovePadVisual();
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
