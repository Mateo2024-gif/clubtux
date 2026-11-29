const canvas = document.getElementById("clubTuxCanvas");
const ctx = canvas.getContext("2d");

if (canvas && canvas.tabIndex < 0) {
    canvas.tabIndex = 0;
}

const CONFIG = {
    ancho: 960,
    alto: 540,
    limiteSueloY: 245,
    velocidadBase: 3.5,
    cooldownBonoMs: 2500,
    duracionMensajeFrames: 240,
    maxHuellas: 140,
    maxBolasNieve: 24,
    maxParticulas: 190,
    maxCopos: 80,
    cupoObjetosSala: 6,
    intervaloRegeneracionMs: 4200
};

const ESTADO_JUGADOR = {
    QUIETO: "quieto",
    CAMINANDO: "caminando",
    BAILANDO: "bailando",
    BAILE_ONDA: "baile_onda",
    BAILE_GIRO: "baile_giro",
    SENTADO: "sentado",
    SALUDANDO: "saludando",
    SALTANDO: "saltando",
    PESCANDO: "pescando"
};

const SALAS_INTERIORES = new Set(["tienda", "cafeteria", "disco", "cabana", "pizzeria", "pufs"]);

const PALABRAS_PROHIBIDAS = [
    "idiota", "imbecil", "imbécil", "estupido", "estúpido", "tonto",
    "mierda", "puta", "puto", "cabron", "cabrón", "gilipollas",
    "capullo", "subnormal", "basura", "maldito"
];

const PUFS_CATALOGO = [
    { id: "cian", nombre: "Puf Cian", color: "#38bdf8", borde: "#bae6fd", coste: 0, etiqueta: "Cian Gratis" },
    { id: "fresa", nombre: "Puf Fresa", color: "#fb7185", borde: "#fecdd3", coste: 25, etiqueta: "Fresa 25 TC" },
    { id: "oro", nombre: "Puf Oro", color: "#facc15", borde: "#fef08a", coste: 35, etiqueta: "Oro 35 TC" },
    { id: "lila", nombre: "Puf Lila", color: "#c084fc", borde: "#e9d5ff", coste: 40, etiqueta: "Lila 40 TC" },
    { id: "menta", nombre: "Puf Menta", color: "#34d399", borde: "#a7f3d0", coste: 30, etiqueta: "Menta 30 TC" },
    { id: "ambar", nombre: "Puf Ámbar", color: "#fb923c", borde: "#fed7aa", coste: 30, etiqueta: "Ámbar 30 TC" }
];

const MASCOTAS_CATALOGO = [
    { id: "puffle_cian", nombre: "Chispa", emoji: "🐧", color: "#38bdf8", coste: 0, bonusTc: 1 },
    { id: "puffle_fresa", nombre: "Baya", emoji: "🍓", color: "#fb7185", coste: 45, bonusTc: 2 },
    { id: "puffle_oro", nombre: "Sol", emoji: "⭐", color: "#facc15", coste: 60, bonusTc: 3 },
    { id: "puffle_hielo", nombre: "Glaciar", emoji: "❄️", color: "#67e8f9", coste: 50, bonusTc: 2 }
];

function escapadaSafe(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizarFiltro(texto) {
    return texto
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

function aplicarFiltroPalabras(texto) {
    if (!texto || typeof texto !== "string") return "";
    let resultado = texto;
    for (const palabra of PALABRAS_PROHIBIDAS) {
        const escapada = escapadaSafe(palabra);
        const regex = new RegExp(`\\b${escapada}\\b`, "gi");
        resultado = resultado.replace(regex, (match) => "*".repeat(match.length));
    }
    const norm = normalizarFiltro(resultado);
    for (const palabra of PALABRAS_PROHIBIDAS) {
        const normPalabra = normalizarFiltro(palabra);
        if (norm.includes(normPalabra) && normPalabra.length >= 4) {
            resultado = resultado.replace(new RegExp(escapadaSafe(palabra), "gi"), "****");
        }
    }
    return resultado;
}

let salaActual = "plaza";
let sesionIniciada = false;
let contadorConectadosSignalR = 0;
let bloqueoPuertaHasta = 0;

const moderacion = {
    baneados: new Set(),
    muteadosHasta: {}
};

const spriteTuxOriginal = new Image();
let spriteTuxLimpio = null;
let spriteTuxListo = false;

function prepararSpriteTux(img) {
    try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) return;

        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const octx = off.getContext("2d");
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = "high";
        octx.drawImage(img, 0, 0);

        const dataImg = octx.getImageData(0, 0, w, h);
        const px = dataImg.data;
        const bgR = px[0];
        const bgG = px[1];
        const bgB = px[2];

        const esFondoExterior = (idx) => {
            const r = px[idx];
            const g = px[idx + 1];
            const b = px[idx + 2];
            return Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB) < 46;
        };

        const visitado = new Uint8Array(w * h);
        const cola = new Int32Array(w * h);
        let head = 0;
        let tail = 0;

        const encolar = (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h) return;
            const pos = y * w + x;
            if (visitado[pos]) return;
            visitado[pos] = 1;
            if (esFondoExterior(pos * 4)) {
                cola[tail++] = pos;
            }
        };

        for (let x = 0; x < w; x++) {
            encolar(x, 0);
            encolar(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
            encolar(0, y);
            encolar(w - 1, y);
        }

        while (head < tail) {
            const pos = cola[head++];
            px[pos * 4 + 3] = 0;
            const x = pos % w;
            const y = (pos - x) / w;
            if (x > 0) encolar(x - 1, y);
            if (x < w - 1) encolar(x + 1, y);
            if (y > 0) encolar(x, y - 1);
            if (y < h - 1) encolar(x, y + 1);
        }

        const yPiesInicio = Math.floor(h * 0.62);
        for (let y = yPiesInicio; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const idx = (y * w + x) * 4;
                const r = px[idx];
                const g = px[idx + 1];
                const b = px[idx + 2];
                const a = px[idx + 3];
                if (a === 0) continue;

                const esPieNaranja = r > 165 && g > 75 && g < 215 && b < 105;
                const esBlancoOGrisClaro = r > 175 && g > 175 && b > 175 && Math.max(r, g, b) - Math.min(r, g, b) < 35;

                if (!esPieNaranja && esBlancoOGrisClaro) {
                    px[idx + 3] = 0;
                }
            }
        }

        for (let i = 0; i < px.length; i += 4) {
            if (px[i + 3] > 0 && px[i + 3] < 110) {
                px[i + 3] = 0;
            }
        }

        octx.putImageData(dataImg, 0, 0);
        spriteTuxLimpio = off;
        spriteTuxListo = true;
    } catch {
        spriteTuxLimpio = img;
        spriteTuxListo = true;
    }
}

spriteTuxOriginal.onload = () => {
    if (spriteTuxOriginal.naturalWidth > 0) {
        prepararSpriteTux(spriteTuxOriginal);
    }
};
spriteTuxOriginal.onerror = () => {
    if (spriteTuxOriginal.src.endsWith("/img/Tux_crystal.png")) {
        spriteTuxOriginal.src = "/img/Tux_crystal.jpg";
    } else {
        spriteTuxLimpio = null;
        spriteTuxListo = false;
    }
};
spriteTuxOriginal.src = "/img/Tux_crystal.png";

const jugador = {
    nombre: "Pingüino",
    rol: "usuario",
    esAdmin: false,
    x: 480,
    y: 410,
    vx: 0,
    vy: 0,
    destinoX: 480,
    destinoY: 410,
    velocidad: CONFIG.velocidadBase,
    color: "#38bdf8",
    pufActual: { id: "cian", nombre: "Puf Cian", color: "#38bdf8", borde: "#bae6fd" },
    pufDesplegado: false,
    mascotaActual: { id: "puffle_cian", nombre: "Chispa", emoji: "🐧", color: "#38bdf8", bonusTc: 1 },
    mascotaPos: { x: 444, y: 422, fase: 0 },
    monedas: 100,
    recolectados: 0,
    peces: 0,
    racha: 0,
    accion: ESTADO_JUGADOR.QUIETO,
    mirando: 1,
    fasePaso: 0,
    tiempoSaludo: 0,
    tiempoSalto: 0,
    tiempoPesca: 0,
    mensaje: "",
    tiempoMensaje: 0,
    ultimoBono: 0,
    puertaPendiente: null
};

const dependienteTienda = {
    nombre: "Tux Tendero",
    x: 480,
    y: 298,
    color: "#fbbf24",
    mirando: 1,
    accion: ESTADO_JUGADOR.QUIETO,
    mensaje: "¡Elige bufanda, prueba el vestidor o sal por PLAZA!",
    tiempoMensaje: 240
};

const otrosJugadores = {};
const huellas = [];
const bolasNieve = [];
const particulas = [];
const coleccionables = [];
const historialChat = [];
const teclasPulsadas = {};

const minijuego = {
    activo: false,
    tipo: null,
    progreso: 0.5,
    direccion: 1,
    objetivoMin: 0.38,
    objetivoMax: 0.62,
    rondasRestantes: 0,
    recompensaAcumulada: 0,
    objetivos: [],
    framesRestantes: 0
};

let marcadorDestino = null;
let distanciaHuella = 0;
let contadorNotaBaile = 0;
let cooldownCalor = 0;

const SALAS = {
    plaza: {
        titulo: "🏔️ Plaza",
        bioma: "alpino",
        volverA: null,
        objetivoTexto: "Puertas, Fuente, Pufs, Mascotas, Pesca [5] o Salto [6]",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 415, y: 326, w: 130, h: 42 }
        ],
        puertas: [
            { nombre: "TIENDA", destino: "tienda", x: 92, y: 242, w: 72, h: 66, acento: "#fb7185" },
            { nombre: "PUFS", destino: "pufs", x: 242, y: 242, w: 72, h: 66, acento: "#38bdf8" },
            { nombre: "CAFETERÍA", destino: "cafeteria", x: 392, y: 242, w: 78, h: 66, acento: "#fbbf24" },
            { nombre: "CENTRO", destino: "centro", x: 548, y: 242, w: 76, h: 66, acento: "#c084fc" },
            { nombre: "MUELLE", destino: "muelle", x: 702, y: 242, w: 76, h: 66, acento: "#38bdf8" },
            { nombre: "PLAYA", destino: "playa", x: 838, y: 242, w: 72, h: 66, acento: "#34d399" }
        ]
    },
    pufs: {
        titulo: "🛋️ Tienda de Pufs",
        bioma: "interior",
        volverA: "plaza",
        objetivoTexto: "Haz clic en un puf o mascota para equipar · [Esc] para salir",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 380, y: 344, w: 200, h: 24 }
        ],
        puertas: [{ nombre: "PLAZA", destino: "plaza", x: 432, y: 242, w: 96, h: 74, acento: "#38bdf8" }]
    },
    centro: {
        titulo: "🏙️ Centro",
        bioma: "alpino",
        volverA: "plaza",
        objetivoTexto: "Conecta con la Disco, Bosque, Pizzería o Fuerte Nevado",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 410, y: 344, w: 140, h: 28 }
        ],
        puertas: [
            { nombre: "PLAZA", destino: "plaza", x: 95, y: 242, w: 78, h: 66, acento: "#38bdf8" },
            { nombre: "DISCO", destino: "disco", x: 285, y: 242, w: 78, h: 66, acento: "#e879f9" },
            { nombre: "PIZZERÍA", destino: "pizzeria", x: 441, y: 242, w: 82, h: 66, acento: "#fb923c" },
            { nombre: "BOSQUE", destino: "bosque", x: 605, y: 242, w: 80, h: 66, acento: "#4ade80" },
            { nombre: "FUERTE", destino: "fuerte", x: 780, y: 242, w: 80, h: 66, acento: "#f87171" }
        ]
    },
    disco: {
        titulo: "🕺 Disco",
        bioma: "interior",
        volverA: "centro",
        objetivoTexto: "Baila [2], prueba !baile2 / !baile3 / !giro y disfruta",
        obstaculos: [{ x: 0, y: 0, w: CONFIG.ancho, h: 215 }],
        puertas: [{ nombre: "CENTRO", destino: "centro", x: 432, y: 242, w: 96, h: 66, acento: "#c084fc" }]
    },
    pizzeria: {
        titulo: "🍕 Pizzería",
        bioma: "interior",
        volverA: "centro",
        objetivoTexto: "Relájate en el local o prepara pedidos con [5]",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 350, y: 344, w: 260, h: 24 }
        ],
        puertas: [{ nombre: "CENTRO", destino: "centro", x: 432, y: 242, w: 96, h: 66, acento: "#c084fc" }]
    },
    muelle: {
        titulo: "⚓ Muelle",
        bioma: "glaciar",
        volverA: "plaza",
        objetivoTexto: "Pesca en el muelle [5] o ve al Glaciar, Iceberg o Fuerte",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 0, y: 442, w: CONFIG.ancho, h: 98 }
        ],
        puertas: [
            { nombre: "PLAZA", destino: "plaza", x: 95, y: 242, w: 78, h: 66, acento: "#38bdf8" },
            { nombre: "GLACIAR", destino: "glaciar", x: 285, y: 242, w: 80, h: 66, acento: "#7dd3fc" },
            { nombre: "ICEBERG", destino: "iceberg", x: 440, y: 242, w: 82, h: 66, acento: "#a5f3fc" },
            { nombre: "FUERTE", destino: "fuerte", x: 605, y: 242, w: 80, h: 66, acento: "#f87171" },
            { nombre: "PATINAJE", destino: "patinaje", x: 780, y: 242, w: 80, h: 66, acento: "#67e8f9" }
        ]
    },
    playa: {
        titulo: "🏖️ Playa",
        bioma: "glaciar",
        volverA: "plaza",
        objetivoTexto: "Sube al Faro, ve a la Cabaña o recoge conchas",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 0, y: 448, w: CONFIG.ancho, h: 92 }
        ],
        puertas: [
            { nombre: "PLAZA", destino: "plaza", x: 130, y: 242, w: 80, h: 66, acento: "#38bdf8" },
            { nombre: "FARO", destino: "faro", x: 440, y: 242, w: 80, h: 66, acento: "#fde047" },
            { nombre: "CABAÑA", destino: "cabana", x: 750, y: 242, w: 82, h: 66, acento: "#fb923c" }
        ]
    },
    faro: {
        titulo: "🗼 Faro",
        bioma: "glaciar",
        volverA: "playa",
        objetivoTexto: "Disfruta las vistas costeras y pesca con [5]",
        obstaculos: [{ x: 0, y: 0, w: CONFIG.ancho, h: 215 }],
        puertas: [{ nombre: "PLAYA", destino: "playa", x: 432, y: 242, w: 96, h: 66, acento: "#34d399" }]
    },
    cabana: {
        titulo: "🏡 Cabaña",
        bioma: "interior",
        volverA: "playa",
        objetivoTexto: "Refugio cálido junto a la Mina y la Playa",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 375, y: 344, w: 210, h: 24 }
        ],
        puertas: [
            { nombre: "PLAYA", destino: "playa", x: 220, y: 242, w: 86, h: 66, acento: "#34d399" },
            { nombre: "MINA", destino: "mina", x: 650, y: 242, w: 86, h: 66, acento: "#fbbf24" }
        ]
    },
    mina: {
        titulo: "⛏️ Mina",
        bioma: "interior",
        volverA: "cabana",
        objetivoTexto: "Busca gemas subterráneas y dispara [4] o salta [6]",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 400, y: 344, w: 160, h: 26 }
        ],
        puertas: [{ nombre: "CABAÑA", destino: "cabana", x: 432, y: 242, w: 96, h: 66, acento: "#fb923c" }]
    },
    fuerte: {
        titulo: "🏰 Fuerte Nevado",
        bioma: "alpino",
        volverA: "plaza",
        objetivoTexto: "Lanza bolas de nieve [4], ve a Esquí o al Volcán",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 210, y: 336, w: 110, h: 26 },
            { x: 640, y: 336, w: 110, h: 26 }
        ],
        puertas: [
            { nombre: "MUELLE", destino: "muelle", x: 120, y: 242, w: 80, h: 66, acento: "#38bdf8" },
            { nombre: "ESQUÍ", destino: "esqui", x: 440, y: 242, w: 80, h: 66, acento: "#e2e8f0" },
            { nombre: "VOLCÁN", destino: "volcan", x: 760, y: 242, w: 82, h: 66, acento: "#fb923c" }
        ]
    },
    esqui: {
        titulo: "⛷️ Pista de Esquí",
        bioma: "alpino",
        volverA: "fuerte",
        objetivoTexto: "Deslízate por la ladera nevada y recoge monedas",
        obstaculos: [{ x: 0, y: 0, w: CONFIG.ancho, h: 215 }],
        puertas: [{ nombre: "FUERTE", destino: "fuerte", x: 432, y: 242, w: 96, h: 66, acento: "#f87171" }]
    },
    patinaje: {
        titulo: "⛸️ Pista de Patinaje",
        bioma: "glaciar",
        volverA: "muelle",
        objetivoTexto: "Gira, salta [6] o baila [2] sobre el hielo pulido",
        obstaculos: [{ x: 0, y: 0, w: CONFIG.ancho, h: 215 }],
        puertas: [{ nombre: "MUELLE", destino: "muelle", x: 432, y: 242, w: 96, h: 66, acento: "#38bdf8" }]
    },
    iceberg: {
        titulo: "🧊 Iceberg",
        bioma: "glaciar",
        volverA: "muelle",
        objetivoTexto: "Baila en la cima helada [2] y recoge cristales",
        obstaculos: [{ x: 0, y: 0, w: CONFIG.ancho, h: 215 }],
        puertas: [{ nombre: "MUELLE", destino: "muelle", x: 432, y: 242, w: 96, h: 66, acento: "#38bdf8" }]
    },
    tienda: {
        titulo: "🛍️ Tienda",
        bioma: "interior",
        volverA: "plaza",
        objetivoTexto: "Elige bufanda, usa el vestidor o sal por PLAZA [Esc]",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 375, y: 342, w: 210, h: 24 },
            { x: 760, y: 295, w: 112, h: 72 }
        ],
        puertas: [{ nombre: "PLAZA", destino: "plaza", x: 432, y: 242, w: 96, h: 78, acento: "#38bdf8" }]
    },
    cafeteria: {
        titulo: "☕ Cafetería",
        bioma: "interior",
        volverA: "plaza",
        objetivoTexto: "Pide del menú o pulsa [5] para preparar pedidos",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 270, y: 342, w: 420, h: 24 }
        ],
        puertas: [{ nombre: "PLAZA", destino: "plaza", x: 432, y: 242, w: 96, h: 72, acento: "#38bdf8" }]
    },
    bosque: {
        titulo: "🌲 Bosque",
        bioma: "bosque",
        volverA: "centro",
        objetivoTexto: "Recolecta setas y bayas, ve al Dojo o al Volcán",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 395, y: 342, w: 170, h: 24 }
        ],
        puertas: [
            { nombre: "CENTRO", destino: "centro", x: 110, y: 242, w: 82, h: 66, acento: "#c084fc" },
            { nombre: "DOJO", destino: "dojo", x: 440, y: 242, w: 80, h: 66, acento: "#facc15" },
            { nombre: "VOLCÁN", destino: "volcan", x: 768, y: 242, w: 82, h: 66, acento: "#fb7185" }
        ]
    },
    dojo: {
        titulo: "🥋 Patio del Dojo",
        bioma: "bosque",
        volverA: "bosque",
        objetivoTexto: "Practica el equilibrio y baila [2] o salta [6]",
        obstaculos: [{ x: 0, y: 0, w: CONFIG.ancho, h: 215 }],
        puertas: [{ nombre: "BOSQUE", destino: "bosque", x: 432, y: 242, w: 96, h: 66, acento: "#4ade80" }]
    },
    glaciar: {
        titulo: "🧊 Glaciar",
        bioma: "glaciar",
        volverA: "muelle",
        objetivoTexto: "Recoge cristales de hielo o dispara con [4]",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 435, y: 344, w: 90, h: 28 }
        ],
        puertas: [{ nombre: "MUELLE", destino: "muelle", x: 432, y: 242, w: 96, h: 66, acento: "#38bdf8" }]
    },
    volcan: {
        titulo: "🌋 Volcán",
        bioma: "volcan",
        volverA: "bosque",
        objetivoTexto: "Recoge gemas ígneas lejos del magma (+14 TC)",
        obstaculos: [
            { x: 0, y: 0, w: CONFIG.ancho, h: 215 },
            { x: 385, y: 356, w: 190, h: 30 }
        ],
        puertas: [
            { nombre: "BOSQUE", destino: "bosque", x: 110, y: 242, w: 82, h: 66, acento: "#4ade80" },
            { nombre: "FUERTE", destino: "fuerte", x: 768, y: 242, w: 82, h: 66, acento: "#f87171" }
        ]
    }
};

