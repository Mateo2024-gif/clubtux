// site.js - Lógica principal de ClubTux
document.addEventListener("DOMContentLoaded", () => {
  // 1. Buscar elementos existentes en index.html o crear el escenario si faltan
  let stage = document.getElementById("game-stage") || document.querySelector(".game-stage") || document.body;
  let canvas = document.getElementById("game-canvas") || document.querySelector("canvas");

  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "game-canvas";
    canvas.width = 960;
    canvas.height = 540;
    canvas.style.display = "block";
    canvas.style.margin = "16px auto";
    canvas.style.border = "3px solid #2b6cb0";
    canvas.style.borderRadius = "12px";
    canvas.style.background = "#cceeff";
    canvas.style.cursor = "pointer";
    stage.prepend(canvas);
  }

  const ctx = canvas.getContext("2d");

  // 2. Estado del jugador (Tux) y salas
  const rooms = {
    centro: {
      name: "Centro de ClubTux",
      sky: "#9be2ff",
      ground: "#eef9ff",
      accent: "#3b82f6"
    },
    iglú: {
      name: "Zona Iglú",
      sky: "#7dd3fc",
      ground: "#e0f2fe",
      accent: "#0284c7"
    },
    montaña: {
      name: "Cumbre Tux",
      sky: "#bae6fd",
      ground: "#f8fafc",
      accent: "#1d4ed8"
    }
  };

  let currentRoom = "centro";

  const player = {
    name: "Tux",
    x: canvas.width / 2,
    y: canvas.height * 0.68,
    targetX: canvas.width / 2,
    targetY: canvas.height * 0.68,
    speed: 4,
    size: 64,
    message: "¡Bienvenido a ClubTux!",
    messageTimer: 240,
    waving: false,
    waveTimer: 0
  };

  // 3. Cargar sprite Tux_crystal.jpg (con respaldo dibujado si falla la carga)
  const tuxImg = new Image();
  let tuxLoaded = false;
  tuxImg.onload = () => {
    tuxLoaded = true;
  };
  tuxImg.onerror = () => {
    tuxLoaded = false;
  };
  tuxImg.src = "Tux_crystal.jpg";

  // 4. Mover a Tux al hacer clic en el escenario
  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const clickX = (e.clientX - rect.left) * scaleX;
    const clickY = (e.clientY - rect.top) * scaleY;

    // Limitar movimiento a la zona caminable (suelo)
    const minY = canvas.height * 0.45;
    const maxY = canvas.height - 40;

    player.targetX = Math.max(40, Math.min(canvas.width - 40, clickX));
    player.targetY = Math.max(minY, Math.min(maxY, clickY));
  });

  // 5. Conectar barra inferior si existe en index.html, o crear una funcional
  const chatInput =
    document.getElementById("chat-input") ||
    document.querySelector('input[type="text"]');
  const sendBtn =
    document.getElementById("send-btn") ||
    document.getElementById("chat-send");

  function say(text) {
    const clean = (text || "").trim();
    if (!clean) return;
    player.message = clean.slice(0, 60);
    player.messageTimer = 260;
  }

  if (chatInput) {
    chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        say(chatInput.value);
        chatInput.value = "";
      }
    });
  }

  if (sendBtn && chatInput) {
    sendBtn.addEventListener("click", () => {
      say(chatInput.value);
      chatInput.value = "";
    });
  }

  // Botones opcionales por data-action o ID en tu barra inferior
  document.querySelectorAll("[data-room]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const roomKey = btn.getAttribute("data-room");
      if (rooms[roomKey]) {
        currentRoom = roomKey;
        say(`Entrando en ${rooms[roomKey].name}`);
      }
    });
  });

  const waveBtn = document.getElementById("btn-wave") || document.querySelector('[data-action="wave"]');
  if (waveBtn) {
    waveBtn.addEventListener("click", () => {
      player.waving = true;
      player.waveTimer = 90;
      say("¡Hola a todos!");
    });
  }

  // 6. Dibujo del escenario, Tux y bocadillo de chat
  function drawScene() {
    const room = rooms[currentRoom];
    const horizon = canvas.height * 0.44;

    // Cielo
    ctx.fillStyle = room.sky;
    ctx.fillRect(0, 0, canvas.width, horizon);

    // Montañas nevadas de fondo
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(140, horizon - 110);
    ctx.lineTo(300, horizon);
    ctx.lineTo(480, horizon - 140);
    ctx.lineTo(680, horizon);
    ctx.lineTo(840, horizon - 95);
    ctx.lineTo(canvas.width, horizon);
    ctx.closePath();
    ctx.fill();

    // Suelo nevado
    ctx.fillStyle = room.ground;
    ctx.fillRect(0, horizon, canvas.width, canvas.height - horizon);

    // Cartel superior con el nombre de la sala
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(16, 16, 250, 36);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(room.name, 28, 39);
  }

  function drawPlayer() {
    // Sombra bajo el pingüino
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + player.size * 0.46, 26, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    const wobble = player.waving ? Math.sin(player.waveTimer * 0.35) * 0.15 : 0;

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(wobble);

    if (tuxLoaded) {
      // Recorte circular limpio para Tux_crystal.jpg
      ctx.beginPath();
      ctx.arc(0, 0, player.size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(
        tuxImg,
        -player.size / 2,
        -player.size / 2,
        player.size,
        player.size
      );
    } else {
      // Pingüino de respaldo si aún no carga Tux_crystal.jpg
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 4, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.moveTo(-7, -2);
      ctx.lineTo(7, -2);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // Etiqueta con el nombre
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(player.name, player.x, player.y + player.size * 0.72);

    // Bocadillo de chat
    if (player.messageTimer > 0 && player.message) {
      ctx.font = "14px sans-serif";
      const padding = 12;
      const textWidth = ctx.measureText(player.message).
