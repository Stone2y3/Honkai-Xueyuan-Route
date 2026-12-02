'use strict';

// The effects context is independent of both music players.
Sky.SceneEffects = class {
  unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    try {
      this.context ||= new Audio();
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
    } catch {}
  }

  stop() {
    if (this.combatBus) {
      this.combatBus.gain.setTargetAtTime(0, this.context.currentTime, .01);
      this.combatBus = null;
      this.lastCue.clear();
    }
    this.stopScene();
  }

  stopScene() {
    const scene = this.scene;
    if (!scene) return;
    const now = this.context.currentTime;
    scene.bus.gain.setTargetAtTime(0, now, .014);
    for (const source of scene.loops) source.stop(now + .09);
    // Also silence any short accents already scheduled for this scene.
    this.scene = null;
  }

  tone(hz, endHz, length, level, delay = 0, type = 'sine', output = this.scene.bus) {
    const ctx = this.context, start = ctx.currentTime + delay;
    const source = ctx.createOscillator(), env = ctx.createGain();
    source.type = type;
    source.frequency.setValueAtTime(hz, start);
    source.frequency.exponentialRampToValueAtTime(endHz, start + length);
    env.gain.setValueAtTime(.00001, start);
    env.gain.exponentialRampToValueAtTime(level, start + .005);
    env.gain.exponentialRampToValueAtTime(.00001, start + length);
    source.connect(env).connect(output);
    source.start(start);
    source.stop(start + length);
  }

  loop(source, output) {
    source.connect(output);
    source.start();
    this.scene.loops.push(source);
    return source;
  }

  combat(name) {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.combatBus) {
      this.combatBus = ctx.createGain();
      this.combatBus.connect(ctx.destination);
      this.lastCue = new Map();
    }
    const now = ctx.currentTime, bus = this.combatBus;
    // Several pellets or overlapping Boss markers can hit in the same frame.
    if (now - (this.lastCue.get(name) ?? -Infinity) < .055) return;
    this.lastCue.set(name, now);
    const tone = (start, end, duration, gain, delay = 0, type = 'triangle') =>
      this.tone(start, end, duration, gain, delay, type, bus);
    const burst = (hz, endHz, duration, peak, attack = .004) => {
      const src = ctx.createBufferSource(), shape = ctx.createBiquadFilter(), env = ctx.createGain();
      src.buffer = this.noiseBuffer();
      shape.type = 'bandpass';
      shape.Q.value = .8;
      shape.frequency.setValueAtTime(hz, now);
      shape.frequency.exponentialRampToValueAtTime(endHz, now + duration);
      env.gain.setValueAtTime(.00001, now);
      env.gain.exponentialRampToValueAtTime(peak, now + attack);
      env.gain.exponentialRampToValueAtTime(.00001, now + duration);
      src.connect(shape).connect(env).connect(bus);
      src.start(now, Math.random());
      src.stop(now + duration);
    };
    switch (name) {
      case 'tray': burst(650, 2400, .16, .15, .055); break;
      case 'bagHit':
        tone(155, 58, .14, .105);
        burst(840, 310, .085, .16);
        break;
      case 'slingshot': burst(2900, 1350, .08, .11); break;
      case 'tap': tone(820, 380, .05, .047); break;
      case 'screwgun': tone(850, 140, .065, .043, 0, 'sawtooth'); burst(2400, 650, .07, .11); break;
      case 'extinguisher': burst(3100, 1250, .36, .16, .025); break;
      case 'propeller': tone(175, 600, .19, .035, 0, 'sawtooth'); break;
      case 'megaphone': tone(520, 680, .22, .048, 0, 'square'); break;
      case 'solar_beam': tone(1250, 310, .23, .055); break;
      case 'gun': burst(2600, 550, .063, .17); tone(185, 66, .07, .058); break;
      case 'missile': burst(530, 2750, .29, .19, .028); tone(260, 580, .15, .030); break;
      case 'metalHit': tone(1160, 790, .07, .038); burst(2600, 1300, .044, .085); break;
      case 'explosion': burst(1100, 140, .39, .25); tone(142, 43, .33, .095); break;
      case 'hurt': tone(285, 85, .18, .064, 0, 'triangle'); break;
      case 'warnDash': tone(400, 930, .24, .05); break;
      case 'warnMissile':
        tone(1180, 1180, .085, .050);
        tone(1410, 1410, .10, .045, .14);
        break;
      case 'warnSwarm':
        for (const delay of [0, .10, .20]) tone(360, 270, .08, .046, delay, 'sawtooth');
        break;
    }
  }

  noiseBuffer() {
    const ctx = this.context;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  wind() {
    const ctx = this.context;
    const air = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    air.buffer = this.noiseBuffer();
    air.loop = true;
    filter.type = 'bandpass';
    filter.frequency.value = 850;
    filter.Q.value = .55;
    const gain = ctx.createGain();
    gain.gain.value = this.scene.kind === 'glide' ? .048 : .012;
    filter.connect(gain).connect(this.scene.bus);
    this.loop(air, filter);
  }

  enter(kind, takeoff) {
    this.stopScene();
    if (!kind) return;
    const ctx = this.context, now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.gain.setTargetAtTime(1, now, .04);
    bus.connect(ctx.destination);
    this.scene = {kind, bus, loops: [], accentAt: now + .45, pitchAt: now, low: false};
    if (kind === 'canteen') return;
    if (kind !== 'library') this.wind();
    if (kind === 'glide') return;
    const bed = kind === 'bed', lamp = kind === 'library';
    const motor = ctx.createOscillator(), level = ctx.createGain();
    motor.type = bed ? 'triangle' : lamp ? 'sine' : 'sawtooth';
    motor.frequency.value = lamp ? 100 : bed ? 64 : 32;
    level.gain.value = lamp ? .009 : bed ? .021 : .026;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lamp ? 500 : bed ? 1150 : 430;
    level.connect(filter).connect(bus);
    this.scene.motor = this.loop(motor, level);
    const wobble = ctx.createOscillator(), depth = ctx.createGain();
    wobble.frequency.value = lamp ? 50 : bed ? 9 : 18;
    depth.gain.value = lamp ? .002 : bed ? .006 : .013;
    depth.connect(level.gain);
    this.loop(wobble, depth);
    if (bed && takeoff) {
      this.tone(330, 92, .085, .035, .09, 'triangle');
      this.tone(290, 80, .11, .028, .24, 'triangle');
    }
  }

  update(game) {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || !game.sfxEnabled || document.hidden ||
        game.openPanel || game.consoleOpen || !['play', 'boss'].includes(game.state)) {
      this.stop();
      this.wasFlying = undefined;
      return;
    }
    const p = game.p;
    const flying = p.aboard && (game.isBoss || p.flying);
    let kind = null;
    if (flying) kind = p.glide > 0 || p.energy <= 0 ? 'glide' : p.bed === 1 ? 'bed' : 'plane';
    else if (game.inside === 'library') kind = 'library';
    else if (game.inside && game.land?.kind === 'food') kind = 'canteen';
    if (kind !== (this.scene?.kind ?? null)) this.enter(kind, this.wasFlying === false);
    this.wasFlying = flying;
    const scene = this.scene, now = ctx.currentTime;
    if (!scene) return;
    if (kind === 'canteen' && now >= scene.accentAt) {
      this.tone(1260, 1050, .13, .019);
      this.tone(1960, 1770, .21, .009);
      this.tone(900, 750, .10, .012, .12);
      scene.accentAt = now + 9 + Math.random() * 7;
    }
    if (kind !== 'bed' && kind !== 'plane') return;
    if (now >= scene.pitchAt) {
      const speed = Math.min(1, Math.hypot(p.vx, p.vy) / 180);
      const hz = kind === 'bed' ? 146 + 70 * speed : 58 + 39 * speed;
      scene.motor.frequency.setTargetAtTime(hz, now, .18);
      scene.pitchAt = now + .09;
    }
    const low = p.energy < Sky.flight.maxEnergy(p) * .25;
    if (low && !scene.low) {
      this.tone(740, 740, .12, .052, 0, 'triangle');
      this.tone(740, 740, .12, .052, .22, 'triangle');
    }
    scene.low = low;
  }
};