const expositoresTienda = [
    { x: 85, y: 118, color: "#fb7185", coste: 25, etiqueta: "Fresa 25 TC" },
    { x: 192, y: 118, color: "#4ade80", coste: 25, etiqueta: "Verde 25 TC" },
    { x: 299, y: 118, color: "#facc15", coste: 30, etiqueta: "Oro 30 TC" },
    { x: 565, y: 118, color: "#c084fc", coste: 40, etiqueta: "Lila 40 TC" },
    { x: 672, y: 118, color: "#fb923c", coste: 35, etiqueta: "Ámbar 35 TC" },
    { x: 779, y: 118, color: "#38bdf8", coste: 0, etiqueta: "Cian Gratis" }
];

const arbolesPlaza = [
    { x: 34, y: 234, s: 1.05 },
    { x: 926, y: 234, s: 1.05 }
];

const farolas = [
    { x: 205, y: 258 },
    { x: 755, y: 258 }
];

const bancos = [
    { x: 235, y: 404 },
    { x: 725, y: 404 }
];

const copos = Array.from({ length: CONFIG.maxCopos }, () => ({
    x: Math.random() * CONFIG.ancho,
    y: Math.random() * CONFIG.alto,
    r: 1.1 + Math.random() * 2.2,
    vy: 0.35 + Math.random() * 0.75,
    vx: (Math.random() - 0.5) * 0.45,
    fase: Math.random() * Math.PI * 2
}));

let loginOverlay = null;
let loginInputNombre = null;
let loginContadorTexto = null;
let colorSeleccionadoLogin = "#38bdf8";

function esAdministradorActual() {
    return Boolean(jugador.esAdmin) || jugador.rol === "admin" || jugador.rol === "moderador";
}

function obtenerTotalPersonasUsandoClubTux() {
    const desdeLista = Object.keys(otrosJugadores).length + (sesionIniciada ? 1 : 0);
    return Math.max(contadorConectadosSignalR, desdeLista);
}

function refrescarContadorLogin() {
    if (!loginContadorTexto) return;
    const total = obtenerTotalPersonasUsandoClubTux();
    loginContadorTexto.textContent = `Regístrate y únete a las ${total} personas que están usando ClubTux`;
}

function crearPantallaInicioSesion() {
    const padre = canvas.parentElement || document.body;
    if (getComputedStyle(padre).position === "static") {
        padre.style.position = "relative";
    }

    const overlay = document.createElement("div");
    overlay.id = "clubTuxLoginOverlay";
    overlay.style.cssText = [
        "position:absolute",
        "inset:0",
        "display:flex",
        "align-items:center",
        "justify-content:center",
        "background:rgba(4, 9, 18, 0.78)",
        "backdrop-filter:blur(6px)",
        "z-index:30",
        "font-family:Segoe UI, sans-serif"
    ].join(";");

    const tarjeta = document.createElement("div");
    tarjeta.style.cssText = [
        "width:min(430px, 90%)",
        "padding:24px 26px",
        "border-radius:14px",
        "background:linear-gradient(180deg, rgba(20, 35, 58, 0.96) 0%, rgba(8, 14, 26, 0.98) 100%)",
        "border:1.5px solid #38bdf8",
        "box-shadow:0 16px 40px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(186, 230, 253, 0.35)",
        "color:#f8fafc",
        "text-align:center"
    ].join(";");

    const insignia = document.createElement("div");
    insignia.textContent = "◆ CLUBTUX · OXYGEN SESSION";
    insignia.style.cssText = "font-size:11px;letter-spacing:1.2px;color:#7dd3fc;font-weight:700;margin-bottom:8px;";

    const titulo = document.createElement("h2");
    titulo.textContent = "Inicio de sesión";
    titulo.style.cssText = "margin:0 0 8px 0;font-size:22px;color:#ffffff;";

    const lema = document.createElement("p");
    lema.textContent = `Regístrate y únete a las ${obtenerTotalPersonasUsandoClubTux()} personas que están usando ClubTux`;
    lema.style.cssText = "margin:0 0 18px 0;font-size:13.5px;line-height:1.45;color:#bae6fd;";
    loginContadorTexto = lema;

    const label = document.createElement("label");
    label.textContent = "Nombre de pingüino";
    label.htmlFor = "loginNombreInput";
    label.style.cssText = "display:block;text-align:left;font-size:12px;color:#94a3b8;margin-bottom:6px;";

    const input = document.createElement("input");
    input.id = "loginNombreInput";
    input.type = "text";
    input.maxLength = 18;
    input.placeholder = "Escribe tu nombre...";
    input.style.cssText = [
        "width:100%",
        "box-sizing:border-box",
        "padding:10px 12px",
        "border-radius:8px",
        "border:1px solid rgba(56, 189, 248, 0.5)",
        "background:#070d19",
        "color:#ffffff",
        "font-size:14px",
        "outline:none",
        "margin-bottom:14px"
    ].join(";");
    loginInputNombre = input;

    const filaColores = document.createElement("div");
    filaColores.style.cssText = "display:flex;justify-content:center;gap:10px;margin-bottom:18px;";

    [
        { color: "#38bdf8", nombre: "Cian" },
        { color: "#fb7185", nombre: "Fresa" },
        { color: "#4ade80", nombre: "Verde" },
        { color: "#c084fc", nombre: "Lila" },
        { color: "#fbbf24", nombre: "Ámbar" }
    ].forEach(op => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.title = op.nombre;
        dot.style.cssText = [
            "width:26px",
            "height:26px",
            "border-radius:999px",
            `background:${op.color}`,
            `border:${op.color === colorSeleccionadoLogin ? "2.5px solid #ffffff" : "1.5px solid rgba(255,255,255,0.25)"}`,
            "cursor:pointer"
        ].join(";");
        dot.addEventListener("click", () => {
            colorSeleccionadoLogin = op.color;
            Array.from(filaColores.children).forEach(btn => {
                btn.style.border = btn === dot ? "2.5px solid #ffffff" : "1.5px solid rgba(255,255,255,0.25)";
            });
        });
        filaColores.appendChild(dot);
    });

    const btnEntrar = document.createElement("button");
    btnEntrar.type = "button";
    btnEntrar.textContent = "Entrar a ClubTux";
    btnEntrar.style.cssText = [
        "width:100%",
        "padding:11px 16px",
        "border-radius:9px",
        "border:1px solid #7dd3fc",
        "background:linear-gradient(180deg, #0284c7 0%, #0369a1 100%)",
        "color:#ffffff",
        "font-weight:700",
        "font-size:14px",
        "cursor:pointer"
    ].join(";");

    const confirmarInicioSesion = () => {
        const escrito = (input.value || "").trim().replace(/\s+/g, " ");
        const limpio = aplicarFiltroPalabras(escrito) || "Pingüino";

        if (moderacion.baneados.has(normalizarFiltro(limpio))) {
            lema.textContent = "⛔ Este nombre está restringido por moderación en esta sesión.";
            lema.style.color = "#fda4af";
            return;
        }

        jugador.nombre = limpio;
        jugador.color = colorSeleccionadoLogin;
        jugador.mascotaPos.x = jugador.x - 36;
        jugador.mascotaPos.y = jugador.y + 12;
        sesionIniciada = true;
        overlay.style.display = "none";
        canvas.focus({ preventScroll: true });
        refrescarContadorLogin();

        emitirDestellos(jugador.x, jugador.y, [jugador.color, "#ffffff", "#fbbf24"], 16);
        mostrarMensajeJugador(`¡Hola, ${jugador.nombre}!`, 190, true);

        if (typeof connection !== "undefined" && connection && connection.state === signalR.HubConnectionState.Connected) {
            connection.invoke("NotificarConexion", jugador.nombre, true).catch(() => { });
        }
    };

    btnEntrar.addEventListener("click", confirmarInicioSesion);
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") confirmarInicioSesion();
    });

    tarjeta.appendChild(insignia);
    tarjeta.appendChild(titulo);
    tarjeta.appendChild(lema);
    tarjeta.appendChild(label);
    tarjeta.appendChild(input);
    tarjeta.appendChild(filaColores);
    tarjeta.appendChild(btnEntrar);
    overlay.appendChild(tarjeta);
    padre.appendChild(overlay);
    loginOverlay = overlay;
}

function trazarRectanguloRedondeado(x, y, w, h, r) {
    const radio = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + radio, y);
    ctx.arcTo(x + w, y, x + w, y + h, radio);
    ctx.arcTo(x + w, y + h, x, y + h, radio);
    ctx.arcTo(x, y + h, x, y, radio);
    ctx.arcTo(x, y, x + w, y, radio);
    ctx.closePath();
}

function obtenerEscalaPorProfundidad(y) {
    return 0.90 + ((y - CONFIG.limiteSueloY) / (CONFIG.alto - CONFIG.limiteSueloY)) * 0.30;
}

function registrarEnHistorial(autor, texto, esSistema = false) {
    historialChat.push({
        autor: aplicarFiltroPalabras(autor),
        texto: esSistema ? texto : aplicarFiltroPalabras(texto),
        esSistema,
        hora: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    });
    if (historialChat.length > 5) {
        historialChat.shift();
    }
}

function crearParticula(opts) {
    if (particulas.length >= CONFIG.maxParticulas) {
        particulas.shift();
    }
    particulas.push({
        x: opts.x,
        y: opts.y,
        vx: opts.vx || 0,
        vy: opts.vy || -1,
        grav: opts.grav !== undefined ? opts.grav : 0.04,
        tam: opts.tam || 4,
        color: opts.color || "#ffffff",
        simbolo: opts.simbolo || null,
        vida: 1.0,
        decaimiento: opts.decaimiento || 0.025
    });
}

function emitirDestellos(x, y, colores = ["#fbbf24", "#38bdf8", "#4ade80", "#fb7185"], cantidad = 14) {
    for (let i = 0; i < cantidad; i++) {
        const ang = (Math.PI * 2 * i) / cantidad + (Math.random() - 0.5) * 0.4;
        const vel = 1.2 + Math.random() * 2.2;
        crearParticula({
            x,
            y: y - 10,
            vx: Math.cos(ang) * vel,
            vy: Math.sin(ang) * vel - 1.2,
            grav: 0.05,
            tam: 3.5 + Math.random() * 2.5,
            color: colores[i % colores.length],
            decaimiento: 0.028
        });
    }
}

function emitirNotaMusical(x, y) {
    const notas = ["♪", "♫"];
    const colores = ["#38bdf8", "#fbbf24", "#c084fc", "#4ade80"];
    crearParticula({
        x: x + (Math.random() - 0.5) * 26,
        y: y - 24,
        vx: (Math.random() - 0.5) * 0.8,
        vy: -1.15 - Math.random() * 0.5,
        grav: -0.004,
        tam: 15,
        color: colores[Math.floor(Math.random() * colores.length)],
        simbolo: notas[Math.floor(Math.random() * notas.length)],
        decaimiento: 0.016
    });
}

function actualizarMonedas(cambio) {
    if (jugador.monedas + cambio < 0) {
        mostrarMensajeJugador("¡No tienes suficientes TuxCoins!", 180, false);
        return false;
    }
    jugador.monedas += cambio;
    const display = document.getElementById("coinsDisplay");
    if (display) {
        display.textContent = `🪙 ${jugador.monedas} TC`;
    }
    if (cambio > 0) {
        emitirDestellos(jugador.x, jugador.y, ["#fbbf24", "#fef08a", "#38bdf8"], 12);
    }
    return true;
}

function mostrarMensajeJugador(texto, duracion = CONFIG.duracionMensajeFrames, anotar = true) {
    const filtrado = aplicarFiltroPalabras(texto);
    jugador.mensaje = filtrado;
    jugador.tiempoMensaje = duracion;
    if (anotar && filtrado) {
        registrarEnHistorial(jugador.nombre, filtrado, false);
    }
}

function hablarDependiente(texto) {
    const filtrado = aplicarFiltroPalabras(texto);
    dependienteTienda.mensaje = filtrado;
    dependienteTienda.tiempoMensaje = 220;
    registrarEnHistorial(dependienteTienda.nombre, filtrado, false);
}

function enviarMensajeRed(texto) {
    const filtrado = aplicarFiltroPalabras(texto);
    if (typeof connection !== "undefined" && connection && connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke("EnviarMensaje", jugador.nombre, filtrado, jugador.color).catch(() => { });
    }
}

function buscarJugadorPorNombre(objetivoNombre) {
    const clave = normalizarFiltro(objetivoNombre.trim());
    if (!clave) return null;

    if (normalizarFiltro(jugador.nombre) === clave) {
        return { id: "propio", entidad: jugador, esPropio: true };
    }

    for (const [id, ent] of Object.entries(otrosJugadores)) {
        if (normalizarFiltro(ent.nombre || "") === clave) {
            return { id, entidad: ent, esPropio: false };
        }
    }
    return null;
}

window.banearUsuarioAdmin = function (objetivoNombre) {
    if (!esAdministradorActual()) {
        mostrarMensajeJugador("⛔ Solo los administradores pueden usar banear.", 180, false);
        registrarEnHistorial("Moderación", "Acceso denegado: banear es exclusivo de admins.", true);
        return false;
    }
    const limpio = (objetivoNombre || "").trim();
    if (!limpio) {
        mostrarMensajeJugador("Uso: !ban <nombre>", 160, false);
        return false;
    }
    const clave = normalizarFiltro(limpio);
    moderacion.baneados.add(clave);

    const hallado = buscarJugadorPorNombre(limpio);
    if (hallado && !hallado.esPropio) {
        delete otrosJugadores[hallado.id];
        refrescarContadorLogin();
    }

    const aviso = `🔨 Admin ${jugador.nombre} baneó a ${limpio}.`;
    registrarEnHistorial("Moderación", aviso, true);
    mostrarMensajeJugador(`🔨 Baneado: ${limpio}`, 180, false);

    if (typeof connection !== "undefined" && connection && connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke("BanearUsuario", limpio).catch(() => { });
    }
    return true;
};

