// site.js - Reconstrucción completa de ClubTux con puertas y entrada a salas
document.addEventListener("DOMContentLoaded", () => {
  const stage =
    document.getElementById("game-stage") ||
    document.querySelector(".game-stage") ||
    document.body;

  let canvas =
    document.getElementById("game-canvas") ||
    document.querySelector("canvas");

  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "game-canvas";
    canvas.width = 960;
    canvas.height = 540;
    canvas.style.display = "block";
    canvas.style.margin = "16px auto";
    canvas.style.border = "3px solid #1e3a8a";
    canvas.style.borderRadius = "12px";
    canvas.style.background = "#bae6fd";
    canvas.style.cursor = "pointer";
    stage.prepend(canvas);
  }

  const ctx = canvas.getContext("2d");

  // Helper compatible por si algún navegador antiguo no tiene roundRect
  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  // Definición de salas y puertas de entrada
  const rooms = {
    centro: {
      name: "Centro de ClubTux",
      sky: "#7dd3fc",
      ground: "#f0f9ff",
      doorColor: "#2563eb",
      spawn: { x: 480, y: 390 },
      doors: [
        {
          id: "to-iglu",
          label: "Entrar al Iglú",
          targetRoom: "iglu",
          targetSpawn: { x: 480, y: 445 },
          x: 190,
          y: 235,
          w: 120,
          h: 85
        },
        {
          id: "to-montana",
          label: "Subir a la Montaña",
          targetRoom: "montana",
          targetSpawn: { x: 480, y: 445 },
          x: 480,
          y: 225,
          w: 130,
          h: 85
        },
        {
          id: "to-muelle",
          label: "Ir al Muelle",
          targetRoom: "muelle",
          targetSpawn: { x: 180, y: 390 },
          x: 770,
          y: 235,
          w: 120,
          h: 85
        }
      ]
    },
    iglu: {
      name: "Iglú de ClubTux",
      sky: "#38bdf8",
      ground: "#e0f2fe",
      doorColor: "#0284c7",
      spawn: { x: 480, y: 430 },
      doors: [
        {
          id: "exit-iglu",
          label: "Salir al Centro",
          targetRoom: "centro",
          targetSpawn: { x: 190, y: 325 },
          x: 480,
          y: 475,
          w: 150,
          h: 55
        }
      ]
    },
    montana: {
      name: "Cumbre Tux",
      sky: "#93c5fd",
      ground: "#f8fafc",
      doorColor: "#1d4ed8",
      spawn: { x: 480, y: 430 },
      doors: [
        {
          id: "exit-montana",
          label: "Bajar al Centro",
          targetRoom: "centro",
          targetSpawn: { x: 480, y: 320 },
          x: 480,
          y: 475,
          w: 150,
          h: 55
        }
      ]
    },
    muelle: {
      name: "Muelle ClubTux",
      sky: "#0ea5e9",
      ground: "#cbd5e1",
      doorColor: "#0369a1",
      spawn: { x: 180, y: 390 },
      doors: [
        {
          id: "exit-muelle",
          label: "Volver al Centro",
          targetRoom: "centro",
          targetSpawn: { x: 770, y: 325 },
          x: 95,
          y: 385,
          w: 120,
          h: 80
        }
      ]
    }
  };

  let currentRoomKey = "centro";
  let pendingDoor = null; // Puerta a la que Tux está caminando para entrar
  let transitionCooldown = 0;

  const player = {
    name: "Tux",
    x: rooms.centro.spawn.x,
    y: rooms.centro.spawn.y,
    targetX: rooms.centro.spawn.x,
    targetY: rooms.centro.spawn.y,
    speed: 4.5,
    size: 64,
    message: "Haz clic en una puerta para entrar",
    messageTimer: 260,
    waving: false,
    waveTimer: 0
  };

  // Cargar sprite Tux_crystal.jpg
  const tuxImg = new Image();
  let tuxLoaded = false;
  tuxImg.onload = () => {
    tuxLoaded = true;
  };
  tuxImg.onerror = () => {
    tuxLoaded = false;
  };
  tuxImg.src = "Tux_crystal.jpg";

  function say(text, duration = 220) {
    const clean = (text || "").trim();
    if (!clean) return;
    player.message = clean.slice(0, 64);
    player.messageTimer = duration;
  }

  function enterRoom(door) {
    if (transitionCooldown > 0) return;
    const nextRoom = rooms[door.targetRoom];
    if (!nextRoom) {
      say("Sala no encontrada", 180);
      return;
    }

    currentRoomKey = door.targetRoom;
    const sx = door.targetSpawn ? door.targetSpawn.x : nextRoom.spawn.x;
    const sy = door.targetSpawn ? door.targetSpawn.y : nextRoom.spawn.y;

    player.x = sx;
    player.y = sy;
    player.targetX = sx;
    player.targetY = sy;
    pendingDoor = null;
    transitionCooldown = 25;

    say(`Entraste en ${nextRoom.name}`, 220);
  }

  function getDoorAt(px, py) {
    const room = rooms[currentRoomKey];
    return (
      room.doors.find(
        (d) =>
          px >= d.x - d.w / 2 &&
          px <= d.x + d.w / 2 &&
          py >= d.y - d.h / 2 &&
          py <= d.y + d.h / 2
      ) || null
    );
  }

  function isPlayerNearDoor(door) {
    const centerX = door.x;
    const centerY = door.y + door.h * 0.25;
    return Math.hypot(player.x - centerX, player.y - centerY) < Math.max(door.w, door.h) * 0.72;
  }

  // Clic en canvas: si pulsas una puerta, camina hacia ella y entra al llegar
  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const clickX = (e.clientX - rect.left) * scaleX;
    const clickY = (e.clientY - rect.top) * scaleY;

    const clickedDoor = getDoorAt(clickX, clickY);
    if (clickedDoor) {
      if (isPlayerNearDoor(clickedDoor)) {
        enterRoom(clickedDoor);
      } else {
        pendingDoor = clickedDoor;
        player.targetX = clickedDoor.x;
        player.targetY = Math.max(245, Math.min(canvas.height - 35, clickedDoor.y + clickedDoor.h * 0.35));
        say(`Yendo a: ${clickedDoor.label}`, 120);
      }
      return;
    }

    pendingDoor = null;
    const minY = canvas.height * 0.44;
    const maxY = canvas.height - 32;
    player.targetX = Math.max(36, Math.min(canvas.width - 36, clickX));
    player.targetY = Math.max(minY, Math.min(maxY, clickY));
  });

  // Tecla E o Espacio para entrar si estás junto a una puerta
  window.addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    if (e.key === "e" || e.key === "E" || e.key === " ") {
      const room = rooms[currentRoomKey];
      const near = room.doors.find((d) => isPlayerNearDoor(d));
      if (near) {
        e.preventDefault();
        enterRoom(near);
      }
    }
  });

  // Conectar chat y botones externos si existen en index.html
  const chatInput =
    document.getElementById("chat-input") ||
    document.querySelector('input[type="text"]');
  const sendBtn =
    document.getElementById("send-btn") ||
    document.getElementById("chat-send");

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

  document.querySelectorAll("[data-room]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const roomKey = btn.getAttribute("data-room");
      if (rooms[roomKey]) {
        enterRoom({
          targetRoom: roomKey,
          targetSpawn: rooms[roomKey].spawn
        });
      }
    });
  });

  const waveBtn =
    document.getElementById("btn-wave") ||
    document.querySelector('[data-action="wave"]');
  if (waveBtn) {
    waveBtn.addEventListener("click", () => {
      player.waving = true;
      player.waveTimer = 90;
      say("¡Hola desde ClubTux!");
    });
  }

  function drawRoom() {
    const room = rooms[currentRoomKey];
    const horizon = canvas.height * 0.44;

    // Cielo
    ctx.fillStyle = room.sky;
    ctx.fillRect(0, 0, canvas.width, horizon);

    // Suelo
    ctx.fillStyle = room.ground;
    ctx.fillRect(0, horizon, canvas.width, canvas.height - horizon);

    // Cabecera de sala
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    drawRoundedRect(16, 16, 290, 38, 8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(room.name, 28, 41);

    // Dibujar puertas interactivas
    room.doors.forEach((door) => {
      const left = door.x - door.w / 2;
      const top = door.y - door.h / 2;
      const active = isPlayerNearDoor(door);

      ctx.fillStyle = active ? "#16a34a" : room.doorColor;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3;
      drawRoundedRect(left, top, door.w, door.h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(active ? `Pulsa E: ${door.label}` : door.label, door.x, door.y + 5);
    });
  }

  function drawPlayer() {
    // Sombra
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + player.size * 0.45, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const wobble = player.waving ? Math.sin(player.waveTimer * 0.35) * 0.15 : 0;

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(wobble);

    if (tuxLoaded) {
      ctx.beginPath();
      ctx.arc(0, 0, player.size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(tuxImg, -player.size / 2, -player.size / 2, player.size, player.size);
    } else {
      ctx.fillStyle = "#0f172a";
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

    // Nombre
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(player.name, player.x, player.y + player.size * 0.72);

    // Bocadillo
    if (player.messageTimer > 0 && player.message) {
      ctx.font = "14px sans-serif";
      const padding = 12;
      const boxW = ctx.measureText(player.message).width + padding * 2;
      const boxH = 30;
      const boxX = player.x - boxW / 2;
      const boxY = player.y - player.size * 0.5 - 46;

      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      drawRoundedRect(boxX, boxY, boxW, boxH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.fillText(player.message, player.x, boxY + 20);
    }
  }

  function update() {
    if (transitionCooldown > 0) transitionCooldown--;

    const dx = player.targetX - player.x;
    const dy = player.targetY - player.y;
    const dist = Math.hypot(dx, dy);

    if (dist > player.speed) {
      player.x += (dx / dist) * player.speed;
      player.y += (dy / dist) * player.speed;
    } else {
      player.x = player.targetX;
      player.y = player.targetY;

      if (pendingDoor) {
        const doorToEnter = pendingDoor;
        pendingDoor = null;
        enterRoom(doorToEnter);
      }
    }

    // Entrada automática si caminas directamente sobre una puerta
    if (!pendingDoor && transitionCooldown === 0) {
      const room = rooms[currentRoomKey];
      const touchingDoor = room.doors.find((d) => isPlayerNearDoor(d) && dist <= player.speed + 2);
      if (touchingDoor && player.targetX === touchingDoor.x) {
        enterRoom(touchingDoor);
      }
    }

    if (player.messageTimer > 0) player.messageTimer--;
    if (player.waveTimer > 0) {
      player.waveTimer--;
      if (player.waveTimer === 0) player.waving = false;
    }
  }

  function loop() {
    update();
    drawRoom();
    drawPlayer();
    requestAnimationFrame(loop);
  }

  loop();
});
