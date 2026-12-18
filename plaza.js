/**
 * plaza.js — Mundo de ClubTux (Salas, Casas, Muebles, NPCs, Caché Offscreen y Filtro de Chat)
 * -------------------------------------------------------------------------------------------
 * Arquitectura desacoplada:
 *  - NO modifica el prototipo, físicas ni renderizado del pingüino del jugador.
 *  - Se comunica con el motor/pingüino únicamente mediante hooks opcionales de solo lectura
 *    (window.ClubTuxEngine / window.PlayerPenguin) y eventos DOM desacoplados.
 */

(() => {
  "use strict";

  /* ============================================================================
   * 1. CONFIGURACIÓN GLOBAL E INTERNACIONALIZACIÓN (ES / AST / EN / SE)
   * ========================================================================== */
  const CONFIG = Object.freeze({
    canvasId: "clubtux-canvas",
    logicalWidth: 1280,
    logicalHeight: 720,
    defaultRoom: "plaza",
    defaultLang: "es",
    storageKey: "clubtux_plaza_save_v3",
    enableOffscreenCache: true,
    chat: {
      maxLength: 240,
      cooldownMs: 850,
      maxWarnings: 3,
      muteDurationMs: 30_000,
      maskChar: "*",
      keepEdges: false,
      strictLeetspeak: true
    }
  });

  const I18N = Object.freeze({
    es: {
      rooms: {
        plaza: "Plaza Central de ClubTux",
        casa_madera: "Casa Cálida del Monte",
        iglu_cristal: "Iglú Cristal Tux",
        cafeteria: "Cafetería El Pingüino Tostado",
        biblioteca: "Biblioteca GNU & Retro",
        tienda_muebles: "Almacén de Muebles y Hardware",
        bosque_nevado: "Sendero del Monte Nevado",
        muelle: "Muelle del Mar Helado"
      },
      ui: {
        enterRoom: "Entrar en {room}",
        sitAction: "Sentarse en {item}",
        toggleLight: "Encender / apagar {item}",
        placeFurniture: "Colocar mueble seleccionado",
        removeFurniture: "Recoger último mueble",
        savedOk: "Progreso guardado localmente.",
        chatMuted: "Chat silenciado temporalmente ({s}s).",
        chatCooldown: "Espera un instante antes de volver a escribir.",
        chatFiltered: "Mensaje moderado ({n} aviso/s restantes)."
      }
    },
    ast: {
      rooms: {
        plaza: "Plaza Central de ClubTux",
        casa_madera: "Casa del Monte",
        iglu_cristal: "Iglú Cristal Tux",
        cafeteria: "Cafetería El Pingüín",
        biblioteca: "Biblioteca Llibre",
        tienda_muebles: "Tienda de Muebles",
        bosque_nevado: "Senderu del Monte",
        muelle: "Muelle Xeláu"
      },
      ui: {
        enterRoom: "Entrar en {room}",
        sitAction: "Sentase en {item}",
        toggleLight: "Prender / apagar {item}",
        placeFurniture: "Poner mueble",
        removeFurniture: "Recoyer mueble",
        savedOk: "Partida guardada.",
        chatMuted: "Chat silenciu ({s}s).",
        chatCooldown: "Espera un momentu.",
        chatFiltered: "Mensaxe moderáu ({n} avisos)."
      }
    },
    en: {
      rooms: {
        plaza: "ClubTux Central Plaza",
        casa_madera: "Mountain Timber House",
        iglu_cristal: "Tux Crystal Igloo",
        cafeteria: "The Toasted Penguin Café",
        biblioteca: "GNU & Retro Library",
        tienda_muebles: "Furniture & Hardware Depot",
        bosque_nevado: "Snowy Mountain Trail",
        muelle: "Frozen Sea Pier"
      },
      ui: {
        enterRoom: "Enter {room}",
        sitAction: "Sit on {item}",
        toggleLight: "Toggle {item}",
        placeFurniture: "Place selected furniture",
        removeFurniture: "Pick up last furniture",
        savedOk: "Progress saved locally.",
        chatMuted: "Chat temporarily muted ({s}s).",
        chatCooldown: "Wait a moment before sending again.",
        chatFiltered: "Message filtered ({n} warning(s) left)."
      }
    },
    se: {
      rooms: {
        plaza: "ClubTux Guovddáššillju",
        casa_madera: "Várreviessu",
        iglu_cristal: "Tux Kristállagámmá",
        cafeteria: "Pingviidna Káfea",
        biblioteca: "Girjerájus",
        tienda_muebles: "Stáhpogávpi",
        bosque_nevado: "Muohtavárrebálggis",
        muelle: "Jiekŋamearragáddi"
      },
      ui: {
        enterRoom: "Mana sisa: {room}",
        sitAction: "Čohkkát: {item}",
        toggleLight: "Čuovga: {item}",
        placeFurniture: "Bija stáhpu",
        removeFurniture: "Váldde eret",
        savedOk: "Vurkejuvvon.",
        chatMuted: "Jaskat ({s}s).",
        chatCooldown: "Vuordde veaháš.",
        chatFiltered: "Sátni muddejuvvon ({n})."
      }
    }
  });

  /* ============================================================================
   * 2. FILTRO DE PALABROTAS Y MODERACIÓN DE CHAT (INDEPENDIENTE DEL PINGÜINO)
   * ========================================================================== */
  const PROFANITY_DICTIONARY = Object.freeze([
    "mierda",
    "puta",
    "puto",
    "gilipollas",
    "capullo",
    "cabron",
    "cabrona",
    "subnormal",
    "idiota",
    "imbecil",
    "joder",
    "cojones",
    "hostia",
    "polla",
    "pendejo",
    "chingar",
    "verga",
    "maricon",
    "zorra",
    "bastardo",
    "hijoputa",
    "malparido",
    "fuck",
    "shit",
    "bitch",
    "asshole"
  ]);

  const SAFE_ALLOWLIST = Object.freeze([
    "computadora",
    "putativo",
    "clasificacion",
    "analisis",
    "arsenal",
    "canal",
    "pinguino",
    "pinguinos",
    "escudo",
    "acumulador"
  ]);

  const LEET_REPLACEMENTS = Object.freeze({
    "0": "o",
    "1": "i",
    "!": "i",
    "3": "e",
    "4": "a",
    "@": "a",
    "5": "s",
    "$": "s",
    "7": "t",
    "+": "t",
    "8": "b",
    "9": "g",
    "ph": "f",
    "vv": "w"
  });

  class ProfanityGuard {
    constructor(words = PROFANITY_DICTIONARY, allowlist = SAFE_ALLOWLIST) {
      this.allowSet = new Set(allowlist.map((w) => this.normalize(w)));
      this.matchers = words.map((raw) => {
        const norm = this.normalize(raw);
        return {
          raw,
          norm,
          collapsed: this.collapseRepeats(norm)
        };
      });
      this.warnings = 0;
      this.mutedUntil = 0;
      this.lastSentAt = 0;
    }

    stripAccents(str) {
      return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    decodeLeet(str) {
      let out = str.toLowerCase();
      if (!CONFIG.chat.strictLeetspeak) return out;
      for (const [k, v] of Object.entries(LEET_REPLACEMENTS)) {
        out = out.split(k).join(v);
      }
      return out;
    }

    collapseRepeats(str) {
      return str.replace(/(.)\1+/g, "$1");
    }

    normalize(token) {
      const noAccents = this.stripAccents(String(token || "").toLowerCase());
      const unleet = this.decodeLeet(noAccents);
      return unleet.replace(/(.)\1{2,}/g, "$1$1");
    }

    maskWord(word) {
      const c = CONFIG.chat.maskChar;
      if (CONFIG.chat.keepEdges && word.length > 2) {
        return word[0] + c.repeat(word.length - 2) + word[word.length - 1];
      }
      return c.repeat(word.length);
    }

    isBadToken(token) {
      const norm = this.normalize(token);
      if (!norm || this.allowSet.has(norm)) return false;
      const collapsed = this.collapseRepeats(norm);

      return this.matchers.some((m) => {
        if (norm === m.norm || collapsed === m.collapsed) return true;
        if (m.norm.length >= 4 && (norm.startsWith(m.norm) || collapsed.startsWith(m.collapsed))) {
          return true;
        }
        return false;
      });
    }

    filter(text) {
      const cleanInput = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, CONFIG.chat.maxLength);
      if (!cleanInput) {
        return { text: "", flagged: false, matches: [] };
      }

      const tokenRegex = /[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ@!$*+]+/g;
      const tokens = [];
      let m;
      while ((m = tokenRegex.exec(cleanInput)) !== null) {
        tokens.push({ value: m[0], start: m.index, end: m.index + m[0].length });
      }

      let output = cleanInput;
      const matches = [];

      for (let i = tokens.length - 1; i >= 0; i -= 1) {
        const tok = tokens[i];
        if (this.isBadToken(tok.value)) {
          matches.unshift(tok.value);
          output = output.slice(0, tok.start) + this.maskWord(tok.value) + output.slice(tok.end);
        }
      }

      return {
        text: output,
        flagged: matches.length > 0,
        matches
      };
    }

    evaluateSubmission(rawText, now = Date.now()) {
      if (now < this.mutedUntil) {
        return {
          allowed: false,
          reason: "muted",
          secondsLeft: Math.ceil((this.mutedUntil - now) / 1000)
        };
      }
      if (now - this.lastSentAt < CONFIG.chat.cooldownMs) {
        return { allowed: false, reason: "cooldown" };
      }

      const result = this.filter(rawText);
      if (!result.text) {
        return { allowed: false, reason: "empty" };
      }

      this.lastSentAt = now;

      if (result.flagged) {
        this.warnings += 1;
        if (this.warnings >= CONFIG.chat.maxWarnings) {
          this.mutedUntil = now + CONFIG.chat.muteDurationMs;
          this.warnings = 0;
          return {
            allowed: true,
            filtered: true,
            text: result.text,
            mutedNow: true,
            warningsLeft: 0
          };
        }
        return {
          allowed: true,
          filtered: true,
          text: result.text,
          mutedNow: false,
          warningsLeft: CONFIG.chat.maxWarnings - this.warnings
        };
      }

      return {
        allowed: true,
        filtered: false,
        text: result.text,
        mutedNow: false,
        warningsLeft: CONFIG.chat.maxWarnings - this.warnings
      };
    }
  }

  /* ============================================================================
   * 3. OBJECT POOLING Y CACHÉ OFFSCREEN PARA RENDIMIENTO EN CANVAS
   * ========================================================================== */
  class PropPool {
    constructor(factory, resetFn, initialSize = 24) {
      this.factory = factory;
      this.resetFn = resetFn;
      this.free = [];
      this.active = [];
      for (let i = 0; i < initialSize; i += 1) {
        this.free.push(this.factory());
      }
    }

    acquire(initData) {
      const item = this.free.length > 0 ? this.free.pop() : this.factory();
      this.resetFn(item, initData);
      this.active.push(item);
      return item;
    }

    releaseAll() {
      while (this.active.length > 0) {
        this.free.push(this.active.pop());
      }
    }
  }

  class BackgroundCache {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.buffers = new Map();
    }

    getOrRender(roomId, versionKey, drawFn) {
      const key = `${roomId}:${versionKey}`;
      if (CONFIG.enableOffscreenCache && this.buffers.has(key)) {
        return this.buffers.get(key);
      }
      const offscreen = document.createElement("canvas");
      offscreen.width = this.width;
      offscreen.height = this.height;
      const octx = offscreen.getContext("2d");
      drawFn(octx, this.width, this.height);
      if (CONFIG.enableOffscreenCache) {
        this.buffers.set(key, offscreen);
      }
      return offscreen;
    }

    invalidate(roomId) {
      for (const key of this.buffers.keys()) {
        if (key.startsWith(`${roomId}:`)) {
          this.buffers.delete(key);
        }
      }
    }

    clear() {
      this.buffers.clear();
    }
  }

  /* ============================================================================
   * 4. CATÁLOGO DE MUEBLES Y OBJETOS DECORATIVOS PARA CASAS E INTERIORES
   * ========================================================================== */
  const FURNITURE_CATALOG = Object.freeze({
    sofa_oxygen: {
      id: "sofa_oxygen",
      name: "Sofá Azul Oxygen",
      width: 140,
      height: 64,
      interactive: "sit",
      solid: true,
      draw(ctx, x, y) {
        // Sombra suave
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        ctx.beginPath();
        ctx.ellipse(x + 70, y + 60, 68, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Respaldo y base
        const grad = ctx.createLinearGradient(x, y, x, y + 58);
        grad.addColorStop(0, "#4da3ff");
        grad.addColorStop(1, "#1e5aa8");
        ctx.fillStyle = grad;
        roundRect(ctx, x + 8, y + 4, 124, 34, 10, true);
        roundRect(ctx, x + 12, y + 28, 116, 26, 8, true);

        // Reposabrazos
        ctx.fillStyle = "#19498a";
        roundRect(ctx, x, y + 18, 18, 38, 7, true);
        roundRect(ctx, x + 122, y + 18, 18, 38, 7, true);

        // Cojines
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + 70, y + 28);
        ctx.lineTo(x + 70, y + 54);
        ctx.stroke();
      }
    },

    mesa_roble: {
      id: "mesa_roble",
      name: "Mesa de Roble",
      width: 112,
      height: 58,
      interactive: null,
      solid: true,
      draw(ctx, x, y) {
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath();
        ctx.ellipse(x + 56, y + 54, 54, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // Patas
        ctx.fillStyle = "#5c3818";
        ctx.fillRect(x + 14, y + 26, 10, 26);
        ctx.fillRect(x + 88, y + 26, 10, 26);

        // Tablero
        const wood = ctx.createLinearGradient(x, y, x, y + 28);
        wood.addColorStop(0, "#b87a3d");
        wood.addColorStop(1, "#7d4e22");
        ctx.fillStyle = wood;
        roundRect(ctx, x + 4, y + 8, 104, 22, 6, true);
      }
    },

    pc_retro_crt: {
      id: "pc_retro_crt",
      name: "PC Retro CRT con Linux",
      width: 68,
      height: 62,
      interactive: "toggle",
      solid: true,
      draw(ctx, x, y, state = { on: true }) {
        // Torre beige clásica
        ctx.fillStyle = "#d8d2c5";
        ctx.strokeStyle = "#8a8377";
        ctx.lineWidth = 1.5;
        roundRect(ctx, x + 44, y + 14, 20, 44, 3, true, true);

        // Monitor CRT
        roundRect(ctx, x + 2, y + 6, 38, 34, 5, true, true);
        // Peana
        ctx.fillStyle = "#b8b1a4";
        ctx.fillRect(x + 12, y + 40, 18, 8);
        ctx.fillRect(x + 6, y + 48, 30, 6);

        // Pantalla
        ctx.fillStyle = state.on ? "#163859" : "#1b1d21";
        ctx.fillRect(x + 6, y + 10, 30, 24);
        if (state.on) {
          ctx.fillStyle = "#66e3ff";
          ctx.fillRect(x + 9, y + 14, 14, 2);
          ctx.fillStyle = "#7dff9b";
          ctx.fillRect(x + 9, y + 19, 20, 2);
          ctx.fillRect(x + 9, y + 24, 11, 2);
        }
      }
    },

    estanteria_libros: {
      id: "estanteria_libros",
      name: "Estantería Técnica",
      width: 84,
      height: 112,
      interactive: null,
      solid: true,
      draw(ctx, x, y) {
        ctx.fillStyle = "#6e4423";
        roundRect(ctx, x, y, 84, 112, 5, true);
        ctx.fillStyle = "#472a14";
        for (let row = 0; row < 3; row += 1) {
          const sy = y + 10 + row * 32;
          ctx.fillRect(x + 6, sy, 72, 24);
          const colors = ["#c94a4a", "#3d82c4", "#49a868", "#d9a441", "#8c56b8"];
          for (let b = 0; b < 6; b += 1) {
            ctx.fillStyle = colors[(row + b) % colors.length];
            ctx.fillRect(x + 10 + b * 11, sy + 4, 8, 20);
          }
          ctx.fillStyle = "#472a14";
        }
      }
    },

    chimenea_piedra: {
      id: "chimenea_piedra",
      name: "Chimenea de Piedra",
      width: 116,
      height: 118,
      interactive: "toggle",
      solid: true,
      draw(ctx, x, y, state = { on: true }, tick = 0) {
        ctx.fillStyle = "#6d747d";
        roundRect(ctx, x + 8, y, 100, 114, 8, true);
        ctx.fillStyle = "#4b5159";
        roundRect(ctx, x, y + 36, 116, 12, 4, true);

        // Hogar interior
        ctx.fillStyle = "#1b1918";
        roundRect(ctx, x + 26, y + 56, 64, 58, 12, true);

        // Troncos
        ctx.fillStyle = "#5c3317";
        ctx.fillRect(x + 36, y + 100, 44, 9);

        if (state.on) {
          const flicker = Math.sin(tick * 0.14) * 3;
          ctx.fillStyle = "#ff6a00";
          ctx.beginPath();
          ctx.moveTo(x + 38, y + 102);
          ctx.quadraticCurveTo(x + 58, y + 66 + flicker, x + 78, y + 102);
          ctx.fill();

          ctx.fillStyle = "#ffd54f";
          ctx.beginPath();
          ctx.moveTo(x + 46, y + 102);
          ctx.quadraticCurveTo(x + 58, y + 78 - flicker, x + 70, y + 102);
          ctx.fill();
        }
      }
    },

    lampara_pie: {
      id: "lampara_pie",
      name: "Lámpara Cálida",
      width: 42,
      height: 98,
      interactive: "toggle",
      solid: false,
      draw(ctx, x, y, state = { on: true }) {
        if (state.on) {
          const glow = ctx.createRadialGradient(x + 21, y + 20, 4, x + 21, y + 20, 62);
          glow.addColorStop(0, "rgba(255, 224, 130, 0.42)");
          glow.addColorStop(1, "rgba(255, 224, 130, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x + 21, y + 20, 62, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#3a3f47";
        ctx.fillRect(x + 19, y + 28, 4, 64);
        ctx.beginPath();
        ctx.ellipse(x + 21, y + 93, 14, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = state.on ? "#ffe082" : "#9e988a";
        ctx.beginPath();
        ctx.moveTo(x + 8, y + 8);
        ctx.lineTo(x + 34, y + 8);
        ctx.lineTo(x + 40, y + 30);
        ctx.lineTo(x + 2, y + 30);
        ctx.closePath();
        ctx.fill();
      }
    },

    alfombra_roja: {
      id: "alfombra_roja",
      name: "Alfombra Tejida",
      width: 190,
      height: 92,
      interactive: null,
      solid: false,
      draw(ctx, x, y) {
        ctx.fillStyle = "#8f2d36";
        roundRect(ctx, x, y, 190, 92, 14, true);
        ctx.strokeStyle = "#e6b85c";
        ctx.lineWidth = 3;
        roundRect(ctx, x + 8, y + 8, 174, 76, 10, false, true);
      }
    },

    barra_cafe: {
      id: "barra_cafe",
      name: "Barra de Cafetería",
      width: 240,
      height: 68,
      interactive: null,
      solid: true,
      draw(ctx, x, y) {
        ctx.fillStyle = "#59351c";
        roundRect(ctx, x, y + 12, 240, 56, 8, true);
        ctx.fillStyle = "#d9c7b2";
        roundRect(ctx, x - 4, y + 4, 248, 14, 6, true);
        // Cafetera exprés
        ctx.fillStyle = "#8f98a3";
        roundRect(ctx, x + 26, y - 18, 44, 24, 4, true);
      }
    }
  });

  /* ============================================================================
   * 5. PINGÜINOS NPC DE AMBIENTE (NO INTERFIEREN CON EL PINGÜINO JUGADOR)
   * ========================================================================== */
  class AmbientPenguin {
    constructor(opts) {
      this.id = opts.id;
      this.name = opts.name;
      this.color = opts.color || "#1c2430";
      this.scarfColor = opts.scarfColor || null;
      this.hatType = opts.hatType || null;
      this.homeX = opts.x;
      this.homeY = opts.y;
      this.x = opts.x;
      this.y = opts.y;
      this.targetX = opts.x;
      this.targetY = opts.y;
      this.wanderRadius = opts.wanderRadius ?? 75;
      this.speed = opts.speed ?? 42;
      this.facing = 1;
      this.walkPhase = Math.random() * Math.PI * 2;
      this.waitTimer = 1 + Math.random() * 3;
      this.phrases = opts.phrases || ["¡Hola! Bienvenido a ClubTux."];
      this.speech = "";
      this.speechTimer = 0;
    }

    update(dt) {
      if (this.speechTimer > 0) {
        this.speechTimer = Math.max(0, this.speechTimer - dt);
        if (this.speechTimer === 0) this.speech = "";
      }

      if (this.wanderRadius <= 0) return;

      if (this.waitTimer > 0) {
        this.waitTimer -= dt;
        if (this.waitTimer <= 0) {
          const angle = Math.random() * Math.PI * 2;
          const dist = Math.random() * this.wanderRadius;
          this.targetX = this.homeX + Math.cos(angle) * dist;
          this.targetY = this.homeY + Math.sin(angle) * dist * 0.55;
        }
        return;
      }

      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 3) {
        this.waitTimer = 2 + Math.random() * 4;
        if (Math.random() < 0.35 && this.phrases.length > 0) {
          this.speech = this.phrases[Math.floor(Math.random() * this.phrases.length)];
          this.speechTimer = 4.2;
        }
        return;
      }

      this.facing = dx >= 0 ? 1 : -1;
      this.x += (dx / dist) * this.speed * dt;
      this.y += (dy / dist) * this.speed * dt;
      this.walkPhase += dt * 9;
    }

    draw(ctx) {
      const bob = this.waitTimer <= 0 ? Math.abs(Math.sin(this.walkPhase)) * 3 : 0;
      const px = this.x;
      const py = this.y - bob;

      // Sombra
      ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + 22, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Patas naranjas
      ctx.fillStyle = "#ff9800";
      ctx.beginPath();
      ctx.ellipse(px - 8, this.y + 20, 7, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(px + 8, this.y + 20, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cuerpo
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.ellipse(px, py, 19, 25, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vientre blanco
      ctx.fillStyle = "#f7f9fc";
      ctx.beginPath();
      ctx.ellipse(px + this.facing * 2, py + 3, 12, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ojos
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px - 5 + this.facing * 3, py - 10, 4, 0, Math.PI * 2);
      ctx.arc(px + 5 + this.facing * 3, py - 10, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#111";
      ctx.beginPath();
      ctx.arc(px - 4 + this.facing * 4, py - 10, 2, 0, Math.PI * 2);
      ctx.arc(px + 6 + this.facing * 4, py - 10, 2, 0, Math.PI * 2);
      ctx.fill();

      // Pico
      ctx.fillStyle = "#ffa726";
      ctx.beginPath();
      ctx.moveTo(px + this.facing * 3, py - 6);
      ctx.lineTo(px + this.facing * 14, py - 3);
      ctx.lineTo(px + this.facing * 3, py);
      ctx.closePath();
      ctx.fill();

      // Bufanda opcional
      if (this.scarfColor) {
        ctx.fillStyle = this.scarfColor;
        roundRect(ctx, px - 14, py + 3, 28, 7, 3, true);
        ctx.fillRect(px - 10, py + 8, 6, 11);
      }

      // Gorro opcional
      if (this.hatType === "beanie") {
        ctx.fillStyle = "#2b7de9";
        ctx.beginPath();
        ctx.arc(px, py - 17, 14, Math.PI, 0);
        ctx.fill();
      }

      // Etiqueta de nombre
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      const nameWidth = ctx.measureText(this.name).width + 12;
      roundRect(ctx, px - nameWidth / 2, this.y + 28, nameWidth, 18, 6, true);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(this.name, px, this.y + 41);

      // Bocadillo de diálogo
      if (this.speech) {
        ctx.font = "12px system-ui, sans-serif";
        const bw = Math.min(220, Math.max(90, ctx.measureText(this.speech).width + 18));
        roundRect(ctx, px - bw / 2, py - 56, bw, 24, 8, true);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(this.speech, px, py - 40);
      }
    }
  }

  /* ============================================================================
   * 6. REGISTRO DE SALAS (registerRoom) Y CONSTRUCCIÓN DE ESCENARIOS
   * ========================================================================== */
  const ROOMS = new Map();

  function registerRoom(definition) {
    if (!definition || !definition.id) {
      throw new Error("[plaza.js] registerRoom requiere un id válido.");
    }
    ROOMS.set(definition.id, {
      id: definition.id,
      spawn: definition.spawn || { x: 640, y: 460 },
      walkableBounds: definition.walkableBounds || { minX: 60, maxX: 1220, minY: 260, maxY: 675 },
      isCustomizableHome: Boolean(definition.isCustomizableHome),
      portals: definition.portals || [],
      staticFurniture: definition.staticFurniture || [],
      npcs: (definition.npcs || []).map((cfg) => new AmbientPenguin(cfg)),
      drawBackground: definition.drawBackground,
      drawForeground: definition.drawForeground || null
    });
  }

  function drawHouseExterior(ctx, x, y, w, h, wallColor, roofColor, label) {
    // Sombra base
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h + 4, w * 0.52, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fachada
    ctx.fillStyle = wallColor;
    roundRect(ctx, x, y + 48, w, h - 48, 8, true);

    // Tejado a dos aguas con nieve
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 54);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w + 16, y + 54);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#f4f8ff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 14, y + 52);
    ctx.lineTo(x + w / 2, y + 2);
    ctx.lineTo(x + w + 14, y + 52);
    ctx.stroke();

    // Puerta
    ctx.fillStyle = "#4e2e16";
    roundRect(ctx, x + w / 2 - 22, y + h - 64, 44, 64, 6, true);
    ctx.fillStyle = "#ffd54f";
    ctx.beginPath();
    ctx.arc(x + w / 2 + 13, y + h - 32, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Ventanas iluminadas
    ctx.fillStyle = "#ffe57f";
    roundRect(ctx, x + 22, y + 76, 36, 34, 5, true);
    roundRect(ctx, x + w - 58, y + 76, 36, 34, 5, true);

    // Cartel
    ctx.fillStyle = "rgba(18, 28, 45, 0.84)";
    roundRect(ctx, x + w / 2 - 64, y + 44, 128, 22, 6, true);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x + w / 2, y + 59);
  }

  function drawIglooExterior(ctx, x, y, label) {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(x + 110, y + 132, 114, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    const dome = ctx.createRadialGradient(x + 90, y + 45, 16, x + 110, y + 75, 115);
    dome.addColorStop(0, "#ffffff");
    dome.addColorStop(1, "#bfe3ff");
    ctx.fillStyle = dome;
    ctx.beginPath();
    ctx.arc(x + 110, y + 128, 102, Math.PI, 0);
    ctx.fill();

    // Túnel de entrada
    ctx.fillStyle = "#a8d5f7";
    roundRect(ctx, x + 76, y + 76, 68, 54, 24, true);
    ctx.fillStyle = "#1c3b57";
    roundRect(ctx, x + 88, y + 86, 44, 44, 18, true);

    ctx.fillStyle = "rgba(18, 28, 45, 0.84)";
    roundRect(ctx, x + 46, y + 46, 128, 22, 6, true);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x + 110, y + 61);
  }

  /* ---- SALA 1: PLAZA CENTRAL ---- */
  registerRoom({
    id: "plaza",
    spawn: { x: 640, y: 490 },
    walkableBounds: { minX: 45, maxX: 1235, minY: 275, maxY: 685 },
    portals: [
      { id: "to_casa", targetRoom: "casa_madera", x: 185, y: 270, w: 68, h: 42, targetSpawn: { x: 640, y: 585 } },
      { id: "to_iglu", targetRoom: "iglu_cristal", x: 455, y: 265, w: 72, h: 42, targetSpawn: { x: 640, y: 585 } },
      { id: "to_cafe", targetRoom: "cafeteria", x: 785, y: 270, w: 72, h: 42, targetSpawn: { x: 640, y: 590 } },
      { id: "to_biblio", targetRoom: "biblioteca", x: 1065, y: 270, w: 72, h: 42, targetSpawn: { x: 640, y: 590 } },
      { id: "to_bosque", targetRoom: "bosque_nevado", x: 15, y: 450, w: 45, h: 120, targetSpawn: { x: 1180, y: 490 } },
      { id: "to_muelle", targetRoom: "muelle", x: 1220, y: 450, w: 45, h: 120, targetSpawn: { x: 95, y: 490 } }
    ],
    npcs: [
      {
        id: "npc_tux_guia",
        name: "Tux Guía",
        color: "#1a2230",
        scarfColor: "#e53935",
        x: 615,
        y: 430,
        wanderRadius: 55,
        phrases: [
          "¡Prueba a entrar en las casas e iglús!",
          "En tu casa puedes colocar sofás, PCs y chimeneas.",
          "El chat ahora filtra palabrotas automáticamente."
        ]
      },
      {
        id: "npc_pepa",
        name: "Pepa Nieve",
        color: "#263238",
        hatType: "beanie",
        x: 910,
        y: 510,
        wanderRadius: 85,
        phrases: ["¡Qué buen chocolate caliente sirven en la cafetería!"]
      }
    ],
    drawBackground(ctx, w, h) {
      // Cielo ártico suave
      const sky = ctx.createLinearGradient(0, 0, 0, 265);
      sky.addColorStop(0, "#7ec4ff");
      sky.addColorStop(1, "#d9f0ff");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, 265);

      // Montañas nevadas al fondo
      ctx.fillStyle = "#b7d7f0";
      ctx.beginPath();
      ctx.moveTo(0, 265);
      ctx.lineTo(180, 110);
      ctx.lineTo(390, 265);
      ctx.lineTo(620, 95);
      ctx.lineTo(890, 265);
      ctx.lineTo(1110, 120);
      ctx.lineTo(1280, 265);
      ctx.closePath();
      ctx.fill();

      // Suelo de nieve y adoquines centrales
      ctx.fillStyle = "#eef6fc";
      ctx.fillRect(0, 260, w, h - 260);

      ctx.fillStyle = "#cfdce6";
      ctx.beginPath();
      ctx.ellipse(640, 485, 360, 145, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fuente central de Tux
      ctx.fillStyle = "#7b9eb8";
      ctx.beginPath();
      ctx.ellipse(640, 475, 86, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4fc3f7";
      ctx.beginPath();
      ctx.ellipse(640, 472, 72, 32, 0, 0, Math.PI * 2);
      ctx.fill();

      // Edificios de la plaza
      drawHouseExterior(ctx, 110, 130, 215, 165, "#c98b55", "#5c3419", "Casa del Monte");
      drawIglooExterior(ctx, 380, 160, "Iglú Cristal");
      drawHouseExterior(ctx, 710, 130, 220, 165, "#d96b43", "#4a2518", "Cafetería Tux");
      drawHouseExterior(ctx, 995, 130, 215, 165, "#5c7fa3", "#273b52", "Biblioteca GNU");
    }
  });

  /* ---- SALA 2: CASA CÁLIDA DEL MONTE (PERSONALIZABLE CON MUEBLES) ---- */
  registerRoom({
    id: "casa_madera",
    isCustomizableHome: true,
    spawn: { x: 640, y: 580 },
    walkableBounds: { minX: 120, maxX: 1160, minY: 270, maxY: 640 },
    portals: [
      { id: "exit_casa", targetRoom: "plaza", x: 590, y: 635, w: 100, h: 40, targetSpawn: { x: 215, y: 335 } }
    ],
    staticFurniture: [
      { type: "alfombra_roja", x: 545, y: 410 },
      { type: "chimenea_piedra", x: 582, y: 155, state: { on: true } },
      { type: "sofa_oxygen", x: 340, y: 330 },
      { type: "mesa_roble", x: 760, y: 360 },
      { type: "pc_retro_crt", x: 782, y: 312, state: { on: true } },
      { type: "estanteria_libros", x: 170, y: 215 },
      { type: "lampara_pie", x: 965, y: 225, state: { on: true } }
    ],
    drawBackground(ctx, w, h) {
      ctx.fillStyle = "#261c16";
      ctx.fillRect(0, 0, w, h);

      // Paredes de madera cálida
      ctx.fillStyle = "#9c673b";
      ctx.fillRect(90, 90, w - 180, 195);

      // Suelo de tarima
      ctx.fillStyle = "#c48b54";
      ctx.fillRect(90, 280, w - 180, 380);
      ctx.strokeStyle = "rgba(75, 42, 16, 0.25)";
      ctx.lineWidth = 2;
      for (let y = 310; y < 660; y += 30) {
        ctx.beginPath();
        ctx.moveTo(90, y);
        ctx.lineTo(w - 90, y);
        ctx.stroke();
      }

      // Ventana con vistas a la nieve
      ctx.fillStyle = "#bce3ff";
      roundRect(ctx, 360, 130, 120, 82, 6, true);
      ctx.strokeStyle = "#4d2d16";
      ctx.lineWidth = 6;
      roundRect(ctx, 360, 130, 120, 82, 6, false, true);

      // Felpudo de salida
      ctx.fillStyle = "#5c3419";
      roundRect(ctx, 590, 636, 100, 24, 6, true);
    }
  });

  /* ---- SALA 3: IGLÚ CRISTAL TUX (PERSONALIZABLE CON MUEBLES) ---- */
  registerRoom({
    id: "iglu_cristal",
    isCustomizableHome: true,
    spawn: { x: 640, y: 580 },
    walkableBounds: { minX: 165, maxX: 1115, minY: 285, maxY: 635 },
    portals: [
      { id: "exit_iglu", targetRoom: "plaza", x: 590, y: 635, w: 100, h: 40, targetSpawn: { x: 490, y: 335 } }
    ],
    staticFurniture: [
      { type: "alfombra_roja", x: 545, y: 425 },
      { type: "sofa_oxygen", x: 570, y: 315 },
      { type: "lampara_pie", x: 350, y: 265, state: { on: true } },
      { type: "lampara_pie", x: 890, y: 265, state: { on: true } }
    ],
    drawBackground(ctx, w, h) {
      ctx.fillStyle = "#102438";
      ctx.fillRect(0, 0, w, h);

      // Cúpula interior de hielo translúcido
      const wall = ctx.createLinearGradient(0, 80, 0, 310);
      wall.addColorStop(0, "#79bce8");
      wall.addColorStop(1, "#cbeaff");
      ctx.fillStyle = wall;
      ctx.beginPath();
      ctx.ellipse(640, 310, 510, 220, 0, Math.PI, 0);
      ctx.fill();

      // Pista de hielo interior
      ctx.fillStyle = "#dff2ff";
      ctx.beginPath();
      ctx.ellipse(640, 470, 510, 195, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#6ca6cd";
      roundRect(ctx, 590, 636, 100, 24, 8, true);
    }
  });

  /* ---- SALA 4: CAFETERÍA ---- */
  registerRoom({
    id: "cafeteria",
    spawn: { x: 640, y: 585 },
    walkableBounds: { minX: 120, maxX: 1160, minY: 280, maxY: 640 },
    portals: [
      { id: "exit_cafe", targetRoom: "plaza", x: 590, y: 635, w: 100, h: 40, targetSpawn: { x: 820, y: 335 } }
    ],
    staticFurniture: [
      { type: "barra_cafe", x: 520, y: 255 },
      { type: "mesa_roble", x: 240, y: 390 },
      { type: "mesa_roble", x: 920, y: 390 },
      { type: "lampara_pie", x: 155, y: 235, state: { on: true } }
    ],
    npcs: [
      {
        id: "npc_barista",
        name: "Barista Kiko",
        color: "#1b263b",
        scarfColor: "#ffb300",
        x: 640,
        y: 235,
        wanderRadius: 0,
        phrases: ["¡Chocolate con churros recién hecho!", "Hoy hay tartaleta de fresa."]
      }
    ],
    drawBackground(ctx, w, h) {
      ctx.fillStyle = "#2b1b14";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#e8c39e";
      ctx.fillRect(90, 90, w - 180, 195);
      ctx.fillStyle = "#8c583a";
      ctx.fillRect(90, 280, w - 180, 380);
      ctx.fillStyle = "#4a2816";
      roundRect(ctx, 590, 636, 100, 24, 6, true);
    }
  });

  /* ---- SALA 5: BIBLIOTECA ---- */
  registerRoom({
    id: "biblioteca",
    spawn: { x: 640, y: 585 },
    walkableBounds: { minX: 120, maxX: 1160, minY: 280, maxY: 640 },
    portals: [
      { id: "exit_biblio", targetRoom: "plaza", x: 590, y: 635, w: 100, h: 40, targetSpawn: { x: 1100, y: 335 } }
    ],
    staticFurniture: [
      { type: "estanteria_libros", x: 180, y: 205 },
      { type: "estanteria_libros", x: 310, y: 205 },
      { type: "estanteria_libros", x: 885, y: 205 },
      { type: "estanteria_libros", x: 1015, y: 205 },
      { type: "mesa_roble", x: 584, y: 380 },
      { type: "pc_retro_crt", x: 606, y: 332, state: { on: true } }
    ],
    drawBackground(ctx, w, h) {
      ctx.fillStyle = "#19232e";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#46637f";
      ctx.fillRect(90, 90, w - 180, 195);
      ctx.fillStyle = "#7a5234";
      ctx.fillRect(90, 280, w - 180, 380);
      ctx.fillStyle = "#3b2618";
      roundRect(ctx, 590, 636, 100, 24, 6, true);
    }
  });

  /* ---- SALA 6: BOSQUE NEVADO ---- */
  registerRoom({
    id: "bosque_nevado",
    spawn: { x: 1150, y: 490 },
    walkableBounds: { minX: 60, maxX: 1230, minY: 285, maxY: 680 },
    portals: [
      { id: "bosque_to_plaza", targetRoom: "plaza", x: 1220, y: 440, w: 45, h: 120, targetSpawn: { x: 80, y: 490 } }
    ],
    npcs: [
      {
        id: "npc_explorador",
        name: "Montañero Tux",
        color: "#1f2d3d",
        scarfColor: "#43a047",
        x: 520,
        y: 450,
        wanderRadius: 110,
        phrases: ["Por aquí suben los senderos del monte.", "¡Cuidado con la ventisca!"]
      }
    ],
    drawBackground(ctx, w, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, 280);
      sky.addColorStop(0, "#5e9cd3");
      sky.addColorStop(1, "#cbe7ff");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, 280);

      ctx.fillStyle = "#e6f3fc";
      ctx.fillRect(0, 275, w, h - 275);

      // Pinos nevados
      const trees = [140, 320, 560, 810, 1040];
      for (const tx of trees) {
        ctx.fillStyle = "#5c3a21";
        ctx.fillRect(tx - 10, 235, 20, 48);
        ctx.fillStyle = "#265c3b";
        ctx.beginPath();
        ctx.moveTo(tx - 54, 240);
        ctx.lineTo(tx, 125);
        ctx.lineTo(tx + 54, 240);
        ctx.closePath();
        ctx.fill();
      }
    }
  });

  /* ---- SALA 7: MUELLE HELADO ---- */
  registerRoom({
    id: "muelle",
    spawn: { x: 110, y: 490 },
    walkableBounds: { minX: 45, maxX: 980, minY: 310, maxY: 645 },
    portals: [
      { id: "muelle_to_plaza", targetRoom: "plaza", x: 15, y: 440, w: 45, h: 120, targetSpawn: { x: 1190, y: 490 } }
    ],
    drawBackground(ctx, w, h) {
      ctx.fillStyle = "#87c7ff";
      ctx.fillRect(0, 0, w, 270);

      // Mar ártico
      ctx.fillStyle = "#1d6fa5";
      ctx.fillRect(0, 270, w, h - 270);

      // Nieve en orilla izquierda y pasarela de madera
      ctx.fillStyle = "#eef7ff";
      ctx.fillRect(0, 270, 340, h - 270);

      ctx.fillStyle = "#8d5b34";
      roundRect(ctx, 290, 380, 710, 185, 8, true);
    }
  });

  /* ============================================================================
   * 7. CONTROLADOR PRINCIPAL DEL MUNDO, MUEBLES DE USUARIO Y GUARDADO
   * ========================================================================== */
  class ClubTuxPlazaWorld {
    constructor() {
      this.lang = CONFIG.defaultLang;
      this.currentRoomId = CONFIG.defaultRoom;
      this.tick = 0;
      this.selectedFurnitureType = "sofa_oxygen";
      this.customFurnitureByRoom = new Map();
      this.interactiveStates = new Map();
      this.bgCache = new BackgroundCache(CONFIG.logicalWidth, CONFIG.logicalHeight);
      this.profanityGuard = new ProfanityGuard();

      this.propPool = new PropPool(
        () => ({ type: "", x: 0, y: 0, key: "", isCustom: false }),
        (item, data) => Object.assign(item, data),
        32
      );

      this.loadState();
    }

    t(path, vars = {}) {
      const pack = I18N[this.lang] || I18N.es;
      const parts = path.split(".");
      let val = pack;
      for (const p of parts) val = val?.[p];
      if (typeof val !== "string") return path;
      return val.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
    }

    getCurrentRoom() {
      return ROOMS.get(this.currentRoomId) || ROOMS.get(CONFIG.defaultRoom);
    }

    changeRoom(targetRoomId, customSpawn = null) {
      if (!ROOMS.has(targetRoomId)) return false;
      this.currentRoomId = targetRoomId;
      const room = this.getCurrentRoom();
      const spawn = customSpawn || room.spawn;

      // Sincronización pasiva con el pingüino jugador si expone coordenadas o método moveTo
      const player = window.PlayerPenguin || window.pinguino;
      if (player && typeof player === "object") {
        if (typeof player.setPosition === "function") {
          player.setPosition(spawn.x, spawn.y);
        } else if ("x" in player && "y" in player) {
          player.x = spawn.x;
          player.y = spawn.y;
        }
      }

      window.dispatchEvent(
        new CustomEvent("clubtux:roomChanged", {
          detail: {
            roomId: room.id,
            roomName: this.t(`rooms.${room.id}`),
            spawn,
            walkableBounds: room.walkableBounds,
            isCustomizableHome: room.isCustomizableHome
          }
        })
      );

      this.saveState();
      return true;
    }

    placeFurnitureAt(x, y, furnitureId = this.selectedFurnitureType) {
      const room = this.getCurrentRoom();
      if (!room.isCustomizableHome || !FURNITURE_CATALOG[furnitureId]) return false;

      const list = this.customFurnitureByRoom.get(room.id) || [];
      const item = {
        uid: `${furnitureId}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        type: furnitureId,
        x: Math.round(x),
        y: Math.round(y)
      };
      list.push(item);
      this.customFurnitureByRoom.set(room.id, list);
      this.saveState();
      return item;
    }

    removeLastFurniture() {
      const room = this.getCurrentRoom();
      if (!room.isCustomizableHome) return null;
      const list = this.customFurnitureByRoom.get(room.id) || [];
      const removed = list.pop() || null;
      this.customFurnitureByRoom.set(room.id, list);
      this.saveState();
      return removed;
    }

    interactNear(px, py, radius = 95) {
      const room = this.getCurrentRoom();

      // 1. Comprobar portales de cambio de sala
      for (const portal of room.portals) {
        const cx = portal.x + portal.w / 2;
        const cy = portal.y + portal.h / 2;
        if (Math.hypot(px - cx, py - cy) <= radius) {
          this.changeRoom(portal.targetRoom, portal.targetSpawn);
          return { type: "portal", targetRoom: portal.targetRoom };
        }
      }

      // 2. Comprobar muebles interactivos
      const allProps = this.collectRoomProps(room);
      for (const prop of allProps) {
        const spec = FURNITURE_CATALOG[prop.type];
        if (!spec || !spec.interactive) continue;
        const cx = prop.x + spec.width / 2;
        const cy = prop.y + spec.height / 2;
        if (Math.hypot(px - cx, py - cy) <= radius) {
          const prev = this.interactiveStates.get(prop.key) || { on: true, sitting: false };
          const next = { ...prev, on: !prev.on };
          this.interactiveStates.set(prop.key, next);
          this.saveState();
          return { type: "furniture", action: spec.interactive, item: spec.name, state: next };
        }
      }

      return null;
    }

    collectRoomProps(room) {
      this.propPool.releaseAll();
      room.staticFurniture.forEach((f, idx) => {
        const key = `${room.id}:static:${idx}`;
        if (f.state && !this.interactiveStates.has(key)) {
          this.interactiveStates.set(key, { ...f.state });
        }
        this.propPool.acquire({ type: f.type, x: f.x, y: f.y, key, isCustom: false });
      });

      const custom = this.customFurnitureByRoom.get(room.id) || [];
      custom.forEach((f) => {
        const key = `${room.id}:custom:${f.uid}`;
        this.propPool.acquire({ type: f.type, x: f.x, y: f.y, key, isCustom: true });
      });

      return this.propPool.active;
    }

    sendChatMessage(author, rawText) {
      const check = this.profanityGuard.evaluateSubmission(rawText);
      if (!check.allowed) {
        return check;
      }

      const payload = {
        author: String(author || "Tux").slice(0, 24),
        text: check.text,
        filtered: check.filtered,
        mutedNow: check.mutedNow,
        warningsLeft: check.warningsLeft,
        roomId: this.currentRoomId,
        timestamp: Date.now()
      };

      window.dispatchEvent(new CustomEvent("clubtux:chatMessage", { detail: payload }));
      return { allowed: true, ...payload };
    }

    update(dt) {
      this.tick += 1;
      const room = this.getCurrentRoom();
      for (const npc of room.npcs) {
        npc.update(dt);
      }
    }

    render(ctx) {
      const room = this.getCurrentRoom();
      const bgCanvas = this.bgCache.getOrRender(room.id, "v1", room.drawBackground);
      ctx.drawImage(bgCanvas, 0, 0);

      // Portales visuales sutiles
      for (const portal of room.portals) {
        ctx.fillStyle = "rgba(102, 227, 255, 0.16)";
        roundRect(ctx, portal.x, portal.y, portal.w, portal.h, 8, true);
      }

      // Ordenación Y-sort de muebles y NPCs
      const renderables = [];
      const props = this.collectRoomProps(room);

      for (const prop of props) {
        const spec = FURNITURE_CATALOG[prop.type];
        if (!spec) continue;
        renderables.push({
          sortY: prop.y + spec.height,
          draw: () => {
            const st = this.interactiveStates.get(prop.key) || { on: true };
            spec.draw(ctx, prop.x, prop.y, st, this.tick);
          }
        });
      }

      for (const npc of room.npcs) {
        renderables.push({
          sortY: npc.y + 22,
          draw: () => npc.draw(ctx)
        });
      }

      renderables.sort((a, b) => a.sortY - b.sortY);
      for (const item of renderables) {
        item.draw();
      }

      // Banner superior discreto con el nombre de la sala
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      roundRect(ctx, 18, 16, 290, 34, 10, true);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(this.t(`rooms.${room.id}`), 32, 38);
    }

    saveState() {
      try {
        const serializedCustom = {};
        for (const [roomId, items] of this.customFurnitureByRoom.entries()) {
          serializedCustom[roomId] = items;
        }
        localStorage.setItem(
          CONFIG.storageKey,
          JSON.stringify({
            lang: this.lang,
            currentRoomId: this.currentRoomId,
            customFurniture: serializedCustom
          })
        );
      } catch (_) {
        // Ignorar errores de cuota o modo privado
      }
    }

    loadState() {
      try {
        const raw = localStorage.getItem(CONFIG.storageKey);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data.lang && I18N[data.lang]) this.lang = data.lang;
        if (data.currentRoomId && ROOMS.has(data.currentRoomId)) {
          this.currentRoomId = data.currentRoomId;
        }
        if (data.customFurniture && typeof data.customFurniture === "object") {
          for (const [roomId, items] of Object.entries(data.customFurniture)) {
            if (Array.isArray(items)) {
              this.customFurnitureByRoom.set(roomId, items);
            }
          }
        }
      } catch (_) {
        // Si el JSON guardado está corrupto, iniciar limpio
      }
    }
  }

  /* ============================================================================
   * 8. UTILIDADES DE DIBUJO Y ENLACE DOM OPCIONAL
   * ========================================================================== */
  function roundRect(ctx, x, y, w, h, r, fill = true, stroke = false) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  function bindChatFormIfPresent(world) {
    const form = document.querySelector("#plaza-chat-form");
    const input = document.querySelector("#plaza-chat-input");
    const status = document.querySelector("#plaza-chat-status");
    if (!form || !input) return;

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const author = form.dataset.author || "Tux";
      const res = world.sendChatMessage(author, input.value);

      if (!res.allowed) {
        if (status) {
          if (res.reason === "muted") {
            status.textContent = world.t("ui.chatMuted", { s: res.secondsLeft });
          } else if (res.reason === "cooldown") {
            status.textContent = world.t("ui.chatCooldown");
          }
        }
        return;
      }

      if (status) {
        status.textContent = res.filtered
          ? world.t("ui.chatFiltered", { n: res.warningsLeft })
          : "";
      }
      input.value = "";
    });
  }

  /* ============================================================================
   * 9. INICIALIZACIÓN SEGURA SIN TOCAR EL CÓDIGO DEL PINGÜINO JUGADOR
   * ========================================================================== */
  const plazaWorld = new ClubTuxPlazaWorld();

  window.ClubTuxPlaza = Object.freeze({
    world: plazaWorld,
    registerRoom,
    furnitureCatalog: FURNITURE_CATALOG,
    filterProfanity: (text) => plazaWorld.profanityGuard.filter(text),
    sendChat: (author, text) => plazaWorld.sendChatMessage(author, text),
    changeRoom: (roomId, spawn) => plazaWorld.changeRoom(roomId, spawn),
    placeFurniture: (x, y, type) => plazaWorld.placeFurnitureAt(x, y, type),
    removeLastFurniture: () => plazaWorld.removeLastFurniture(),
    interactNear: (x, y, radius) => plazaWorld.interactNear(x, y, radius),
    setLanguage: (lang) => {
      if (I18N[lang]) {
        plazaWorld.lang = lang;
        plazaWorld.saveState();
      }
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => bindChatFormIfPresent(plazaWorld));
  } else {
    bindChatFormIfPresent(plazaWorld);
  }
})();