window.desbanearUsuarioAdmin = function (objetivoNombre) {
    if (!esAdministradorActual()) {
        mostrarMensajeJugador("⛔ Solo los administradores pueden desbanear.", 180, false);
        return false;
    }
    const limpio = (objetivoNombre || "").trim();
    if (!limpio) return false;
    moderacion.baneados.delete(normalizarFiltro(limpio));
    registrarEnHistorial("Moderación", `✅ Admin ${jugador.nombre} desbaneó a ${limpio}.`, true);
    mostrarMensajeJugador(`✅ Desbaneado: ${limpio}`, 160, false);
    return true;
};

function procesarComandoModeracion(texto) {
    const partes = texto.trim().split(/\s+/);
    const cmd = partes[0].toLowerCase();
    const arg1 = partes[1] || "";

    if (!["!ban", "!unban", "!mute", "!kick", "!admin"].includes(cmd)) {
        return false;
    }

    if (cmd === "!admin") {
        if (arg1 === "oxygen-dev") {
            jugador.esAdmin = true;
            jugador.rol = "admin";
            mostrarMensajeJugador("🛡️ Modo administrador activado", 180, false);
            registrarEnHistorial("Moderación", `${jugador.nombre} ahora tiene rol admin.`, true);
        } else {
            mostrarMensajeJugador("⛔ Solo los admins pueden gestionar permisos.", 160, false);
        }
        return true;
    }

    if (!esAdministradorActual()) {
        mostrarMensajeJugador("⛔ Acción reservada solo para administradores.", 180, false);
        registrarEnHistorial("Moderación", `Intento bloqueado (${cmd}): solo admins.`, true);
        return true;
    }

    if (cmd === "!ban") {
        window.banearUsuarioAdmin(arg1);
    } else if (cmd === "!unban") {
        window.desbanearUsuarioAdmin(arg1);
    } else if (cmd === "!mute") {
        if (!arg1) {
            mostrarMensajeJugador("Uso: !mute <nombre>", 150, false);
        } else {
            moderacion.muteadosHasta[normalizarFiltro(arg1)] = Date.now() + 120000;
            registrarEnHistorial("Moderación", `🔇 ${arg1} muteado 2 min por ${jugador.nombre}.`, true);
            mostrarMensajeJugador(`🔇 Muteado: ${arg1}`, 160, false);
        }
    } else if (cmd === "!kick") {
        const hallado = buscarJugadorPorNombre(arg1);
        if (hallado && !hallado.esPropio) {
            delete otrosJugadores[hallado.id];
            refrescarContadorLogin();
            registrarEnHistorial("Moderación", `👢 ${arg1} expulsado por ${jugador.nombre}.`, true);
            mostrarMensajeJugador(`👢 Expulsado: ${arg1}`, 160, false);
        } else {
            mostrarMensajeJugador("Usuario no encontrado o no expulsable", 150, false);
        }
    }
    return true;
}

function colisiona(nx, ny) {
    const obs = SALAS[salaActual]?.obstaculos || [];
    return obs.some(o => nx > o.x && nx < o.x + o.w && ny > o.y && ny < o.y + o.h);
}

function encontrarSpawnLibre(preferX, preferY) {
    const candidatos = [
        [preferX, preferY],
        [480, 392],
        [310, 398],
        [650, 398],
        [200, 412],
        [760, 412],
        [480, 430]
    ];
    for (const [cx, cy] of candidatos) {
        const x = Math.max(36, Math.min(CONFIG.ancho - 36, cx));
        const y = Math.max(262, Math.min(CONFIG.alto - 40, cy));
        if (!colisiona(x, y)) {
            return { x, y };
        }
    }
    return { x: 480, y: 420 };
}

function generarColeccionableParaSala() {
    if (SALAS_INTERIORES.has(salaActual)) return;
    if (coleccionables.length >= CONFIG.cupoObjetosSala) return;

    let item = null;
    for (let intento = 0; intento < 18; intento++) {
        const cx = 80 + Math.random() * (CONFIG.ancho - 160);
        const cy = CONFIG.limiteSueloY + 26 + Math.random() * (CONFIG.alto - CONFIG.limiteSueloY - 75);
        if (colisiona(cx, cy)) continue;

        if (salaActual === "bosque" || salaActual === "dojo") {
            const esSeta = Math.random() < 0.55;
            item = {
                x: cx, y: cy,
                tipo: esSeta ? "seta" : "baya",
                emoji: esSeta ? "🍄" : "🍓",
                valor: salaActual === "dojo" ? 9 : 8,
                color: esSeta ? "#fb7185" : "#4ade80",
                fase: Math.random() * Math.PI * 2
            };
        } else if (["glaciar", "muelle", "playa", "faro", "iceberg", "patinaje"].includes(salaActual)) {
            item = {
                x: cx, y: cy,
                tipo: "cristal",
                emoji: (salaActual === "playa" || salaActual === "muelle") ? "🐚" : "🧊",
                valor: salaActual === "iceberg" ? 12 : 10,
                color: "#38bdf8",
                fase: Math.random() * Math.PI * 2
            };
        } else if (salaActual === "volcan" || salaActual === "mina") {
            if (salaActual === "volcan" && Math.hypot(cx - 480, cy - 368) < 98) continue;
            item = {
                x: cx, y: cy,
                tipo: "gema",
                emoji: "💎",
                valor: 14,
                color: "#fb923c",
                fase: Math.random() * Math.PI * 2
            };
        } else {
            item = {
                x: cx, y: cy,
                tipo: "moneda",
                emoji: "🪙",
                valor: 6,
                color: "#fbbf24",
                fase: Math.random() * Math.PI * 2
            };
        }
        break;
    }

    if (item) {
        coleccionables.push(item);
    }
}

function poblarObjetosIniciales() {
    coleccionables.length = 0;
    if (SALAS_INTERIORES.has(salaActual)) return;
    for (let i = 0; i < CONFIG.cupoObjetosSala; i++) {
        generarColeccionableParaSala();
    }
}

function recogerColeccionable(idx) {
    const item = coleccionables[idx];
    if (!item) return;
    coleccionables.splice(idx, 1);
    jugador.recolectados++;
    jugador.racha++;
    const bonusRacha = (jugador.racha % 5 === 0) ? 5 : 0;
    const bonusMascota = jugador.mascotaActual ? (jugador.mascotaActual.bonusTc || 0) : 0;
    const totalGanado = item.valor + bonusRacha + bonusMascota;
    actualizarMonedas(totalGanado);
    emitirDestellos(item.x, item.y, [item.color, "#fef08a", "#ffffff"], 12);

    if (bonusRacha > 0) {
        mostrarMensajeJugador(`${item.emoji} ¡Racha x${jugador.racha}! (+${totalGanado} TC)`, 170, false);
    } else {
        mostrarMensajeJugador(`${item.emoji} ¡Recogido! (+${totalGanado} TC)`, 140, false);
    }
}

function actualizarColeccionables() {
    if (SALAS_INTERIORES.has(salaActual)) return;
    for (let i = coleccionables.length - 1; i >= 0; i--) {
        const c = coleccionables[i];
        c.fase += 0.05;
        if (Math.hypot(jugador.x - c.x, jugador.y - c.y) < 30) {
            recogerColeccionable(i);
        }
    }
}

setInterval(() => {
    if (!sesionIniciada) return;
    if (SALAS_INTERIORES.has(salaActual)) return;
    if (coleccionables.length < CONFIG.cupoObjetosSala) {
        generarColeccionableParaSala();
    }
}, CONFIG.intervaloRegeneracionMs);

function dibujarColeccionables() {
    if (coleccionables.length === 0) return;
    ctx.save();
    coleccionables.forEach(c => {
        const flotar = Math.sin(c.fase) * 3;
        ctx.fillStyle = "rgba(2, 6, 23, 0.35)";
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 8, 11, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "18px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(c.emoji, c.x, c.y + flotar);
    });
    ctx.restore();
}

function actualizarInterfazSala() {
    const btnSala = document.getElementById("btnSalaActual");
    const shopPanel = document.getElementById("shopPanel");
    const cafePanel = document.getElementById("cafePanel");
    const infoSala = SALAS[salaActual];

    if (btnSala) {
        btnSala.textContent = infoSala ? infoSala.titulo : "🏔️ Plaza";
    }
    if (shopPanel) {
        shopPanel.style.display = (salaActual === "tienda") ? "flex" : "none";
    }
    if (cafePanel) {
        cafePanel.style.display = (salaActual === "cafeteria") ? "flex" : "none";
    }
}

function limpiarEstadoMovimiento(x, y) {
    jugador.x = x;
    jugador.y = y;
    jugador.vx = 0;
    jugador.vy = 0;
    jugador.destinoX = x;
    jugador.destinoY = y;
    jugador.accion = ESTADO_JUGADOR.QUIETO;
    jugador.tiempoSaludo = 0;
    jugador.tiempoSalto = 0;
    jugador.tiempoPesca = 0;
    jugador.puertaPendiente = null;
    jugador.mascotaPos.x = x - 34;
    jugador.mascotaPos.y = y + 12;
    marcadorDestino = null;
}

window.cambiarSala = function (nuevaSala) {
    if (!SALAS[nuevaSala]) return;
    const ahora = Date.now();
    if (ahora < bloqueoPuertaHasta && salaActual !== nuevaSala) {
        return;
    }

    const salaAnterior = salaActual;
    minijuego.activo = false;
    minijuego.tipo = null;
    minijuego.objetivos = [];

    Object.keys(teclasPulsadas).forEach(k => delete teclasPulsadas[k]);

    bloqueoPuertaHasta = ahora + 650;
    salaActual = nuevaSala;
    huellas.length = 0;
    bolasNieve.length = 0;
    particulas.length = 0;

    let prefX = 480;
    let prefY = 392;
    if (nuevaSala === "tienda" || nuevaSala === "pufs") {
        prefX = 480;
        prefY = 398;
    } else if (nuevaSala === "plaza" && salaAnterior === "cafeteria") {
        prefX = 430;
        prefY = 392;
    } else if (nuevaSala === "plaza" && salaAnterior === "tienda") {
        prefX = 128;
        prefY = 392;
    } else if (nuevaSala === "plaza" && salaAnterior === "pufs") {
        prefX = 278;
        prefY = 392;
    }

    const spawn = encontrarSpawnLibre(prefX, prefY);
    limpiarEstadoMovimiento(spawn.x, spawn.y);

    if (nuevaSala === "tienda") {
        hablarDependiente("¡Bienvenido a la tienda! Haz clic en PLAZA o pulsa Esc para salir.");
    }

    poblarObjetosIniciales();
    actualizarInterfazSala();
    emitirDestellos(jugador.x, jugador.y, ["#38bdf8", "#e2e8f0", "#fbbf24"], 10);
    mostrarMensajeJugador(`Entraste a ${SALAS[nuevaSala].titulo}`, 170, true);
};

window.comprarColor = function (nuevoColor, coste) {
    if (coste > 0 && jugador.color !== nuevoColor) {
        if (!actualizarMonedas(-coste)) return;
    }
    jugador.color = nuevoColor;
    emitirDestellos(jugador.x, jugador.y, [nuevoColor, "#ffffff", "#fbbf24"], 16);
    mostrarMensajeJugador(
        coste > 0 ? `¡Bufanda equipada por ${coste} TC!` : "Bufanda Cian equipada",
        180,
        true
    );
    if (salaActual === "tienda") {
        hablarDependiente("¡Te queda genial! ¿Quieres pasar al vestidor?");
    }
};

window.equiparPuf = function (pufObj) {
    if (!pufObj) return;
    if (pufObj.coste > 0 && jugador.pufActual?.id !== pufObj.id) {
        if (!actualizarMonedas(-pufObj.coste)) return;
    }
    jugador.pufActual = { ...pufObj };
    jugador.pufDesplegado = true;
    emitirDestellos(jugador.x, jugador.y, [pufObj.color, "#ffffff", "#fbbf24"], 14);
    mostrarMensajeJugador(`🛋️ ${pufObj.nombre} listo`, 170, true);
};

window.alternarPuf = function () {
    if (!sesionIniciada) return;
    jugador.pufDesplegado = !jugador.pufDesplegado;
    emitirDestellos(jugador.x, jugador.y, [jugador.pufActual.color, "#ffffff"], 8);
    mostrarMensajeJugador(
        jugador.pufDesplegado ? `🛋️ Sacaste tu ${jugador.pufActual.nombre}` : "🎒 Guardaste tu puf",
        140,
        false
    );
};

window.equiparMascota = function (mascotaObj) {
    if (!mascotaObj) return;
    if (mascotaObj.coste > 0 && jugador.mascotaActual?.id !== mascotaObj.id) {
        if (!actualizarMonedas(-mascotaObj.coste)) return;
    }
    jugador.mascotaActual = { ...mascotaObj };
    jugador.mascotaPos.x = jugador.x - 32;
    jugador.mascotaPos.y = jugador.y + 10;
    emitirDestellos(jugador.mascotaPos.x, jugador.mascotaPos.y, [mascotaObj.color, "#ffffff", "#fbbf24"], 14);
    mostrarMensajeJugador(`${mascotaObj.emoji} ${mascotaObj.nombre} te acompaña (+${mascotaObj.bonusTc} TC)`, 180, true);
};

function usarVestidorTienda() {
    emitirDestellos(jugador.x, jugador.y, [jugador.color, "#ffffff", "#38bdf8"], 12);
    mostrarMensajeJugador("🪞 Probándote el conjunto en el vestidor...", 170, false);
    hablarDependiente("¡Ese estilo encaja de maravilla!");
}

window.pedirCafe = function (nombreProducto, coste, emoji) {
    if (coste > 0 && !actualizarMonedas(-coste)) return;
    emitirDestellos(jugador.x, jugador.y, ["#fbbf24", "#fb7185", "#fef08a"], 10);
    mostrarMensajeJugador(`${emoji} ¡Disfrutando ${nombreProducto}!`, 210, true);
    enviarMensajeRed(`${emoji} Tomando ${nombreProducto}`);
};

const btnToggleTienda = document.getElementById("btnToggleTienda");
if (btnToggleTienda) {
    btnToggleTienda.addEventListener("click", () => {
        if (salaActual !== "tienda") {
            window.cambiarSala("tienda");
        } else {
            const panel = document.getElementById("shopPanel");
            if (panel) {
                panel.style.display = (panel.style.display === "flex") ? "none" : "flex";
            }
        }
    });
}

const btnSalaActual = document.getElementById("btnSalaActual");
if (btnSalaActual) {
    btnSalaActual.addEventListener("click", () => {
        const ordenSalas = [
            "plaza", "pufs", "centro", "disco", "pizzeria", "muelle", "playa", "faro",
            "cabana", "mina", "fuerte", "esqui", "patinaje", "iceberg",
            "bosque", "dojo", "glaciar", "volcan", "tienda", "cafeteria"
        ];
        const idx = ordenSalas.indexOf(salaActual);
        const siguiente = ordenSalas[(idx + 1) % ordenSalas.length];
        window.cambiarSala(siguiente);
    });
}

function iniciarMinijuegoPesca() {
    if (!sesionIniciada || minijuego.activo) return;
    const ahora = Date.now();
    if (ahora - jugador.ultimoBono < CONFIG.cooldownBonoMs) {
        mostrarMensajeJugador("Espera un momento para volver a pescar", 120, false);
        return;
    }
    jugador.ultimoBono = ahora;
    minijuego.activo = true;
    minijuego.tipo = "pesca";
    minijuego.progreso = 0.08;
    minijuego.direccion = 1;
    minijuego.objetivoMin = 0.36;
    minijuego.objetivoMax = 0.64;
    minijuego.rondasRestantes = 3;
    minijuego.recompensaAcumulada = 0;
    minijuego.objetivos = [];
    minijuego.framesRestantes = 0;
    jugador.accion = ESTADO_JUGADOR.PESCANDO;
    mostrarMensajeJugador("🎣 ¡Pulsa ESPACIO o CLIC en la zona verde!", 180, false);
}

function iniciarMinijuegoDiana() {
    if (!sesionIniciada || minijuego.activo) return;
    if (SALAS_INTERIORES.has(salaActual)) {
        mostrarMensajeJugador("Sal a una zona exterior para jugar a la diana", 150, false);
        return;
    }
    const ahora = Date.now();
    if (ahora - jugador.ultimoBono < CONFIG.cooldownBonoMs) {
        mostrarMensajeJugador("Espera un momento para iniciar otra ronda", 120, false);
        return;
    }
    jugador.ultimoBono = ahora;
    minijuego.activo = true;
    minijuego.tipo = "diana";
    minijuego.framesRestantes = 360;
    minijuego.recompensaAcumulada = 0;
    minijuego.objetivos = Array.from({ length: 4 }, (_, idx) => ({
        x: 160 + idx * 180 + (Math.random() - 0.5) * 50,
        y: CONFIG.limiteSueloY + 55 + Math.random() * 170,
        radio: 22,
        acertado: false
    }));
    mostrarMensajeJugador("🎯 ¡Haz CLIC en las dianas antes de que acabe el tiempo!", 180, false);
}

