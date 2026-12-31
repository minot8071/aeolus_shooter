// Mobile twin-stick touch controls (virtual movement joystick + aim/fire stick + action buttons)

export class TouchControls {
  constructor({ onReload, onDash, onGrenade, onCycleWeapon }) {
    this.onReload = onReload;
    this.onDash = onDash;
    this.onGrenade = onGrenade;
    this.onCycleWeapon = onCycleWeapon;

    this.enabled = false;
    this.active = false;

    this.moveX = 0;
    this.moveY = 0;
    this.shooting = false;
    this.hasAimAngle = false;
    this.aimAngle = 0;

    this.movePointerId = null;
    this.aimPointerId = null;
    this.moveCenter = { x: 0, y: 0 };
    this.aimCenter = { x: 0, y: 0 };
    this.maxRadius = 46;

    this.rootEl = document.getElementById('touch-controls');
    this.movePad = document.getElementById('touch-move-pad');
    this.moveKnob = document.getElementById('touch-move-knob');
    this.aimPad = document.getElementById('touch-aim-pad');
    this.aimKnob = document.getElementById('touch-aim-knob');

    this.btnReload = document.getElementById('touch-btn-reload');
    this.btnDash = document.getElementById('touch-btn-dash');
    this.btnGrenade = document.getElementById('touch-btn-grenade');
    this.btnWeapon = document.getElementById('touch-btn-weapon');

    this.detectTouchCapability();
    this.bindEvents();
  }

  detectTouchCapability() {
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
    if (coarse || hasTouch) {
      this.setEnabled(true);
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    document.body.classList.toggle('touch-controls-enabled', this.enabled);
    this.syncVisibility();
  }

  setInBattle(inBattle) {
    this.active = Boolean(inBattle);
    if (!this.active) {
      this.resetState();
    }
    this.syncVisibility();
  }

  syncVisibility() {
    if (!this.rootEl) return;
    const show = this.enabled && this.active;
    this.rootEl.classList.toggle('hidden', !show);
  }

  resetState() {
    this.moveX = 0;
    this.moveY = 0;
    this.shooting = false;
    this.movePointerId = null;
    this.aimPointerId = null;
    if (this.moveKnob) this.moveKnob.style.transform = 'translate(0px, 0px)';
    if (this.aimKnob) {
      this.aimKnob.style.transform = 'translate(0px, 0px)';
      this.aimKnob.classList.remove('firing');
    }
  }

  bindEvents() {
    // Auto-enable on first actual touch anywhere if not already enabled
    window.addEventListener(
      'touchstart',
      () => {
        if (!this.enabled) {
          this.setEnabled(true);
        }
      },
      { passive: true, once: true }
    );

    if (this.movePad) {
      this.movePad.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        e.preventDefault();
        if (this.movePointerId !== null) return;
        this.movePointerId = e.pointerId;
        this.movePad.setPointerCapture?.(e.pointerId);
        const rect = this.movePad.getBoundingClientRect();
        this.moveCenter = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
        this.updateMoveStick(e.clientX, e.clientY);
      });

      this.movePad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.movePointerId) return;
        e.preventDefault();
        this.updateMoveStick(e.clientX, e.clientY);
      });

      const endMove = (e) => {
        if (e.pointerId !== this.movePointerId) return;
        e.preventDefault();
        this.movePointerId = null;
        this.moveX = 0;
        this.moveY = 0;
        if (this.moveKnob) this.moveKnob.style.transform = 'translate(0px, 0px)';
      };
      this.movePad.addEventListener('pointerup', endMove);
      this.movePad.addEventListener('pointercancel', endMove);
    }

    if (this.aimPad) {
      this.aimPad.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        e.preventDefault();
        if (this.aimPointerId !== null) return;
        this.aimPointerId = e.pointerId;
        this.aimPad.setPointerCapture?.(e.pointerId);
        const rect = this.aimPad.getBoundingClientRect();
        this.aimCenter = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
        this.shooting = true;
        this.aimKnob?.classList.add('firing');
        this.updateAimStick(e.clientX, e.clientY);
      });

      this.aimPad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        e.preventDefault();
        this.updateAimStick(e.clientX, e.clientY);
      });

      const endAim = (e) => {
        if (e.pointerId !== this.aimPointerId) return;
        e.preventDefault();
        this.aimPointerId = null;
        this.shooting = false;
        if (this.aimKnob) {
          this.aimKnob.style.transform = 'translate(0px, 0px)';
          this.aimKnob.classList.remove('firing');
        }
      };
      this.aimPad.addEventListener('pointerup', endAim);
      this.aimPad.addEventListener('pointercancel', endAim);
    }

    const bindAction = (el, handler) => {
      if (!el || !handler) return;
      el.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        e.preventDefault();
        e.stopPropagation();
        handler();
      });
    };

    bindAction(this.btnReload, this.onReload);
    bindAction(this.btnDash, this.onDash);
    bindAction(this.btnGrenade, this.onGrenade);
    bindAction(this.btnWeapon, this.onCycleWeapon);
  }

  updateMoveStick(clientX, clientY) {
    const dx = clientX - this.moveCenter.x;
    const dy = clientY - this.moveCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    if (this.moveKnob) {
      this.moveKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }

    const norm = clamped / this.maxRadius;
    if (norm < 0.14) {
      this.moveX = 0;
      this.moveY = 0;
      return;
    }

    this.moveX = Math.cos(angle) * norm;
    this.moveY = Math.sin(angle) * norm;

    // Face movement direction automatically when right stick is idle
    if (this.aimPointerId === null) {
      this.aimAngle = angle;
      this.hasAimAngle = true;
    }
  }

  updateAimStick(clientX, clientY) {
    const dx = clientX - this.aimCenter.x;
    const dy = clientY - this.aimCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    if (this.aimKnob) {
      this.aimKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }

    if (dist > 8) {
      this.aimAngle = angle;
      this.hasAimAngle = true;
    }
  }
}