function iniciarMinijuegoCafeteria() {
    if (!sesionIniciada || minijuego.activo) return;
    if (salaActual !== "cafeteria" && salaActual !== "pizzeria") {
        mostrarMensajeJugador("Entra a la Cafetería o Pizzería para preparar pedidos", 150, false);
        return;
    }
    const ahora = Date.now();
    if (ahora - jugador.ultimoBono < CONFIG.cooldownBonoMs) {
        mostrarMensajeJugador("Espera un momento para otra ronda", 120, false);
        return;
    }
    jugador.ultimoBono = ahora;
    minijuego.activo = true;
    minijuego.tipo = "cafeteria";
    minijuego.framesRestantes = 420;
    minijuego.recompensaAcumulada = 0;

    const carta = salaActual === "pizzeria"
        ? [
            { tecla: "1", emoji: "🍕", nombre: "Clásica", tc: 7 },
            { tecla: "2", emoji: "🧀", nombre: "Cuatro Quesos", tc: 9 },
            { tecla: "3", emoji: "🍓", nombre: "Dulce", tc: 10 }
        ]
        : [
            { tecla: "1", emoji: "☕", nombre: "Exprés", tc: 6 },
            { tecla: "2", emoji: "🍫", nombre: "Chocolate", tc: 8 },
            { tecla: "3", emoji: "🍓", nombre: "Tarta", tc: 10 }
        ];

    minijuego.objetivos = Array.from({ length: 4 }, (_, i) => {
        const item = carta[Math.floor(Math.random() * carta.length)];
        return { ...item, x: 240 + i * 160, y: 205, w: 120, h: 54, acertado: false };
    });

    mostrarMensajeJugador("🍽️ ¡Pulsa [1], [2], [3] o haz CLIC en los pedidos!", 180, false);
}

function finalizarCafeteria() {
    const total = minijuego.recompensaAcumulada;
    minijuego.activo = false;
    minijuego.tipo = null;
    minijuego.objetivos = [];
    jugador.accion = ESTADO_JUGADOR.QUIETO;
    if (total > 0) {
        actualizarMonedas(total);
        mostrarMensajeJugador(`🍽️ ¡Pedidos listos! +${total} TC`, 200, true);
        enviarMensajeRed(`🍽️ Ganó ${total} TC sirviendo pedidos`);
    } else {
        mostrarMensajeJugador("Ronda terminada", 150, false);
    }
}

function procesarPedidoCafeteria(pedido) {
    if (!pedido || pedido.acertado) return;
    pedido.acertado = true;
    minijuego.recompensaAcumulada += pedido.tc;
    emitirDestellos(pedido.x + pedido.w / 2, pedido.y + pedido.h / 2, ["#fbbf24", "#4ade80", "#ffffff"], 12);
    mostrarMensajeJugador(`${pedido.emoji} ${pedido.nombre} (+${pedido.tc} TC)`, 95, false);

    if (minijuego.objetivos.every(o => o.acertado)) {
        minijuego.recompensaAcumulada += 8;
        finalizarCafeteria();
    }
}

function resolverPesca() {
    const acierto = minijuego.progreso >= minijuego.objetivoMin && minijuego.progreso <= minijuego.objetivoMax;
    if (acierto) {
        const ganado = 10;
        minijuego.recompensaAcumulada += ganado;
        jugador.peces++;
        emitirDestellos(jugador.x, jugador.y, ["#4ade80", "#fbbf24", "#ffffff"], 14);
        mostrarMensajeJugador(`🐟 ¡Pez capturado! (+${ganado} TC)`, 120, false);
    } else {
        mostrarMensajeJugador("❌ Se escapó este tiro", 110, false);
    }

    minijuego.rondasRestantes--;
    if (minijuego.rondasRestantes <= 0) {
        const total = minijuego.recompensaAcumulada;
        minijuego.activo = false;
        minijuego.tipo = null;
        jugador.accion = ESTADO_JUGADOR.QUIETO;
        if (total > 0) {
            actualizarMonedas(total);
            mostrarMensajeJugador(`🏆 Pesca completada: +${total} TC`, 200, true);
            enviarMensajeRed(`🎣 Ganó ${total} TC pescando`);
        } else {
            mostrarMensajeJugador("Pesca terminada sin botín", 160, false);
        }
    } else {
        minijuego.progreso = 0.08;
        minijuego.direccion = 1;
    }
}

function finalizarDiana() {
    const total = minijuego.recompensaAcumulada;
    minijuego.activo = false;
    minijuego.tipo = null;
    minijuego.objetivos = [];
    if (total > 0) {
        actualizarMonedas(total);
        mostrarMensajeJugador(`🎯 Diana terminada: +${total} TC`, 200, true);
        enviarMensajeRed(`🎯 Ganó ${total} TC en la diana`);
    } else {
        mostrarMensajeJugador("Tiempo agotado sin aciertos", 150, false);
    }
}

function resolverClicMinijuego(clickX, clickY) {
    if (!minijuego.activo) return false;

    if (minijuego.tipo === "pesca") {
        resolverPesca();
        return true;
    }

    if (minijuego.tipo === "diana") {
        for (const obj of minijuego.objetivos) {
            if (!obj.acertado && Math.hypot(clickX - obj.x, clickY - obj.y) <= obj.radio + 6) {
                obj.acertado = true;
                minijuego.recompensaAcumulada += 8;
                jugador.racha++;
                emitirDestellos(obj.x, obj.y, ["#fb7185", "#fbbf24", "#ffffff"], 12);
                mostrarMensajeJugador("🎯 ¡Acierto! (+8 TC)", 95, false);
                break;
            }
        }
        if (minijuego.objetivos.every(o => o.acertado)) {
            minijuego.recompensaAcumulada += 10;
            finalizarDiana();
        }
        return true;
    }

    if (minijuego.tipo === "cafeteria") {
        for (const ped of minijuego.objetivos) {
            if (!ped.acertado &&
                clickX >= ped.x && clickX <= ped.x + ped.w &&
                clickY >= ped.y && clickY <= ped.y + ped.h) {
                procesarPedidoCafeteria(ped);
                break;
            }
        }
        return true;
    }

    return false;
}

function actualizarMinijuego() {
    if (!minijuego.activo) return;

    if (minijuego.tipo === "pesca") {
        minijuego.progreso += minijuego.direccion * 0.018;
        if (minijuego.progreso >= 1) {
            minijuego.progreso = 1;
            minijuego.direccion = -1;
        } else if (minijuego.progreso <= 0) {
            minijuego.progreso = 0;
            minijuego.direccion = 1;
        }
    } else if (minijuego.tipo === "diana" || minijuego.tipo === "cafeteria") {
        minijuego.framesRestantes--;
        if (minijuego.framesRestantes <= 0) {
            if (minijuego.tipo === "cafeteria") finalizarCafeteria();
            else finalizarDiana();
        }
    }
}

function dibujarMinijuego() {
    if (!minijuego.activo) return;

    ctx.save();
    if (minijuego.tipo === "pesca") {
        const w = 340;
        const h = 92;
        const x = (CONFIG.ancho - w) / 2;
        const y = 76;

        trazarRectanguloRedondeado(x, y, w, h, 10);
        ctx.fillStyle = "rgba(8, 15, 28, 0.92)";
        ctx.fill();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 13px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(`🎣 PESCA · Intentos restantes: ${minijuego.rondasRestantes}`, CONFIG.ancho / 2, y + 22);

        const barraX = x + 26;
        const barraY = y + 38;
        const barraW = w - 52;
        const barraH = 18;

        trazarRectanguloRedondeado(barraX, barraY, barraW, barraH, 6);
        ctx.fillStyle = "#1e293b";
        ctx.fill();

        const zonaX = barraX + barraW * minijuego.objetivoMin;
        const zonaW = barraW * (minijuego.objetivoMax - minijuego.objetivoMin);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(zonaX, barraY, zonaW, barraH);

        const agujaX = barraX + barraW * minijuego.progreso;
        ctx.fillStyle = "#facc15";
        ctx.fillRect(agujaX - 3, barraY - 4, 6, barraH + 8);

        ctx.fillStyle = "#bae6fd";
        ctx.font = "11px Segoe UI";
        ctx.fillText("Pulsa ESPACIO o haz CLIC cuando la barra amarilla pase por el verde", CONFIG.ancho / 2, y + 76);
    } else if (minijuego.tipo === "diana") {
        const segundos = Math.max(1, Math.ceil(minijuego.framesRestantes / 60));
        ctx.fillStyle = "rgba(8, 15, 28, 0.9)";
        trazarRectanguloRedondeado(CONFIG.ancho / 2 - 150, 74, 300, 34, 8);
        ctx.fill();
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 12px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(`🎯 DIANA · Tiempo: ${segundos}s · Botín: ${minijuego.recompensaAcumulada} TC`, CONFIG.ancho / 2, 95);

        minijuego.objetivos.forEach(obj => {
            if (obj.acertado) return;
            ctx.beginPath();
            ctx.arc(obj.x, obj.y, obj.radio, 0, Math.PI * 2);
            ctx.fillStyle = "#ef4444";
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = "#ffffff";
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(obj.x, obj.y, obj.radio * 0.45, 0, Math.PI * 2);
            ctx.fillStyle = "#facc15";
            ctx.fill();
        });
    } else if (minijuego.tipo === "cafeteria") {
        const segundos = Math.max(1, Math.ceil(minijuego.framesRestantes / 60));
        trazarRectanguloRedondeado(CONFIG.ancho / 2 - 175, 74, 350, 34, 8);
        ctx.fillStyle = "rgba(28, 25, 23, 0.94)";
        ctx.fill();
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 12px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(`🍽️ PEDIDOS · Tiempo: ${segundos}s · Caja: ${minijuego.recompensaAcumulada} TC`, CONFIG.ancho / 2, 95);

        minijuego.objetivos.forEach(ped => {
            if (ped.acertado) return;
            trazarRectanguloRedondeado(ped.x, ped.y, ped.w, ped.h, 8);
            ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
            ctx.fill();
            ctx.strokeStyle = "#fbbf24";
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.fillStyle = "#f8fafc";
            ctx.font = "bold 13px Segoe UI";
            ctx.fillText(`${ped.emoji} ${ped.nombre}`, ped.x + ped.w / 2, ped.y + 23);

            ctx.fillStyle = "#7dd3fc";
            ctx.font = "11px Segoe UI";
            ctx.fillText(`[${ped.tecla}] · +${ped.tc} TC`, ped.x + ped.w / 2, ped.y + 42);
        });
    }
    ctx.restore();
}

function ejecutarPesca() {
    if (salaActual === "cafeteria" || salaActual === "pizzeria") {
        iniciarMinijuegoCafeteria();
    } else {
        iniciarMinijuegoPesca();
    }
}

function ejecutarSalto() {
    if (!sesionIniciada) return;
    if ((jugador.tiempoSalto || 0) > 0) return;
    jugador.accion = ESTADO_JUGADOR.SALTANDO;
    jugador.tiempoSalto = 28;
    emitirDestellos(jugador.x, jugador.y + 16, ["#38bdf8", "#ffffff"], 8);
    mostrarMensajeJugador("🦘 ¡Salto!", 85, false);
}

function agregarHuella(x, y, lado, escala) {
    huellas.push({
        x: x + lado * 7.5 * escala,
        y: y + 24 * escala,
        escala,
        vida: 1.0,
        esHielo: ["glaciar", "muelle", "patinaje", "iceberg"].includes(salaActual)
    });
    if (huellas.length > CONFIG.maxHuellas) {
        huellas.shift();
    }
}

function lanzarBolaNieve(objetivoX, objetivoY) {
    if (!sesionIniciada) return;
    if (SALAS_INTERIORES.has(salaActual)) return;
    if (bolasNieve.length >= CONFIG.maxBolasNieve) {
        bolasNieve.shift();
    }

    const dx = objetivoX - jugador.x;
    if (Math.abs(dx) > 2) {
        jugador.mirando = dx >= 0 ? 1 : -1;
    }

    jugador.accion = ESTADO_JUGADOR.SALUDANDO;
    jugador.tiempoSaludo = 24;

    const esAscua = salaActual === "volcan";
    bolasNieve.push({
        origenX: jugador.x,
        origenY: jugador.y - 8,
        x: jugador.x,
        y: jugador.y - 8,
        destinoX: objetivoX,
        destinoY: objetivoY,
        progreso: 0,
        velocidadProgreso: 0.045,
        alturaArco: 52,
        esAscua
    });

    mostrarMensajeJugador(esAscua ? "🔥 ¡Roca ígnea!" : "❄️ ¡Bola de nieve!", 95, false);
    enviarMensajeRed(esAscua ? "🔥 ¡Roca ígnea!" : "❄️ ¡Bola de nieve!");
}

function actualizarBolasNieve() {
    for (let i = bolasNieve.length - 1; i >= 0; i--) {
        const b = bolasNieve[i];
        b.progreso += b.velocidadProgreso;

        const t = Math.min(1, b.progreso);
        const linealX = b.origenX + (b.destinoX - b.origenX) * t;
        const linealY = b.origenY + (b.destinoY - b.origenY) * t;
        const arco = Math.sin(t * Math.PI) * b.alturaArco;

        b.x = linealX;
        b.y = linealY - arco;

        if (b.progreso >= 1) {
            for (let s = 0; s < 10; s++) {
                const ang = (Math.PI * 2 * s) / 10;
                crearParticula({
                    x: b.destinoX,
                    y: b.destinoY,
                    vx: Math.cos(ang) * (1.2 + Math.random() * 1.7),
                    vy: Math.sin(ang) * (0.8 + Math.random() * 1.2) - 1.2,
                    grav: 0.12,
                    tam: 2.8,
                    color: b.esAscua ? (s % 2 === 0 ? "#fb923c" : "#facc15") : "#ffffff",
                    decaimiento: 0.045
                });
            }

            for (let cIdx = coleccionables.length - 1; cIdx >= 0; cIdx--) {
                const col = coleccionables[cIdx];
                if (Math.hypot(col.x - b.destinoX, col.y - b.destinoY) < 38) {
                    recogerColeccionable(cIdx);
                    break;
                }
            }

            if (minijuego.activo && minijuego.tipo === "diana") {
                for (const obj of minijuego.objetivos) {
                    if (!obj.acertado && Math.hypot(obj.x - b.destinoX, obj.y - b.destinoY) <= obj.radio + 14) {
                        obj.acertado = true;
                        minijuego.recompensaAcumulada += 8;
                        jugador.racha++;
                        emitirDestellos(obj.x, obj.y, ["#fb7185", "#fbbf24", "#ffffff"], 12);
                        mostrarMensajeJugador("🎯 ¡Diana golpeada! (+8 TC)", 95, false);
                        if (minijuego.objetivos.every(o => o.acertado)) {
                            minijuego.recompensaAcumulada += 10;
                            finalizarDiana();
                        }
                        break;
                    }
                }
            }

            bolasNieve.splice(i, 1);
        }
    }
}

function actualizarParticulas() {
    for (let i = particulas.length - 1; i >= 0; i--) {
        const pt = particulas[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += pt.grav;
        pt.vida -= pt.decaimiento;
        if (pt.vida <= 0) {
            particulas.splice(i, 1);
        }
    }
}

function actualizarMascota() {
    if (!jugador.mascotaActual) return;
    jugador.mascotaPos.fase += 0.08;
    const offsetX = jugador.mirando >= 0 ? -34 : 34;
    const offsetY = 12;
    const targetX = jugador.x + offsetX;
    const targetY = jugador.y + offsetY;
    jugador.mascotaPos.x += (targetX - jugador.mascotaPos.x) * 0.11;
    jugador.mascotaPos.y += (targetY - jugador.mascotaPos.y) * 0.11;
}

function dibujarMascota() {
    if (!sesionIniciada || !jugador.mascotaActual) return;
    const m = jugador.mascotaActual;
    const salto = Math.abs(Math.sin(jugador.mascotaPos.fase)) * 5;
    const x = jugador.mascotaPos.x;
    const y = jugador.mascotaPos.y - salto;

    ctx.save();
    ctx.fillStyle = "rgba(2, 6, 23, 0.32)";
    ctx.beginPath();
    ctx.ellipse(jugador.mascotaPos.x, jugador.mascotaPos.y + 7, 10, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#090d16";
    ctx.stroke();

    ctx.font = "11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText(m.emoji, x, y + 4);

    ctx.font = "bold 10px Segoe UI";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(m.nombre, x, y - 13);
    ctx.restore();
}

function dibujarPufJugador() {
    if (!sesionIniciada || !jugador.pufDesplegado || !jugador.pufActual) return;
    const p = jugador.pufActual;
    const escala = obtenerEscalaPorProfundidad(jugador.y);

    ctx.save();
    ctx.translate(Math.round(jugador.x), Math.round(jugador.y + 12));
    ctx.scale(escala, escala);

    ctx.fillStyle = "rgba(2, 6, 23, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 25, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    trazarRectanguloRedondeado(-22, -6, 44, 15, 7);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = p.borde || "#ffffff";
    ctx.stroke();

    ctx.restore();
}

function ordenarCaminarHacia(px, py, puerta = null) {
    const clampedX = Math.max(28, Math.min(CONFIG.ancho - 28, px));
    const clampedY = Math.max(222, Math.min(CONFIG.alto - 32, py));

    if (minijuego.activo) {
        minijuego.activo = false;
        minijuego.tipo = null;
        minijuego.objetivos = [];
    }

    jugador.destinoX = clampedX;
    jugador.destinoY = clampedY;
    jugador.accion = ESTADO_JUGADOR.CAMINANDO;
    jugador.puertaPendiente = puerta;

    if (Math.abs(clampedX - jugador.x) > 2) {
        jugador.mirando = clampedX >= jugador.x ? 1 : -1;
    }

    marcadorDestino = { x: clampedX, y: clampedY, pulso: 0 };

    if (typeof connection !== "undefined" && connection && connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke("MoverJugador", jugador.nombre, clampedX, clampedY, jugador.color).catch(() => { });
    }
}

canvas.addEventListener("click", (e) => {
    if (!sesionIniciada) return;
    canvas.focus({ preventScroll: true });

    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const clickX = (e.clientX - rect.left) * (canvas.width / rect.width);
    const clickY = (e.clientY - rect.top) * (canvas.height / rect.height);

    if (resolverClicMinijuego(clickX, clickY)) {
        return;
    }

    if (salaActual === "pufs") {
        for (let i = 0; i < PUFS_CATALOGO.length; i++) {
            const px = 95 + i * 130;
            const py = 122;
            if (clickX >= px && clickX <= px + 112 && clickY >= py && clickY <= py + 76) {
                window.equiparPuf(PUFS_CATALOGO[i]);
                return;
            }
        }
        for (let i = 0; i < MASCOTAS_CATALOGO.length; i++) {
            const mx = 140 + i * 180;
            const my = 415;
            if (Math.hypot(clickX - mx, clickY - my) <= 32) {
                window.equiparMascota(MASCOTAS_CATALOGO[i]);
                return;
            }
        }
    }

    if (salaActual === "tienda") {
        const expTocado = expositoresTienda.find(ex =>
            clickX >= ex.x && clickX <= ex.x + 86 && clickY >= ex.y && clickY <= ex.y + 84
        );
        if (expTocado) {
            window.comprarColor(expTocado.color, expTocado.coste);
            return;
        }

        if (clickX >= 752 && clickX <= 878 && clickY >= 270 && clickY <= 380) {
            ordenarCaminarHacia(730, 355, null);
            usarVestidorTienda();
            return;
        }

        if (Math.hypot(clickX - dependienteTienda.x, clickY - dependienteTienda.y) < 38) {
            hablarDependiente("¡Aquí tienes bufandas y el vestidor a tu derecha!");
            return;
        }
    }

    const puertasSala = SALAS[salaActual].puertas;
    const puertaTocada = puertasSala.find(p =>
        clickX >= p.x - 12 &&
        clickX <= p.x + p.w + 12 &&
        clickY >= p.y - p.h - 32 &&
        clickY <= p.y + 24
    );

    if (puertaTocada) {
        ordenarCaminarHacia(puertaTocada.x + puertaTocada.w / 2, puertaTocada.y + 28, puertaTocada);
        return;
    }

    if (clickY < 215) return;
    ordenarCaminarHacia(clickX, clickY, null);
});

canvas.addEventListener("dblclick", () => {
    ejecutarSalto();
});

canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!sesionIniciada) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const clickX = (e.clientX - rect.left) * (canvas.width / rect.width);
    const clickY = (e.clientY - rect.top) * (canvas.height / rect.height);
    if (clickY < 215) return;

    lanzarBolaNieve(clickX, clickY);
});

function comprobarPuertaCercana() {
    if (Date.now() < bloqueoPuertaHasta) return;
    if (jugador.puertaPendiente) return;

    const puertas = SALAS[salaActual].puertas;
    for (const p of puertas) {
        const centroX = p.x + p.w / 2;
        const cercaX = Math.abs(jugador.x - centroX) <= p.w * 0.55;
        const cercaY = jugador.y <= p.y + 22 && jugador.y >= p.y - 18;

        if (cercaX && cercaY) {
            if (p.destino) {
                window.cambiarSala(p.destino);
            } else {
                bloqueoPuertaHasta = Date.now() + 800;
                limpiarEstadoMovimiento(jugador.x, p.y + 48);
                mostrarMensajeJugador(`¡${p.nombre} abre pronto!`, 170, true);
            }
            break;
        }
    }
}

function dibujarPuertasSala() {
    SALAS[salaActual].puertas.forEach(p => {
        ctx.save();

        ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
        ctx.beginPath();
        ctx.ellipse(p.x + p.w / 2, p.y + 3, p.w * 0.62, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#1c1917";
        ctx.fillRect(p.x - 4, p.y - p.h - 4, p.w + 8, p.h + 4);

        const gradPuerta = ctx.createLinearGradient(0, p.y - p.h, 0, p.y);
        gradPuerta.addColorStop(0, "#1e293b");
        gradPuerta.addColorStop(0.5, "#0f172a");
        gradPuerta.addColorStop(1, "#020617");
        ctx.fillStyle = gradPuerta;
        ctx.fillRect(p.x, p.y - p.h, p.w, p.h);

        ctx.fillStyle = "rgba(186, 230, 253, 0.16)";
        ctx.fillRect(p.x + 8, p.y - p.h + 8, p.w - 16, 18);

        ctx.strokeStyle = p.acento;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(p.x, p.y - p.h, p.w, p.h);

        trazarRectanguloRedondeado(p.x - 14, p.y - p.h - 32, p.w + 28, 22, 6);
        ctx.fillStyle = "#090d16";
        ctx.fill();
        ctx.strokeStyle = p.acento;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(p.nombre, p.x + p.w / 2, p.y - p.h - 17);

        ctx.restore();
    });
}

function dibujarFachadaEdificiosExterior(opts = {}) {
    const colorParedTop = opts.paredTop || "#6b361a";
    const colorParedMid = opts.paredMid || "#46200d";
    const colorParedBot = opts.paredBot || "#291106";
    const colorTejado = opts.tejado || "#f8fafc";

    ctx.save();
    const gradMadera = ctx.createLinearGradient(0, 112, 0, 242);
    gradMadera.addColorStop(0, colorParedTop);
    gradMadera.addColorStop(0.75, colorParedMid);
    gradMadera.addColorStop(1, colorParedBot);
    ctx.fillStyle = gradMadera;
    ctx.fillRect(72, 115, 816, 127);

    [204, 356, 510, 664, 812].forEach(vx => {
        trazarRectanguloRedondeado(vx - 3, 145, 36, 32, 5);
        ctx.fillStyle = "#fef08a";
        ctx.fill();
        ctx.strokeStyle = "#291106";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(vx + 15, 145);
        ctx.lineTo(vx + 15, 177);
        ctx.moveTo(vx - 3, 161);
        ctx.lineTo(vx + 33, 161);
        ctx.stroke();
    });

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(72, 224, 816, 18);

    ctx.fillStyle = "rgba(2, 6, 23, 0.35)";
    ctx.beginPath();
    ctx.moveTo(54, 120);
    ctx.lineTo(480, 74);
    ctx.lineTo(906, 120);
    ctx.lineTo(900, 127);
    ctx.lineTo(480, 83);
    ctx.lineTo(60, 127);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = colorTejado;
    ctx.beginPath();
    ctx.moveTo(52, 114);
    ctx.lineTo(480, 68);
    ctx.lineTo(908, 114);
    ctx.lineTo(902, 121);
    ctx.lineTo(480, 77);
    ctx.lineTo(58, 121);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function dibujarCieloYMontanas(paleta, solOpts = null) {
    ctx.save();

    const cielo = ctx.createLinearGradient(0, 0, 0, 150);
    cielo.addColorStop(0, paleta.cieloTop);
    cielo.addColorStop(0.58, paleta.cieloMid);
    cielo.addColorStop(1, paleta.cieloBot);
    ctx.fillStyle = cielo;
    ctx.fillRect(0, 0, CONFIG.ancho, 150);

    if (solOpts) {
        const resplandor = ctx.createRadialGradient(solOpts.x, solOpts.y, 4, solOpts.x, solOpts.y, solOpts.radio * 2.6);
        resplandor.addColorStop(0, solOpts.nucleo);
        resplandor.addColorStop(0.35, solOpts.halo);
        resplandor.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = resplandor;
        ctx.beginPath();
        ctx.arc(solOpts.x, solOpts.y, solOpts.radio * 2.6, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = paleta.montanaAtras;
    ctx.beginPath();
    ctx.moveTo(0, 142);
    ctx.lineTo(75, 62);
    ctx.lineTo(165, 118);
    ctx.lineTo(275, 38);
    ctx.lineTo(395, 115);
    ctx.lineTo(525, 44);
    ctx.lineTo(645, 116);
    ctx.lineTo(775, 32);
    ctx.lineTo(890, 110);
    ctx.lineTo(960, 58);
    ctx.lineTo(960, 142);
    ctx.closePath();
    ctx.fill();

    const montanas = [
        { x1: -20, xPico: 120, yPico: 54, x2: 265 },
        { x1: 210, xPico: 365, yPico: 40, x2: 520 },
        { x1: 460, xPico: 625, yPico: 46, x2: 785 },
        { x1: 720, xPico: 870, yPico: 36, x2: 990 }
    ];

    montanas.forEach(m => {
        ctx.fillStyle = paleta.montanaLuz;
        ctx.beginPath();
        ctx.moveTo(m.x1, 142);
        ctx.lineTo(m.xPico, m.yPico);
        ctx.lineTo(m.xPico + 14, 142);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = paleta.montanaSombra;
        ctx.beginPath();
        ctx.moveTo(m.xPico, m.yPico);
        ctx.lineTo(m.x2, 142);
        ctx.lineTo(m.xPico + 14, 142);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = paleta.cumbre;
        ctx.beginPath();
        ctx.moveTo(m.xPico, m.yPico);
        ctx.lineTo(m.xPico - 36, m.yPico + 28);
        ctx.lineTo(m.xPico - 16, m.yPico + 22);
        ctx.lineTo(m.xPico - 4, m.yPico + 32);
        ctx.lineTo(m.xPico + 14, m.yPico + 23);
        ctx.lineTo(m.xPico + 34, m.yPico + 29);
        ctx.closePath();
        ctx.fill();
    });

    ctx.restore();
}

function dibujarAbeto(x, y, s, opts = {}) {
    const colorRama = opts.rama || "#064e3b";
    const colorLuz = opts.luz || "#047857";
    const colorNieve = opts.nieve !== undefined ? opts.nieve : "#f8fafc";

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);

    ctx.fillStyle = "rgba(15, 23, 42, 0.36)";
    ctx.beginPath();
    ctx.ellipse(2, 6, 24, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const gradTronco = ctx.createLinearGradient(-5, -14, 5, 6);
    gradTronco.addColorStop(0, "#5c2d16");
    gradTronco.addColorStop(1, "#2b1308");
    ctx.fillStyle = gradTronco;
    ctx.fillRect(-4.5, -14, 9, 20);

    [
        { yBase: -10, yPunta: -38, ancho: 25 },
        { yBase: -27, yPunta: -54, ancho: 20 },
        { yBase: -43, yPunta: -68, ancho: 14.5 }
    ].forEach(n => {
        ctx.fillStyle = colorRama;
        ctx.beginPath();
        ctx.moveTo(0, n.yPunta);
        ctx.lineTo(-n.ancho, n.yBase);
        ctx.lineTo(n.ancho, n.yBase);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = colorLuz;
        ctx.beginPath();
        ctx.moveTo(0, n.yPunta);
        ctx.lineTo(-n.ancho, n.yBase);
        ctx.lineTo(-2, n.yBase);
        ctx.closePath();
        ctx.fill();

        if (colorNieve) {
            ctx.fillStyle = colorNieve;
            ctx.beginPath();
            ctx.moveTo(0, n.yPunta);
            ctx.lineTo(-n.ancho * 0.62, n.yPunta + (n.yBase - n.yPunta) * 0.54);
            ctx.lineTo(0, n.yPunta + (n.yBase - n.yPunta) * 0.42);
            ctx.lineTo(n.ancho * 0.62, n.yPunta + (n.yBase - n.yPunta) * 0.54);
            ctx.closePath();
            ctx.fill();
        }
    });

    ctx.restore();
}

function dibujarFarola(x, y) {
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
    ctx.beginPath();
    ctx.ellipse(0, 4, 13, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-3, -46, 6, 50);
    ctx.fillRect(-7, 1, 14, 4);

    const halo = ctx.createRadialGradient(0, -50, 2, 0, -50, 34);
    halo.addColorStop(0, "rgba(254, 240, 138, 0.9)");
    halo.addColorStop(0.5, "rgba(253, 224, 71, 0.25)");
    halo.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -50, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.moveTo(-6, -46);
    ctx.lineTo(6, -46);
    ctx.lineTo(4, -56);
    ctx.lineTo(-4, -56);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
}

function dibujarBanco(x, y) {
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
    ctx.beginPath();
    ctx.ellipse(0, 9, 34, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-24, -4, 4.5, 13);
    ctx.fillRect(19.5, -4, 4.5, 13);
    ctx.fillRect(-26, 7, 9, 3);
    ctx.fillRect(17, 7, 9, 3);

    ctx.fillStyle = "#451a03";
    ctx.fillRect(-25, -23, 4, 19);
    ctx.fillRect(21, -23, 4, 19);

    ctx.fillStyle = "#92400e";
    trazarRectanguloRedondeado(-24, -22, 48, 5.5, 2);
    ctx.fill();
    ctx.fillStyle = "#b45309";
    trazarRectanguloRedondeado(-24, -15, 48, 5.5, 2);
    ctx.fill();

    ctx.fillStyle = "#78350f";
    trazarRectanguloRedondeado(-26, -7.5, 52, 6, 2);
    ctx.fill();
    ctx.fillStyle = "#d97706";
    ctx.fillRect(-25, -7.5, 50, 1.5);

    ctx.restore();
}

function dibujarFuenteCentral(x = 480, y = 342) {
    const t = Date.now() * 0.006;
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = "rgba(15, 23, 42, 0.30)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 74, 27, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.ellipse(0, 2, 66, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.stroke();

    const gradAgua = ctx.createRadialGradient(-6, -2, 4, 0, 0, 56);
    gradAgua.addColorStop(0, "#7dd3fc");
    gradAgua.addColorStop(0.65, "#0284c7");
    gradAgua.addColorStop(1, "#0369a1");
    ctx.fillStyle = gradAgua;
    ctx.beginPath();
    ctx.ellipse(0, 0, 55, 17.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#475569";
    trazarRectanguloRedondeado(-11, -18, 22, 18, 4);
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const alturaChorro = 14 + Math.sin(t) * 3;
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.quadraticCurveTo(-12, -18 - alturaChorro, -20, -2);
    ctx.moveTo(0, -18);
    ctx.quadraticCurveTo(12, -18 - alturaChorro, 20, -2);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -20 - alturaChorro);
    ctx.stroke();

    ctx.restore();
}

function dibujarPlaza() {
    dibujarCieloYMontanas({
        cieloTop: "#061b33", cieloMid: "#0e5a8a", cieloBot: "#cceeff",
        montanaAtras: "#3b526b", montanaLuz: "#e2e8f0", montanaSombra: "#5c738a", cumbre: "#ffffff"
    });

    ctx.save();
    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#9fb3c8");
    gradSuelo.addColorStop(0.22, "#d9e2ec");
    gradSuelo.addColorStop(0.7, "#eef4f8");
    gradSuelo.addColorStop(1, "#f8fafc");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.fillStyle = "rgba(100, 116, 139, 0.18)";
    ctx.beginPath();
    ctx.moveTo(150, CONFIG.limiteSueloY);
    ctx.lineTo(810, CONFIG.limiteSueloY);
    ctx.lineTo(920, CONFIG.alto);
    ctx.lineTo(40, CONFIG.alto);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    dibujarFachadaEdificiosExterior();
    dibujarPuertasSala();
    dibujarFuenteCentral(480, 342);

    farolas.forEach(f => dibujarFarola(f.x, f.y));
    bancos.forEach(b => dibujarBanco(b.x, b.y));
    arbolesPlaza.forEach(a => dibujarAbeto(a.x, a.y, a.s));
}

function dibujarTiendaPufs() {
    ctx.save();
    const gradPared = ctx.createLinearGradient(0, 0, 0, CONFIG.limiteSueloY);
    gradPared.addColorStop(0, "#0f2338");
    gradPared.addColorStop(1, "#183654");
    ctx.fillStyle = gradPared;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.limiteSueloY);

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 224, CONFIG.ancho, 21);

    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#7c3f1d");
    gradSuelo.addColorStop(1, "#5c2d16");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
    trazarRectanguloRedondeado(100, 378, 760, 116, 14);
    ctx.fill();

    PUFS_CATALOGO.forEach((puf, i) => {
        const px = 95 + i * 130;
        const py = 122;
        trazarRectanguloRedondeado(px, py, 112, 76, 10);
        ctx.fillStyle = "rgba(7, 15, 28, 0.88)";
        ctx.fill();
        ctx.strokeStyle = jugador.pufActual?.id === puf.id ? "#ffffff" : puf.borde;
        ctx.lineWidth = jugador.pufActual?.id === puf.id ? 2.4 : 1.5;
        ctx.stroke();

        trazarRectanguloRedondeado(px + 20, py + 18, 72, 24, 11);
        ctx.fillStyle = puf.color;
        ctx.fill();

        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(puf.etiqueta, px + 56, py + 62);
    });

    MASCOTAS_CATALOGO.forEach((m, i) => {
        const mx = 140 + i * 180;
        const my = 415;
        ctx.beginPath();
        ctx.arc(mx, my, 18, 0, Math.PI * 2);
        ctx.fillStyle = m.color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = jugador.mascotaActual?.id === m.id ? "#ffffff" : "#090d16";
        ctx.stroke();

        ctx.font = "15px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(m.emoji, mx, my + 5);

        ctx.font = "bold 10.5px Segoe UI";
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(`${m.nombre} (${m.coste > 0 ? m.coste + " TC" : "Gratis"})`, mx, my + 31);
    });

    dibujarPuertasSala();

    ctx.fillStyle = "#1e293b";
    trazarRectanguloRedondeado(380, 344, 200, 24, 7);
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#e0f2fe";
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("SALÓN DE PUFS & MASCOTAS", 480, 360);
    ctx.restore();
}

function dibujarCentro() {
    dibujarCieloYMontanas({
        cieloTop: "#0f172a", cieloMid: "#1d4ed8", cieloBot: "#bae6fd",
        montanaAtras: "#334155", montanaLuz: "#e2e8f0", montanaSombra: "#475569", cumbre: "#ffffff"
    });
    ctx.save();
    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#cbd5e1");
    gradSuelo.addColorStop(1, "#f1f5f9");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);
    ctx.restore();

    dibujarFachadaEdificiosExterior({
        paredTop: "#1e3a8a", paredMid: "#172554", paredBot: "#0f172a", tejado: "#e0f2fe"
    });
    dibujarPuertasSala();

    ctx.save();
    ctx.fillStyle = "#0f172a";
    trazarRectanguloRedondeado(410, 336, 140, 32, 8);
    ctx.fill();
    ctx.strokeStyle = "#c084fc";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("CENTRO URBANO", 480, 356);
    ctx.restore();

    farolas.forEach(f => dibujarFarola(f.x, f.y));
    dibujarBanco(245, 412);
    dibujarBanco(715, 412);
}

function dibujarDisco() {
    ctx.save();
    const t = Date.now() * 0.004;
    const gradFondo = ctx.createLinearGradient(0, 0, 0, CONFIG.alto);
    gradFondo.addColorStop(0, "#090414");
    gradFondo.addColorStop(0.45, "#190833");
    gradFondo.addColorStop(1, "#090414");
    ctx.fillStyle = gradFondo;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.alto);

    trazarRectanguloRedondeado(135, 118, 175, 88, 10);
    ctx.fillStyle = "#18102b";
    ctx.fill();
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#f5d0fe";
    ctx.font = "bold 12px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("🎧 CABINA OXYGEN DJ", 222, 142);
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(185, 174, 18, 0, Math.PI * 2);
    ctx.arc(260, 174, 18, 0, Math.PI * 2);
    ctx.fill();

    const bolaX = 480;
    const bolaY = 104 + Math.sin(t * 0.8) * 6;
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bolaX, 0);
    ctx.lineTo(bolaX, bolaY - 18);
    ctx.stroke();

    const gradBola = ctx.createRadialGradient(bolaX - 5, bolaY - 5, 2, bolaX, bolaY, 20);
    gradBola.addColorStop(0, "#ffffff");
    gradBola.addColorStop(0.6, "#c084fc");
    gradBola.addColorStop(1, "#4c1d95");
    ctx.fillStyle = gradBola;
    ctx.beginPath();
    ctx.arc(bolaX, bolaY, 20, 0, Math.PI * 2);
    ctx.fill();

    const coloresPista = ["#38bdf8", "#e879f9", "#facc15", "#4ade80"];
    for (let fila = 0; fila < 4; fila++) {
        for (let col = 0; col < 8; col++) {
            const cIdx = (fila + col + Math.floor(t)) % coloresPista.length;
            ctx.fillStyle = coloresPista[cIdx];
            ctx.globalAlpha = 0.28;
            trazarRectanguloRedondeado(140 + col * 85, 265 + fila * 56, 78, 48, 6);
            ctx.fill();
        }
    }
    ctx.globalAlpha = 1;
    dibujarPuertasSala();
    ctx.restore();
}

function dibujarPizzeria() {
    ctx.save();
    const gradPared = ctx.createLinearGradient(0, 0, 0, CONFIG.limiteSueloY);
    gradPared.addColorStop(0, "#38180c");
    gradPared.addColorStop(1, "#220d06");
    ctx.fillStyle = gradPared;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.limiteSueloY);

    ctx.fillStyle = "#572614";
    ctx.fillRect(0, 226, CONFIG.ancho, 19);

    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#e2c799");
    gradSuelo.addColorStop(1, "#c9a46b");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    trazarRectanguloRedondeado(130, 114, 200, 92, 8);
    ctx.fillStyle = "#7f1d1d";
    ctx.fill();
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.font = "bold 13px Segoe UI";
    ctx.textAlign = "left";
    ctx.fillText("🍕 PIZZERÍA ALPINA", 146, 138);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "12px Segoe UI";
    ctx.fillText("• Porción Clásica — 6 TC", 146, 162);
    ctx.fillText("• Pedidos [5] — Gana TC", 146, 184);

    trazarRectanguloRedondeado(640, 122, 155, 86, 14);
    ctx.fillStyle = "#44403c";
    ctx.fill();
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#1c1917";
    ctx.beginPath();
    ctx.arc(717, 178, 24, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    const brasa = ctx.createRadialGradient(717, 176, 2, 717, 176, 20);
    brasa.addColorStop(0, "#fef08a");
    brasa.addColorStop(0.6, "#f97316");
    brasa.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = brasa;
    ctx.beginPath();
    ctx.arc(717, 176, 20, 0, Math.PI * 2);
    ctx.fill();

    [180, 780].forEach(mx => {
        ctx.fillStyle = "#7f1d1d";
        ctx.beginPath();
        ctx.ellipse(mx, 412, 28, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1.4;
        ctx.stroke();
    });

    trazarRectanguloRedondeado(350, 344, 260, 24, 6);
    ctx.fillStyle = "#9a3412";
    ctx.fill();
    ctx.strokeStyle = "#fdba74";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#ffedd5";
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("MOSTRADOR · HORNO ALPINO", 480, 360);

    dibujarPuertasSala();
    ctx.restore();
}

function dibujarMuelle() {
    dibujarCieloYMontanas({
        cieloTop: "#082f49", cieloMid: "#0284c7", cieloBot: "#e0f2fe",
        montanaAtras: "#0369a1", montanaLuz: "#bae6fd", montanaSombra: "#075985", cumbre: "#ffffff"
    });
    ctx.save();
    const gradAgua = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradAgua.addColorStop(0, "#0284c7");
    gradAgua.addColorStop(1, "#0369a1");
    ctx.fillStyle = gradAgua;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.fillStyle = "#78350f";
    ctx.fillRect(60, 260, 840, 180);
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2;
    for (let y = 285; y < 435; y += 26) {
        ctx.beginPath();
        ctx.moveTo(60, y);
        ctx.lineTo(900, y);
        ctx.stroke();
    }
    ctx.restore();
    dibujarFachadaEdificiosExterior({
        paredTop: "#0f4c81", paredMid: "#0c3559", paredBot: "#08223a", tejado: "#e0f2fe"
    });
    dibujarPuertasSala();
}

function dibujarPlaya() {
    dibujarCieloYMontanas({
        cieloTop: "#075985", cieloMid: "#38bdf8", cieloBot: "#e0f2fe",
        montanaAtras: "#0284c7", montanaLuz: "#bae6fd", montanaSombra: "#0369a1", cumbre: "#ffffff"
    }, {
        x: 810, y: 52, radio: 24,
        nucleo: "rgba(254, 249, 195, 0.95)", halo: "rgba(253, 224, 71, 0.35)"
    });
    ctx.save();
    ctx.fillStyle = "#0ea5e9";
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, 42);
    const gradArena = ctx.createLinearGradient(0, CONFIG.limiteSueloY + 42, 0, CONFIG.alto);
    gradArena.addColorStop(0, "#fde68a");
    gradArena.addColorStop(1, "#fcd34d");
    ctx.fillStyle = gradArena;
    ctx.fillRect(0, CONFIG.limiteSueloY + 42, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY - 42);
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarFaro() {
    dibujarCieloYMontanas({
        cieloTop: "#0f172a", cieloMid: "#1e3a8a", cieloBot: "#bae6fd",
        montanaAtras: "#1e293b", montanaLuz: "#cbd5e1", montanaSombra: "#334155", cumbre: "#ffffff"
    });
    ctx.save();
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(140, 128, 34, 114);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(140, 152, 34, 18);
    ctx.fillRect(140, 194, 34, 18);

    const haz = ctx.createLinearGradient(174, 134, 520, 190);
    haz.addColorStop(0, "rgba(254, 240, 138, 0.35)");
    haz.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = haz;
    ctx.beginPath();
    ctx.moveTo(174, 132);
    ctx.lineTo(520, 95);
    ctx.lineTo(520, 210);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarCabana() {
    ctx.save();
    const gradPared = ctx.createLinearGradient(0, 0, 0, CONFIG.limiteSueloY);
    gradPared.addColorStop(0, "#4a2511");
    gradPared.addColorStop(1, "#2d1508");
    ctx.fillStyle = gradPared;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.limiteSueloY);

    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#854520");
    gradSuelo.addColorStop(1, "#5c2d12");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    trazarRectanguloRedondeado(130, 128, 130, 88, 8);
    ctx.fillStyle = "#1c1917";
    ctx.fill();
    ctx.strokeStyle = "#a16207";
    ctx.lineWidth = 3;
    ctx.stroke();

    const llama = ctx.createRadialGradient(195, 190, 4, 195, 190, 30);
    llama.addColorStop(0, "#fef08a");
    llama.addColorStop(0.5, "#f97316");
    llama.addColorStop(1, "rgba(249, 115, 22, 0)");
    ctx.fillStyle = llama;
    ctx.beginPath();
    ctx.arc(195, 190, 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#451a03";
    trazarRectanguloRedondeado(375, 344, 210, 24, 6);
    ctx.fill();
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    dibujarPuertasSala();
    ctx.restore();
}

function dibujarMina() {
    ctx.save();
    const gradPared = ctx.createLinearGradient(0, 0, 0, CONFIG.limiteSueloY);
    gradPared.addColorStop(0, "#18181b");
    gradPared.addColorStop(1, "#09090b");
    ctx.fillStyle = gradPared;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.limiteSueloY);

    ctx.fillStyle = "#3f3f46";
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.strokeStyle = "#a1a1aa";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(120, CONFIG.alto);
    ctx.lineTo(420, 355);
    ctx.moveTo(840, CONFIG.alto);
    ctx.lineTo(540, 355);
    ctx.stroke();

    ctx.fillStyle = "#713f12";
    trazarRectanguloRedondeado(400, 344, 160, 26, 6);
    ctx.fill();
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    dibujarPuertasSala();
    ctx.restore();
}

function dibujarFuerte() {
    dibujarCieloYMontanas({
        cieloTop: "#1e1b4b", cieloMid: "#4338ca", cieloBot: "#e0e7ff",
        montanaAtras: "#312e81", montanaLuz: "#c7d2fe", montanaSombra: "#3730a3", cumbre: "#ffffff"
    });
    ctx.save();
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.fillStyle = "#334155";
    trazarRectanguloRedondeado(210, 336, 110, 26, 6);
    ctx.fill();
    trazarRectanguloRedondeado(640, 336, 110, 26, 6);
    ctx.fill();
    ctx.restore();
    dibujarFachadaEdificiosExterior({
        paredTop: "#312e81", paredMid: "#1e1b4b", paredBot: "#0f172a", tejado: "#e0e7ff"
    });
    dibujarPuertasSala();
}

function dibujarEsqui() {
    dibujarCieloYMontanas({
        cieloTop: "#0c4a6e", cieloMid: "#0284c7", cieloBot: "#f0f9ff",
        montanaAtras: "#0369a1", montanaLuz: "#ffffff", montanaSombra: "#7dd3fc", cumbre: "#ffffff"
    });
    ctx.save();
    const gradNieve = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradNieve.addColorStop(0, "#e0f2fe");
    gradNieve.addColorStop(1, "#ffffff");
    ctx.fillStyle = gradNieve;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);
    ctx.restore();
    dibujarPuertasSala();
    dibujarAbeto(115, 340, 1.0);
    dibujarAbeto(845, 340, 1.0);
}

function dibujarPatinaje() {
    dibujarCieloYMontanas({
        cieloTop: "#083344", cieloMid: "#0e7490", cieloBot: "#cffafe",
        montanaAtras: "#155e75", montanaLuz: "#a5f3fc", montanaSombra: "#0e7490", cumbre: "#ffffff"
    });
    ctx.save();
    const gradPista = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradPista.addColorStop(0, "#a5f3fc");
    gradPista.addColorStop(0.5, "#ecfeff");
    gradPista.addColorStop(1, "#cffafe");
    ctx.fillStyle = gradPista;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarIceberg() {
    dibujarCieloYMontanas({
        cieloTop: "#042f2e", cieloMid: "#0f766e", cieloBot: "#ccfbf1",
        montanaAtras: "#115e59", montanaLuz: "#99f6e4", montanaSombra: "#0d9488", cumbre: "#ffffff"
    });
    ctx.save();
    ctx.fillStyle = "#0369a1";
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.moveTo(90, 275);
    ctx.lineTo(480, 250);
    ctx.lineTo(870, 275);
    ctx.lineTo(920, 500);
    ctx.lineTo(40, 500);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarDojo() {
    dibujarCieloYMontanas({
        cieloTop: "#1c1917", cieloMid: "#78350f", cieloBot: "#fde68a",
        montanaAtras: "#292524", montanaLuz: "#a8a29e", montanaSombra: "#44403c", cumbre: "#f5f5f4"
    });
    ctx.save();
    const gradTatami = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradTatami.addColorStop(0, "#a16207");
    gradTatami.addColorStop(1, "#ca8a04");
    ctx.fillStyle = gradTatami;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(480, 385, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarBosque() {
    dibujarCieloYMontanas({
        cieloTop: "#062c1e", cieloMid: "#134e35", cieloBot: "#86efac",
        montanaAtras: "#1b4332", montanaLuz: "#52b788", montanaSombra: "#1b4332", cumbre: "#d8f3dc"
    });
    ctx.save();
    const gradFondo = ctx.createLinearGradient(0, 128, 0, CONFIG.limiteSueloY);
    gradFondo.addColorStop(0, "#0b2e1d");
    gradFondo.addColorStop(1, "#144229");
    ctx.fillStyle = gradFondo;
    ctx.fillRect(0, 128, CONFIG.ancho, CONFIG.limiteSueloY - 128);

    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#14452b");
    gradSuelo.addColorStop(0.5, "#1b5e38");
    gradSuelo.addColorStop(1, "#14532d");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    const gradTronco = ctx.createLinearGradient(396, 336, 396, 360);
    gradTronco.addColorStop(0, "#78350f");
    gradTronco.addColorStop(1, "#290f02");
    ctx.fillStyle = gradTronco;
    trazarRectanguloRedondeado(396, 336, 168, 24, 10);
    ctx.fill();
    ctx.restore();

    dibujarPuertasSala();

    [
        { x: 235, y: 242, s: 1.0 },
        { x: 350, y: 238, s: 1.15 },
        { x: 650, y: 240, s: 1.05 },
        { x: 170, y: 420, s: 1.25 },
        { x: 790, y: 430, s: 1.25 }
    ].forEach(a => dibujarAbeto(a.x, a.y, a.s, {
        rama: "#064e3b", luz: "#059669", nieve: "#dcfce7"
    }));
}

function dibujarGlaciar() {
    dibujarCieloYMontanas({
        cieloTop: "#06233d", cieloMid: "#0369a1", cieloBot: "#e0f2fe",
        montanaAtras: "#075985", montanaLuz: "#bae6fd", montanaSombra: "#0284c7", cumbre: "#ffffff"
    }, {
        x: 790, y: 54, radio: 22,
        nucleo: "rgba(255, 255, 255, 0.9)", halo: "rgba(186, 230, 253, 0.45)"
    });
    ctx.save();
    const gradHielo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradHielo.addColorStop(0, "#7dd3fc");
    gradHielo.addColorStop(0.45, "#bae6fd");
    gradHielo.addColorStop(1, "#eff6ff");
    ctx.fillStyle = gradHielo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    const gradBloque = ctx.createLinearGradient(435, 336, 525, 370);
    gradBloque.addColorStop(0, "#7dd3fc");
    gradBloque.addColorStop(1, "#0284c7");
    ctx.fillStyle = gradBloque;
    trazarRectanguloRedondeado(435, 336, 90, 32, 10);
    ctx.fill();
    ctx.strokeStyle = "#f0f9ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarVolcan() {
    dibujarCieloYMontanas({
        cieloTop: "#170707", cieloMid: "#6b1717", cieloBot: "#ea580c",
        montanaAtras: "#261d1c", montanaLuz: "#57534e", montanaSombra: "#1c1917", cumbre: "#fb923c"
    }, {
        x: 480, y: 66, radio: 26,
        nucleo: "rgba(254, 240, 138, 0.85)", halo: "rgba(249, 115, 22, 0.35)"
    });
    ctx.save();
    const gradRoca = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradRoca.addColorStop(0, "#1c1917");
    gradRoca.addColorStop(0.55, "#292524");
    gradRoca.addColorStop(1, "#0c0a09");
    ctx.fillStyle = gradRoca;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    const pulsoMagma = 0.85 + Math.sin(Date.now() * 0.005) * 0.15;
    ctx.fillStyle = `rgba(249, 115, 22, ${pulsoMagma.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(480, 372, 82, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.ellipse(480, 372, 48, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    dibujarPuertasSala();
}

function dibujarTienda() {
    ctx.save();
    const gradPared = ctx.createLinearGradient(0, 0, 0, CONFIG.limiteSueloY);
    gradPared.addColorStop(0, "#101b2d");
    gradPared.addColorStop(1, "#1b2d47");
    ctx.fillStyle = gradPared;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.limiteSueloY);

    ctx.fillStyle = "#334155";
    ctx.fillRect(0, 224, CONFIG.ancho, 21);

    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#5c2d16");
    gradSuelo.addColorStop(1, "#7c3f1d");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    expositoresTienda.forEach(est => {
        ctx.fillStyle = "#0f172a";
        trazarRectanguloRedondeado(est.x, est.y, 86, 84, 6);
        ctx.fill();
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(est.x + 14, est.y + 22);
        ctx.lineTo(est.x + 72, est.y + 22);
        ctx.stroke();

        ctx.fillStyle = est.color;
        trazarRectanguloRedondeado(est.x + 22, est.y + 22, 42, 11, 5);
        ctx.fill();
        trazarRectanguloRedondeado(est.x + 48, est.y + 30, 11, 22, 4);
        ctx.fill();

        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(est.etiqueta, est.x + 43, est.y + 73);
    });

    const vx = 760;
    const vy = 295;
    const vw = 112;
    const vh = 72;

    ctx.fillStyle = "#1e293b";
    trazarRectanguloRedondeado(vx, vy, vw, vh, 6);
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#bae6fd";
    trazarRectanguloRedondeado(vx + 32, vy + 8, 42, vh - 16, 4);
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("VESTIDOR", vx + vw / 2, vy - 8);
    ctx.restore();

    dibujarPuertasSala();

    ctx.save();
    ctx.fillStyle = "#1e293b";
    trazarRectanguloRedondeado(375, 342, 210, 24, 7);
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("MOSTRADOR · TUX TIENDA", 480, 358);
    ctx.restore();
}

function dibujarCafeteria() {
    ctx.save();
    const gradPared = ctx.createLinearGradient(0, 0, 0, CONFIG.limiteSueloY);
    gradPared.addColorStop(0, "#291d18");
    gradPared.addColorStop(1, "#18110e");
    ctx.fillStyle = gradPared;
    ctx.fillRect(0, 0, CONFIG.ancho, CONFIG.limiteSueloY);

    ctx.fillStyle = "#3a2820";
    ctx.fillRect(0, 226, CONFIG.ancho, 19);

    const gradSuelo = ctx.createLinearGradient(0, CONFIG.limiteSueloY, 0, CONFIG.alto);
    gradSuelo.addColorStop(0, "#e7dfd8");
    gradSuelo.addColorStop(1, "#c7b9ae");
    ctx.fillStyle = gradSuelo;
    ctx.fillRect(0, CONFIG.limiteSueloY, CONFIG.ancho, CONFIG.alto - CONFIG.limiteSueloY);

    trazarRectanguloRedondeado(130, 112, 210, 92, 8);
    ctx.fillStyle = "#052e16";
    ctx.fill();
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.font = "bold 13px Segoe UI";
    ctx.textAlign = "left";
    ctx.fillText("☕ MENÚ ALPINO", 148, 134);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "12px Segoe UI";
    ctx.fillText("• Chocolate Caliente — 5 TC", 148, 158);
    ctx.fillText("• Tarta de Fresa — 10 TC", 148, 178);
    ctx.fillText("• Pedidos [5] — Gana TC", 148, 198);

    trazarRectanguloRedondeado(625, 118, 200, 90, 8);
    ctx.fillStyle = "#27272a";
    ctx.fill();
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fde68a";
    ctx.font = "bold 12px Segoe UI";
    ctx.fillText("🥐 VITRINA & CAFÉ", 642, 140);
    ctx.fillStyle = "#fda4af";
    ctx.fillText("🍓 Tarta  🍫 Trufa  ☕ Exprés", 642, 166);
    ctx.fillStyle = "#bae6fd";
    ctx.fillText("Vapor listo todo el día", 642, 190);

    [165, 795].forEach(mx => {
        ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
        ctx.beginPath();
        ctx.ellipse(mx, 422, 28, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#78350f";
        ctx.beginPath();
        ctx.ellipse(mx, 406, 26, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.4;
        ctx.stroke();
    });

    ctx.restore();

    dibujarPuertasSala();

    ctx.save();
    ctx.fillStyle = "#451a03";
    trazarRectanguloRedondeado(270, 342, 420, 24, 8);
    ctx.fill();
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("BARRA DE CAFETERÍA · PULSA [5] PARA SERVIR PEDIDOS", 480, 358);
    ctx.restore();
}

function dibujarHuellasYMarcador() {
    ctx.save();
    for (let i = huellas.length - 1; i >= 0; i--) {
        const h = huellas[i];
        h.vida -= h.esHielo ? 0.0022 : 0.0042;
        if (h.vida <= 0) {
            huellas.splice(i, 1);
            continue;
        }
        ctx.fillStyle = h.esHielo
            ? `rgba(255, 255, 255, ${(h.vida * 0.45).toFixed(3)})`
            : `rgba(71, 85, 105, ${(h.vida * 0.32).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(h.x, h.y, 4.5 * h.escala, 2.2 * h.escala, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    if (marcadorDestino) {
        marcadorDestino.pulso += 0.06;
        if (marcadorDestino.pulso > 1) {
            marcadorDestino = null;
        } else {
            ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - marcadorDestino.pulso) * 0.9})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(
                marcadorDestino.x,
                marcadorDestino.y,
                8 + marcadorDestino.pulso * 18,
                3.5 + marcadorDestino.pulso * 7.5,
                0,
                0,
                Math.PI * 2
            );
            ctx.stroke();
        }
    }
    ctx.restore();
}

function dibujarBolasYParticulas() {
    ctx.save();
    bolasNieve.forEach(b => {
        ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
        ctx.beginPath();
        ctx.ellipse(b.x, b.destinoY, 5, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = b.esAscua ? "#fb923c" : "#ffffff";
        ctx.strokeStyle = b.esAscua ? "#facc15" : "#94a3b8";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    });

    particulas.forEach(pt => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.vida);
        if (pt.simbolo) {
            ctx.fillStyle = pt.color;
            ctx.font = `bold ${pt.tam}px Segoe UI`;
            ctx.textAlign = "center";
            ctx.fillText(pt.simbolo, pt.x, pt.y);
        } else {
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.tam, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    });
    ctx.restore();
}

function dibujarClimaBioma() {
    const bioma = SALAS[salaActual].bioma;
    if (bioma === "interior") return;

    ctx.save();
    copos.forEach(c => {
        if (bioma === "volcan") {
            c.y -= c.vy * 0.85;
            c.fase += 0.04;
            c.x += c.vx + Math.sin(c.fase) * 0.45;
            if (c.y < 80) {
                c.y = CONFIG.alto;
                c.x = Math.random() * CONFIG.ancho;
            }
            ctx.fillStyle = "rgba(251, 146, 60, 0.72)";
        } else if (bioma === "glaciar") {
            c.y += c.vy * 0.65;
            c.fase += 0.03;
            c.x += Math.sin(c.fase) * 0.35;
            if (c.y > CONFIG.alto) {
                c.y = 0;
                c.x = Math.random() * CONFIG.ancho;
            }
            ctx.fillStyle = "rgba(224, 242, 254, 0.82)";
        } else {
            c.y += c.vy;
            c.fase += 0.025;
            c.x += c.vx + Math.sin(c.fase) * 0.25;
            if (c.y > CONFIG.alto) {
                c.y = 0;
                c.x = Math.random() * CONFIG.ancho;
            }
            ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
        }

        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.restore();
}

function dibujarEscenario() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, CONFIG.ancho, CONFIG.alto);
    ctx.restore();

    const dibujadores = {
        tienda: dibujarTienda,
        pufs: dibujarTiendaPufs,
        cafeteria: dibujarCafeteria,
        centro: dibujarCentro,
        disco: dibujarDisco,
        pizzeria: dibujarPizzeria,
        muelle: dibujarMuelle,
        playa: dibujarPlaya,
        faro: dibujarFaro,
        cabana: dibujarCabana,
        mina: dibujarMina,
        fuerte: dibujarFuerte,
        esqui: dibujarEsqui,
        patinaje: dibujarPatinaje,
        iceberg: dibujarIceberg,
        bosque: dibujarBosque,
        dojo: dibujarDojo,
        glaciar: dibujarGlaciar,
        volcan: dibujarVolcan,
        plaza: dibujarPlaza
    };

    (dibujadores[salaActual] || dibujarPlaza)();

    dibujarHuellasYMarcador();
    dibujarColeccionables();
    dibujarClimaBioma();
}

function dibujarMisionOxygen() {
    const info = SALAS[salaActual];
    if (!info) return;

    ctx.save();
    const ancho = 315;
    const alto = 46;
    const x = CONFIG.ancho - ancho - 12;
    const y = 12;

    trazarRectanguloRedondeado(x, y, ancho, alto, 8);
    const gradPanel = ctx.createLinearGradient(0, y, 0, y + alto);
    gradPanel.addColorStop(0, "rgba(17, 29, 48, 0.88)");
    gradPanel.addColorStop(1, "rgba(7, 12, 22, 0.92)");
    ctx.fillStyle = gradPanel;
    ctx.fill();

    ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = "bold 10px Segoe UI";
    ctx.textAlign = "left";
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText(
        `◆ HALLAZGOS: ${jugador.recolectados} · PECES: ${jugador.peces} · ${jugador.mascotaActual?.nombre || "Sin mascota"}`,
        x + 10,
        y + 15
    );

    ctx.font = "11px Segoe UI";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(info.objetivoTexto, x + 10, y + 32);
    ctx.restore();
}

function dibujarHistorialMini() {
    if (historialChat.length === 0) return;

    const visibles = historialChat.slice(-3);
    ctx.save();
    const ancho = 285;
    const alto = 22 + visibles.length * 15;
    const x = 12;
    const y = CONFIG.alto - alto - 10;

    trazarRectanguloRedondeado(x, y, ancho, alto, 8);
    ctx.fillStyle = "rgba(8, 14, 26, 0.86)";
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = "bold 10px Segoe UI";
    ctx.textAlign = "left";
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText("◆ OXYGEN CONSOLE", x + 10, y + 13);

    ctx.font = "11px Segoe UI";
    visibles.forEach((item, idx) => {
        const lineaY = y + 26 + idx * 15;
        const etiqueta = `${item.autor}: ${item.texto}`;
        const recortado = etiqueta.length > 38 ? `${etiqueta.slice(0, 38)}…` : etiqueta;
        ctx.fillStyle = item.esSistema ? "#38bdf8" : "#f8fafc";
        ctx.fillText(recortado, x + 10, lineaY);
    });
    ctx.restore();
}

function dibujarTuxRespaldo() {
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#020617";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 1, 16.5, 22.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.ellipse(3.5, 4, 10.5, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.ellipse(-15.5, 1, 5.5, 12, 0.25, 0, Math.PI * 2);
    ctx.ellipse(15.5, 1, 5.5, 12, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-4.5, -10.5, 4.5, 0, Math.PI * 2);
    ctx.arc(6.5, -10.5, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#020617";
    ctx.beginPath();
    ctx.arc(-3.5, -10.5, 2.2, 0, Math.PI * 2);
    ctx.arc(7.5, -10.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f59e0b";
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1, -6.5);
    ctx.lineTo(13, -3.5);
    ctx.lineTo(1, -0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.ellipse(-7.5, 23.5, 7, 3.8, 0, 0, Math.PI * 2);
    ctx.ellipse(7.5, 23.5, 7, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
}

function dibujarBufandaReal(colorBufanda, caminando, fase) {
    if (!colorBufanda || colorBufanda === "#0f172a") return;
    const osc = caminando ? Math.sin(fase) * 1.6 : 0;

    ctx.save();
    ctx.fillStyle = colorBufanda;
    ctx.strokeStyle = "#090d16";
    ctx.lineWidth = 1.6;

    trazarRectanguloRedondeado(-13, 2, 26, 7, 3.5);
    ctx.fill();
    ctx.stroke();

    trazarRectanguloRedondeado(2, 6, 8, 14, 3);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(2.5, 20 + osc);
    ctx.lineTo(2.5, 23.5 + osc);
    ctx.moveTo(6, 20 + osc);
    ctx.lineTo(6, 24 + osc);
    ctx.moveTo(9.5, 20 + osc);
    ctx.lineTo(9.5, 23.5 + osc);
    ctx.stroke();

    ctx.restore();
}

function dibujarAvatar(p, esPropio) {
    const escala = obtenerEscalaPorProfundidad(p.y);
    const caminando = p.accion === ESTADO_JUGADOR.CAMINANDO;
    const bailando = p.accion === ESTADO_JUGADOR.BAILANDO;
    const baileOnda = p.accion === ESTADO_JUGADOR.BAILE_ONDA;
    const baileGiro = p.accion === ESTADO_JUGADOR.BAILE_GIRO;
    const sentado = p.accion === ESTADO_JUGADOR.SENTADO;
    const saltando = p.accion === ESTADO_JUGADOR.SALTANDO;
    const fase = p.fasePaso || 0;

    let salto = 0;
    if (saltando) {
        salto = Math.sin(((p.tiempoSalto || 0) / 28) * Math.PI) * 18;
    } else if (bailando) {
        salto = Math.abs(Math.sin(Date.now() * 0.012)) * 11;
    } else if (baileOnda) {
        salto = Math.abs(Math.cos(Date.now() * 0.014)) * 9;
    } else if (baileGiro) {
        salto = Math.abs(Math.sin(Date.now() * 0.016)) * 7;
    } else if (caminando) {
        salto = Math.abs(Math.sin(fase)) * 3.5;
    } else if (sentado) {
        salto = -5;
    }

    let bamboleo = caminando ? Math.sin(fase) * 0.08 : 0;
    if (baileOnda) bamboleo = Math.sin(Date.now() * 0.014) * 0.22;
    if (baileGiro) bamboleo = Math.sin(Date.now() * 0.02) * 0.15;

    const dir = p.mirando || 1;

    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y - salto));
    ctx.scale(escala, escala);

    ctx.save();
    ctx.rotate(bamboleo);
    ctx.scale(dir, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (spriteTuxListo && spriteTuxLimpio) {
        ctx.drawImage(spriteTuxLimpio, 0, 0, spriteTuxLimpio.width, spriteTuxLimpio.height, -26, -28, 52, 54);
    } else {
        dibujarTuxRespaldo();
    }

    if (p.accion === ESTADO_JUGADOR.PESCANDO) {
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(14, -4);
        ctx.lineTo(30, -24);
        ctx.stroke();
    }

    ctx.restore();

    dibujarBufandaReal(p.color, caminando, fase);

    const etiquetaAdmin = (esPropio && esAdministradorActual()) ? " [ADMIN]" : "";
    const nombreY = -36;
    ctx.font = "bold 13px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
    ctx.fillText(aplicarFiltroPalabras((p.nombre || "Pingüino") + etiquetaAdmin), 0, nombreY + 1);
    ctx.fillStyle = esPropio ? "#e0f2fe" : "#ffffff";
    ctx.fillText(aplicarFiltroPalabras((p.nombre || "Pingüino") + etiquetaAdmin), 0, nombreY);

    if (p.tiempoMensaje > 0 && p.mensaje) {
        const textoMostrar = aplicarFiltroPalabras(p.mensaje);
        ctx.font = "600 13px Segoe UI";
        const ancho = Math.max(66, ctx.measureText(textoMostrar).width + 24);
        const boxH = 29;
        const boxY = nombreY - 14 - boxH;

        trazarRectanguloRedondeado(-ancho / 2, boxY, ancho, boxH, 9);
        const gradBubble = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
        gradBubble.addColorStop(0, "#15253f");
        gradBubble.addColorStop(1, "#09111e");
        ctx.fillStyle = gradBubble;
        ctx.fill();

        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = "#09111e";
        ctx.beginPath();
        ctx.moveTo(-5, boxY + boxH);
        ctx.lineTo(5, boxY + boxH);
        ctx.lineTo(0, boxY + boxH + 5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#f0f9ff";
        ctx.fillText(textoMostrar, 0, boxY + 19);
    }

    ctx.restore();
}

function procesarTecladoMovimiento() {
    if (!sesionIniciada) return;

    let dx = 0;
    let dy = 0;
    if (teclasPulsadas["arrowleft"] || teclasPulsadas["a"]) dx -= 1;
    if (teclasPulsadas["arrowright"] || teclasPulsadas["d"]) dx += 1;
    if (teclasPulsadas["arrowup"] || teclasPulsadas["w"]) dy -= 1;
    if (teclasPulsadas["arrowdown"] || teclasPulsadas["s"]) dy += 1;

    if (dx === 0 && dy === 0) return;

    if (minijuego.activo) {
        minijuego.activo = false;
        minijuego.tipo = null;
        minijuego.objetivos = [];
    }

    jugador.puertaPendiente = null;
    jugador.destinoX = jugador.x;
    jugador.destinoY = jugador.y;
    marcadorDestino = null;

    const len = Math.hypot(dx, dy);
    const esHielo = salaActual === "glaciar" || salaActual === "patinaje";
    const vel = esHielo ? jugador.velocidad * 1.15 : jugador.velocidad;
    const stepX = (dx / len) * vel;
    const stepY = (dy / len) * vel;

    const nx = Math.max(28, Math.min(CONFIG.ancho - 28, jugador.x + stepX));
    const ny = Math.max(222, Math.min(CONFIG.alto - 32, jugador.y + stepY));

    if (Math.abs(dx) > 0.01) {
        jugador.mirando = dx > 0 ? 1 : -1;
    }

    let movido = false;
    if (!colisiona(nx, ny)) {
        jugador.vx = nx - jugador.x;
        jugador.vy = ny - jugador.y;
        jugador.x = nx;
        jugador.y = ny;
        movido = true;
    } else if (!colisiona(nx, jugador.y)) {
        jugador.vx = nx - jugador.x;
        jugador.vy = 0;
        jugador.x = nx;
        movido = true;
    } else if (!colisiona(jugador.x, ny)) {
        jugador.vx = 0;
        jugador.vy = ny - jugador.y;
        jugador.y = ny;
        movido = true;
    }

    if (movido) {
        jugador.destinoX = jugador.x;
        jugador.destinoY = jugador.y;
        jugador.accion = ESTADO_JUGADOR.CAMINANDO;
        jugador.fasePaso = (jugador.fasePaso || 0) + (esHielo ? 0.22 : 0.28);

        distanciaHuella += vel;
        if (distanciaHuella >= 18) {
            distanciaHuella = 0;
            const escala = obtenerEscalaPorProfundidad(jugador.y);
            const lado = Math.sin(jugador.fasePaso) >= 0 ? -1 : 1;
            agregarHuella(jugador.x, jugador.y, lado, escala);
        }
    }
}

function actualizarMovimiento(entidad, esPrincipal) {
    if ((entidad.tiempoSaludo || 0) > 0) {
        entidad.tiempoSaludo--;
        if (entidad.tiempoSaludo === 0 && entidad.accion === ESTADO_JUGADOR.SALUDANDO) {
            entidad.accion = ESTADO_JUGADOR.QUIETO;
        }
    }

    if ((entidad.tiempoSalto || 0) > 0) {
        entidad.tiempoSalto--;
        if (entidad.tiempoSalto === 0 && entidad.accion === ESTADO_JUGADOR.SALTANDO) {
            entidad.accion = ESTADO_JUGADOR.QUIETO;
        }
    }

    if ((entidad.tiempoPesca || 0) > 0) {
        entidad.tiempoPesca--;
        if (entidad.tiempoPesca === 0 && entidad.accion === ESTADO_JUGADOR.PESCANDO) {
            entidad.accion = ESTADO_JUGADOR.QUIETO;
        }
    }

    const bailandoActivo = [
        ESTADO_JUGADOR.BAILANDO,
        ESTADO_JUGADOR.BAILE_ONDA,
        ESTADO_JUGADOR.BAILE_GIRO
    ].includes(entidad.accion);

    if (bailandoActivo && esPrincipal) {
        contadorNotaBaile++;
        if (contadorNotaBaile % 16 === 0) {
            emitirNotaMusical(entidad.x, entidad.y);
        }
    }

    const tieneTeclaMovimiento = esPrincipal && (
        teclasPulsadas["arrowleft"] || teclasPulsadas["a"] ||
        teclasPulsadas["arrowright"] || teclasPulsadas["d"] ||
        teclasPulsadas["arrowup"] || teclasPulsadas["w"] ||
        teclasPulsadas["arrowdown"] || teclasPulsadas["s"]
    );

    const esHielo = salaActual === "glaciar" || salaActual === "patinaje";
    const velActual = esHielo ? entidad.velocidad * 1.15 : entidad.velocidad;

    if (entidad.accion === ESTADO_JUGADOR.CAMINANDO && !tieneTeclaMovimiento) {
        const dx = entidad.destinoX - entidad.x;
        const dy = entidad.destinoY - entidad.y;
        const dist = Math.hypot(dx, dy);

        if (Math.abs(dx) > 1.5) {
            entidad.mirando = dx >= 0 ? 1 : -1;
        }

        if (dist > velActual) {
            const stepX = (dx / dist) * velActual;
            const stepY = (dy / dist) * velActual;
            const nx = Math.max(28, Math.min(CONFIG.ancho - 28, entidad.x + stepX));
            const ny = Math.max(222, Math.min(CONFIG.alto - 32, entidad.y + stepY));

            if (!colisiona(nx, ny)) {
                entidad.vx = nx - entidad.x;
                entidad.vy = ny - entidad.y;
                entidad.x = nx;
                entidad.y = ny;
                entidad.fasePaso = (entidad.fasePaso || 0) + (esHielo ? 0.22 : 0.28);
            } else if (!colisiona(nx, entidad.y) && Math.abs(dx) > 1.5) {
                entidad.vx = nx - entidad.x;
                entidad.vy = 0;
                entidad.x = nx;
                entidad.fasePaso = (entidad.fasePaso || 0) + (esHielo ? 0.22 : 0.28);
            } else if (!colisiona(entidad.x, ny) && Math.abs(dy) > 1.5) {
                entidad.vx = 0;
                entidad.vy = ny - entidad.y;
                entidad.y = ny;
                entidad.fasePaso = (entidad.fasePaso || 0) + (esHielo ? 0.22 : 0.28);
            } else {
                entidad.destinoX = entidad.x;
                entidad.destinoY = entidad.y;
                entidad.accion = ESTADO_JUGADOR.QUIETO;
                entidad.puertaPendiente = null;
            }

            if (esPrincipal && entidad.accion === ESTADO_JUGADOR.CAMINANDO) {
                distanciaHuella += velActual;
                if (distanciaHuella >= 18) {
                    distanciaHuella = 0;
                    const escala = obtenerEscalaPorProfundidad(entidad.y);
                    const lado = Math.sin(entidad.fasePaso) >= 0 ? -1 : 1;
                    agregarHuella(entidad.x, entidad.y, lado, escala);
                }
            }
        } else {
            entidad.x = entidad.destinoX;
            entidad.y = entidad.destinoY;
            entidad.accion = ESTADO_JUGADOR.QUIETO;

            if (esPrincipal && entidad.puertaPendiente) {
                const p = entidad.puertaPendiente;
                entidad.puertaPendiente = null;
                if (p.destino) {
                    window.cambiarSala(p.destino);
                } else {
                    mostrarMensajeJugador(`¡${p.nombre} abre pronto!`, 170, true);
                }
            }
        }
    } else if (!tieneTeclaMovimiento && esHielo && (Math.abs(entidad.vx || 0) > 0.15 || Math.abs(entidad.vy || 0) > 0.15)) {
        const sx = entidad.x + (entidad.vx || 0) * 0.65;
        const sy = entidad.y + (entidad.vy || 0) * 0.65;
        if (!colisiona(sx, sy)) {
            entidad.x = sx;
            entidad.y = sy;
        }
        entidad.vx *= 0.82;
        entidad.vy *= 0.82;
    } else if (!tieneTeclaMovimiento) {
        entidad.vx = 0;
        entidad.vy = 0;
    }

    if (esPrincipal) {
        comprobarPuertaCercana();
        if (salaActual === "volcan") {
            if (cooldownCalor > 0) cooldownCalor--;
            if (Math.hypot(entidad.x - 480, entidad.y - 372) < 56 && cooldownCalor === 0) {
                cooldownCalor = 120;
                jugador.racha = 0;
                mostrarMensajeJugador("🔥 ¡Demasiado calor cerca del magma!", 140, false);
            }
        }
    }

    if (entidad.tiempoMensaje > 0) {
        entidad.tiempoMensaje--;
    }
}

function bucle() {
    if (sesionIniciada) {
        procesarTecladoMovimiento();
        actualizarMovimiento(jugador, true);
        actualizarMascota();
        Object.values(otrosJugadores).forEach(o => actualizarMovimiento(o, false));
        actualizarColeccionables();
        actualizarMinijuego();
        actualizarBolasNieve();
        actualizarParticulas();
        if (dependienteTienda.tiempoMensaje > 0) {
            dependienteTienda.tiempoMensaje--;
        }
    }

    dibujarEscenario();
    dibujarPufJugador();

    const elementos = [
        ...Object.values(otrosJugadores).map(o => ({ entidad: o, propio: false })),
        { entidad: jugador, propio: true }
    ];

    if (salaActual === "tienda") {
        elementos.push({ entidad: dependienteTienda, propio: false });
    }

    elementos.sort((a, b) => a.entidad.y - b.entidad.y);
    elementos.forEach(item => dibujarAvatar(item.entidad, item.propio));
    dibujarMascota();
    dibujarBolasYParticulas();
    dibujarMisionOxygen();
    dibujarMinijuego();
    dibujarHistorialMini();

    requestAnimationFrame(bucle);
}

function reclamarBono(cantidad, textoAccion, nuevaAccion) {
    if (!sesionIniciada) return;
    const ahora = Date.now();
    if (ahora - jugador.ultimoBono < CONFIG.cooldownBonoMs) {
        mostrarMensajeJugador("Espera un momento para ganar más TC", 120, false);
        return;
    }
    jugador.ultimoBono = ahora;
    if (nuevaAccion) {
        jugador.accion = nuevaAccion;
        if (nuevaAccion === ESTADO_JUGADOR.SALUDANDO) {
            jugador.tiempoSaludo = 36;
        }
    }
    actualizarMonedas(cantidad);
    mostrarMensajeJugador(`${textoAccion} (+${cantidad} TC)`, 160, true);
    enviarMensajeRed(textoAccion);
}

window.enviarEmoticonoCP = function (emo) {
    if (!sesionIniciada) return;
    jugador.accion = ESTADO_JUGADOR.QUIETO;
    emitirDestellos(jugador.x, jugador.y, ["#38bdf8", "#fbbf24", "#ffffff"], 8);
    mostrarMensajeJugador(emo, 180, true);
    enviarMensajeRed(emo);
};

window.alternarSentarseCP = function () {
    if (!sesionIniciada) return;
    jugador.accion = (jugador.accion === ESTADO_JUGADOR.SENTADO)
        ? ESTADO_JUGADOR.QUIETO
        : ESTADO_JUGADOR.SENTADO;
    if (jugador.accion === ESTADO_JUGADOR.SENTADO) {
        mostrarMensajeJugador("🪑 Descansando...", 140, false);
    }
};

const btnSaludar = document.getElementById("btnSaludar");
if (btnSaludar) {
    btnSaludar.addEventListener("click", () => {
        reclamarBono(2, "👋 ¡Hola!", ESTADO_JUGADOR.SALUDANDO);
    });
}

const btnBailar = document.getElementById("btnBailar");
if (btnBailar) {
    btnBailar.addEventListener("click", () => {
        reclamarBono(5, "💃 ¡Bailando!", ESTADO_JUGADOR.BAILANDO);
    });
}

function enviarChatActual() {
    if (!sesionIniciada) return;
    const input = document.getElementById("chatInput");
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) return;

    const muteHasta = moderacion.muteadosHasta[normalizarFiltro(jugador.nombre)];
    if (muteHasta && Date.now() < muteHasta) {
        mostrarMensajeJugador("🔇 Estás muteado temporalmente.", 150, false);
        input.value = "";
        return;
    }

    if (procesarComandoModeracion(raw)) {
        input.value = "";
        return;
    }

    const lower = raw.toLowerCase();
    if (lower === "!baile2") {
        reclamarBono(5, "🕺 ¡Baile Onda!", ESTADO_JUGADOR.BAILE_ONDA);
        input.value = "";
        return;
    }
    if (lower === "!baile3" || lower === "!giro") {
        reclamarBono(6, "🌀 ¡Baile Giro!", ESTADO_JUGADOR.BAILE_GIRO);
        input.value = "";
        return;
    }
    if (lower === "!puf") {
        window.alternarPuf();
        input.value = "";
        return;
    }

    const texto = aplicarFiltroPalabras(raw);
    mostrarMensajeJugador(texto, CONFIG.duracionMensajeFrames, true);
    input.value = "";
    enviarMensajeRed(texto);
}

const btnEnviarChat = document.getElementById("btnEnviarChat");
if (btnEnviarChat) {
    btnEnviarChat.addEventListener("click", enviarChatActual);
}

const chatInput = document.getElementById("chatInput");
if (chatInput) {
    chatInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            enviarChatActual();
        }
    });
}

document.addEventListener("keydown", (e) => {
    const activo = document.activeElement;
    if (activo && (activo.tagName === "INPUT" || activo.tagName === "TEXTAREA")) return;

    if (e.key === "Escape" || e.key === "Backspace") {
        const volver = SALAS[salaActual]?.volverA;
        if (volver) {
            e.preventDefault();
            window.cambiarSala(volver);
            return;
        }
    }

    if (minijuego.activo && minijuego.tipo === "pesca" && e.code === "Space") {
        e.preventDefault();
        resolverPesca();
        return;
    }

    if (minijuego.activo && minijuego.tipo === "cafeteria" && ["1", "2", "3"].includes(e.key)) {
        const pedido = minijuego.objetivos.find(o => !o.acertado && o.tecla === e.key);
        if (pedido) {
            procesarPedidoCafeteria(pedido);
        }
        return;
    }

    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) {
        e.preventDefault();
        if (activo && activo.tagName === "BUTTON" && typeof activo.blur === "function") {
            activo.blur();
        }
        teclasPulsadas[k] = true;
        return;
    }

    if (e.key === "1") {
        reclamarBono(2, "👋 ¡Hola!", ESTADO_JUGADOR.SALUDANDO);
    } else if (e.key === "2") {
        reclamarBono(5, "💃 ¡Bailando!", ESTADO_JUGADOR.BAILANDO);
    } else if (e.key === "3") {
        window.alternarSentarseCP();
    } else if (e.key === "4") {
        iniciarMinijuegoDiana();
    } else if (e.key === "5") {
        ejecutarPesca();
    } else if (e.key === "6") {
        ejecutarSalto();
    }
});

document.addEventListener("keyup", (e) => {
    delete teclasPulsadas[e.key.toLowerCase()];
});

const connection = (typeof signalR !== "undefined" && signalR.HubConnectionBuilder)
    ? new signalR.HubConnectionBuilder()
        .withUrl("/clubhub")
        .withAutomaticReconnect()
        .build()
    : null;

function mostrarToastConexion(texto, esNuevo) {
    const toast = document.getElementById("conexionToast");
    if (!toast) return;
    toast.textContent = texto;
    toast.style.borderColor = esNuevo ? "#4ade80" : "#38bdf8";
    toast.style.color = esNuevo ? "#e0f2fe" : "#7dd3fc";
    toast.style.display = "block";
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { toast.style.display = "none"; }, 4500);
}

if (connection) {
    connection.on("ActualizarContadorUsuarios", (total) => {
        if (typeof total === "number") {
            contadorConectadosSignalR = Math.max(0, total);
            refrescarContadorLogin();
        }
    });

    connection.on("RecibirAvisoConexion", (data) => {
        if (typeof data?.totalUsuarios === "number") {
            contadorConectadosSignalR = Math.max(0, data.totalUsuarios);
        }
        mostrarToastConexion(data.texto, data.nuevo);
        registrarEnHistorial("Oxygen", data.texto, true);
        refrescarContadorLogin();
    });

    connection.on("JugadorMovido", (data) => {
        if (moderacion.baneados.has(normalizarFiltro(data.usuario || ""))) return;
        if (!otrosJugadores[data.connectionId]) {
            otrosJugadores[data.connectionId] = {
                nombre: aplicarFiltroPalabras(data.usuario),
                x: data.x,
                y: data.y,
                vx: 0,
                vy: 0,
                destinoX: data.x,
                destinoY: data.y,
                velocidad: CONFIG.velocidadBase,
                color: data.color,
                accion: ESTADO_JUGADOR.QUIETO,
                mirando: 1,
                fasePaso: 0,
                tiempoSaludo: 0,
                mensaje: "",
                tiempoMensaje: 0
            };
        }
        const otro = otrosJugadores[data.connectionId];
        otro.nombre = aplicarFiltroPalabras(data.usuario);
        otro.color = data.color;
        otro.destinoX = data.x;
        otro.destinoY = data.y;
        otro.accion = ESTADO_JUGADOR.CAMINANDO;
        refrescarContadorLogin();
    });

    connection.on("MensajeRecibido", (data) => {
        if (data.connectionId === connection.connectionId) return;
        if (moderacion.baneados.has(normalizarFiltro(data.usuario || ""))) return;
        if (!otrosJugadores[data.connectionId]) {
            otrosJugadores[data.connectionId] = {
                nombre: aplicarFiltroPalabras(data.usuario),
                x: 480,
                y: 410,
                vx: 0,
                vy: 0,
                destinoX: 480,
                destinoY: 410,
                velocidad: CONFIG.velocidadBase,
                color: data.color,
                accion: ESTADO_JUGADOR.QUIETO,
                mirando: 1,
                fasePaso: 0,
                tiempoSaludo: 0,
                mensaje: "",
                tiempoMensaje: 0
            };
        }
        otrosJugadores[data.connectionId].mensaje = aplicarFiltroPalabras(data.mensaje);
        otrosJugadores[data.connectionId].tiempoMensaje = CONFIG.duracionMensajeFrames;
        registrarEnHistorial(aplicarFiltroPalabras(data.usuario || "Pingüino"), data.mensaje, false);
    });

    connection.on("JugadorDesconectado", (id) => {
        delete otrosJugadores[id];
        if (contadorConectadosSignalR > 0) {
            contadorConectadosSignalR--;
        }
        refrescarContadorLogin();
    });

    connection.start().catch(() => { });
}

crearPantallaInicioSesion();
poblarObjetosIniciales();
actualizarInterfazSala();
registrarEnHistorial("Oxygen", "20 zonas, pufs, mascotas, bailes y moderación admin listos", true);
bucle();