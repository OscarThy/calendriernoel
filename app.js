import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { ENIGMES, NIVEAUX_CONFIG } from "./enigmes.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
const firebaseConfig = {
  apiKey: "AIzaSyCOBwQn8mtLXKmO0pxnKJCTF2sS7O2-Tds",
  authDomain: "mathscalendrier.firebaseapp.com",
  projectId: "mathscalendrier",
  storageBucket: "mathscalendrier.firebasestorage.app",
  messagingSenderId: "490452064486",
  appId: "1:490452064486:web:a934e9adae2dc7a4018327",
  measurementId: "G-6NR90C10BN"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Décalage pour tests : 1 = 1 jour d'avance, 0 = date réelle
const DECALAGE_JOURS = 2;

function getParisDateParts() {
  const simulatedDate = new Date(Date.now() + DECALAGE_JOURS * 86400000);
  const formatter = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(simulatedDate);
  const map = {};
  parts.forEach((p) => {
    if (p.type !== "literal") map[p.type] = p.value;
  });
  return {
    year: parseInt(map.year, 10),
    month: parseInt(map.month, 10),
    day: parseInt(map.day, 10),
    timeString: `${map.hour}:${map.minute}:${map.second}`
  };
}

function computeCurrentAdventDay() {
  const paris = getParisDateParts();
  if (paris.month === 12) return paris.day;
  if (paris.month < 12) return 0;
  return 25;
}

let jourActuel = computeCurrentAdventDay();

function calculerScore(niveau, tempsSecondes) {
  const cfg = NIVEAUX_CONFIG[niveau] || NIVEAUX_CONFIG[1];
  const tau = cfg.tInfl * Math.sqrt(3);
  const score = cfg.min + (cfg.max - cfg.min) / (1 + Math.pow(tempsSecondes / tau, 2));
  return Math.round(score);
}

// Gestion Cookies
function setCookie(name, value, days = 60) {
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function getCookie(name) {
  const match = document.cookie.match(new RegExp("(^| )" + name + "=([^;]+)"));
  return match ? decodeURIComponent(match[2]) : null;
}

// État applicatif
let currentUser = null;
let userData = {
  nom: getCookie("avent_nom") || "",
  prenom: getCookie("avent_prenom") || "",
  classe: getCookie("avent_classe") || "",
  totalPointsPotentiels: 0,
  jours: {}
};
let activeDay = null;
let puzzleStartTime = null;

// Éléments DOM
const gridEl = document.getElementById("calendar-grid");
const dbStatusEl = document.getElementById("db-status");
const parisClockEl = document.getElementById("paris-clock");
const currentDayLabelEl = document.getElementById("current-day-label");
const totalScoreEl = document.getElementById("total-score");
const userBadgeEl = document.getElementById("user-badge");

const rulesModal = document.getElementById("rules-modal");
const profileForm = document.getElementById("profile-form");
const inputNom = document.getElementById("input-nom");
const inputPrenom = document.getElementById("input-prenom");
const inputClasse = document.getElementById("input-classe");
const chkHideStartup = document.getElementById("chk-hide-startup");
const profileError = document.getElementById("profile-error");

const puzzleModal = document.getElementById("puzzle-modal");
const puzzleMeta = document.getElementById("puzzle-meta");
const puzzleTitle = document.getElementById("puzzle-title");
const canvasWrapper = document.getElementById("canvas-wrapper");
const canvas = document.getElementById("enigma-canvas");
const ctx = canvas.getContext("2d");
const answerForm = document.getElementById("answer-form");
const inputAnswer = document.getElementById("input-answer");
const submitAnswerBtn = document.getElementById("submit-answer-btn");
const answerFeedback = document.getElementById("answer-feedback");

function computeTotalPoints(joursObj) {
  let total = 0;
  Object.values(joursObj || {}).forEach((entry) => {
    if (entry && typeof entry.points === "number") {
      total += entry.points;
    }
  });
  return total;
}

function updateHeaderUI() {
  if (userData.nom && userData.prenom && userData.classe) {
    userBadgeEl.innerHTML = `Participant : <strong>${escapeHtml(userData.prenom)} ${escapeHtml(userData.nom.toUpperCase())}</strong> [${escapeHtml(userData.classe)}]`;
  } else {
    userBadgeEl.innerHTML = `Participant : <strong>Non enregistré</strong>`;
  }

  const total = computeTotalPoints(userData.jours);
  userData.totalPointsPotentiels = total;
  if (totalScoreEl) {
    const count = Object.keys(userData.jours || {}).length;
    totalScoreEl.textContent = `${count} / 24 répondu${count > 1 ? "s" : ""}`;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Horloge temps réel Europe/Paris + bascule à 00h00
function tickParisClock() {
  const paris = getParisDateParts();
  parisClockEl.textContent = paris.timeString;

  const newAdventDay = computeCurrentAdventDay();
  if (newAdventDay <= 0) {
    currentDayLabelEl.textContent = "En attente du 1er déc.";
  } else if (newAdventDay > 24) {
    currentDayLabelEl.textContent = "Calendrier terminé";
  } else {
    currentDayLabelEl.textContent = `${newAdventDay} Décembre`;
  }

  if (newAdventDay !== jourActuel) {
    jourActuel = newAdventDay;
    renderGrid();
    if (activeDay !== null && puzzleModal.classList.contains("open")) {
      openPuzzle(activeDay);
    }
  }
}

setInterval(tickParisClock, 1000);
tickParisClock();

// Rendu de la grille des 24 cases
function renderGrid() {
  gridEl.innerHTML = "";
  ENIGMES.forEach((item) => {
    const isToday = item.day === jourActuel;
    const isPast = item.day < jourActuel;
    const isUnlocked = isToday || isPast;
    const dayKey = `jour_${item.day}`;
    const saved = userData.jours ? userData.jours[dayKey] : null;

    const card = document.createElement("button");
    card.type = "button";

    let stateClass = "locked";
    if (isToday) stateClass = "today";
    else if (isPast) stateClass = "past";

    card.className = `day-card ${stateClass}`;

    let footerLabel = "Verrouillé";
    if (isToday) {
      if (saved) {
        card.classList.add("solved");
        footerLabel = `Enregistré (${saved.temps}s)`;
      } else {
        footerLabel = `AUJOURD'HUI • ${NIVEAUX_CONFIG[item.level].max} pts`;
      }
    } else if (isPast) {
      if (saved) {
        card.classList.add("solved");
        footerLabel = `Envoyé (${saved.temps}s)`;
      } else {
        card.classList.add("missed");
        footerLabel = "Clos (non répondu)";
      }
    }

    const numFormatted = String(item.day).padStart(2, "0");
    card.innerHTML = `
      <div class="day-top">
        <span class="day-num">${numFormatted}</span>
        <span class="day-tag">Niv. ${item.level}</span>
      </div>
      <div class="day-footer">${footerLabel}</div>
    `;

    if (isUnlocked) {
      card.addEventListener("click", () => openPuzzle(item.day));
    }

    gridEl.appendChild(card);
  });
}

// Dessin de l'énoncé sur Canvas
function drawEnigmaCanvas(lines) {
  const width = canvas.width;
  const lineHeight = 30;
  const padding = 26;
  const height = Math.max(185, padding * 2 + lines.length * lineHeight);
  canvas.height = height;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#0d131f";
  ctx.fillRect(0, 0, width, height);

  // 1. Filigrane nominatif en diagonale (dissuade le partage de captures)
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.22);
  ctx.fillStyle = "rgba(0, 229, 255, 0.055)";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  const watermark = `${userData.prenom} ${userData.nom.toUpperCase()} • ${userData.classe}`;
  ctx.fillText(watermark, 0, -25);
  ctx.fillText(watermark, 0, 35);
  ctx.restore();

  // 2. Bruit de caractères leurres aléatoires en fond
  const chars = "0123456789xyz=+-÷×≠≤≥∑π";
  ctx.font = "400 13px 'JetBrains Mono', monospace";
  ctx.fillStyle = "rgba(138, 153, 173, 0.11)";
  for (let i = 0; i < 65; i++) {
    const rx = Math.random() * width;
    const ry = Math.random() * height;
    const rc = chars[Math.floor(Math.random() * chars.length)];
    ctx.fillText(rc, rx, ry);
  }

  // 3. Lignes de perturbation croisées
  ctx.strokeStyle = "rgba(255, 183, 3, 0.10)";
  ctx.lineWidth = 1;
  for (let i = -height; i < width; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + height * 0.7, height);
    ctx.stroke();
  }

  // 4. Texte de l'énoncé avec micro-rotation par ligne
  ctx.fillStyle = "#f0f4f8";
  ctx.font = "600 15px 'JetBrains Mono', monospace";
  ctx.textBaseline = "top";

  lines.forEach((line, idx) => {
    ctx.save();
    const angle = ((idx % 2 === 0 ? 1 : -1) * 0.012);
    ctx.translate(padding, padding + idx * lineHeight);
    ctx.rotate(angle);
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });
}

// Ouverture d'une énigme (sans aucune correction affichée)
function openPuzzle(day) {
  if (!currentUser) {
    alert("Connecte-toi d'abord avec ton compte Google pour enregistrer ta progression !");
    return;
  }
  if (!userData.nom || !userData.prenom || !userData.classe) {
    openRulesModal();
    return;
  }

  if (day > jourActuel) return;

  const enigma = ENIGMES.find((e) => e.day === day);
  if (!enigma) return;

  activeDay = day;
  const isPastDay = day < jourActuel;
  const dayKey = `jour_${day}`;
  const saved = userData.jours ? userData.jours[dayKey] : null;
  const cfg = NIVEAUX_CONFIG[enigma.level];

  puzzleMeta.textContent = `Jour ${String(day).padStart(2, "0")} • Niveau ${enigma.level} (Max ${cfg.max} pts)`;
  puzzleTitle.textContent = enigma.title;

  drawEnigmaCanvas(enigma.lines);
  canvasWrapper.classList.remove("blurred");

  answerFeedback.className = "feedback-box";
  answerFeedback.textContent = "";

  if (isPastDay) {
    // Jour passé : consultation de l'énoncé uniquement, impossible de répondre
    answerForm.style.display = "none";
    inputAnswer.disabled = true;
    submitAnswerBtn.disabled = true;

    if (saved) {
      answerFeedback.className = "feedback-box show ok";
      answerFeedback.textContent = `Réponse enregistrée : « ${saved.reponse} » (temps : ${saved.temps}s).`;
    } else {
      answerFeedback.className = "feedback-box show warn";
      answerFeedback.textContent = "Délai expiré (00h00 heure de Paris) : il n'est plus possible de répondre à cette question.";
    }
  } else {
    // Jour actuel
    answerForm.style.display = "block";

    if (saved) {
      inputAnswer.value = saved.reponse || "";
      inputAnswer.disabled = true;
      submitAnswerBtn.disabled = true;

      answerFeedback.className = "feedback-box show ok";
      answerFeedback.textContent = `Votre réponse « ${saved.reponse} » a bien été enregistrée (temps : ${saved.temps}s).`;
    } else {
      inputAnswer.value = "";
      inputAnswer.disabled = false;
      submitAnswerBtn.disabled = false;
      puzzleStartTime = Date.now();
    }
  }

  puzzleModal.classList.add("open");
}

function closePuzzle() {
  puzzleModal.classList.remove("open");
  activeDay = null;
  puzzleStartTime = null;
}

// Sauvegarde dans Firebase : réponse + points calculés (dans l'hypothèse où la réponse est bonne)
async function saveParticipantData(partialMerge) {
  const mergedJours = {
    ...(userData.jours || {}),
    ...(partialMerge.jours || {})
  };
  const totalPointsPotentiels = computeTotalPoints(mergedJours);

  userData = {
    ...userData,
    ...partialMerge,
    totalPointsPotentiels,
    jours: mergedJours
  };

  updateHeaderUI();
  renderGrid();

  if (!currentUser) return;

  try {
    const ref = doc(db, "participants", currentUser.uid);
    await setDoc(
      ref,
      {
        email: currentUser.email,
        nom: userData.nom,
        prenom: userData.prenom,
        classe: userData.classe,
        totalPointsPotentiels: userData.totalPointsPotentiels,
        updatedAt: new Date().toISOString(),
        ...partialMerge
      },
      { merge: true }
    );
    dbStatusEl.textContent = "Synchronisé avec Firebase";
  } catch (err) {
    console.error("Erreur Firestore :", err);
    dbStatusEl.textContent = "Erreur de synchronisation Firebase";
  }
}

// Soumission de la réponse
answerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeDay) return;

  jourActuel = computeCurrentAdventDay();
  if (activeDay !== jourActuel) {
    openPuzzle(activeDay);
    return;
  }

  const dayKey = `jour_${activeDay}`;
  if (userData.jours && userData.jours[dayKey]) return;

  const rawAnswer = inputAnswer.value.trim();
  if (!rawAnswer) return;

  const enigma = ENIGMES.find((item) => item.day === activeDay);
  const elapsedSeconds = Math.max(1, Math.round((Date.now() - puzzleStartTime) / 1000));
  const pointsSiCorrect = calculerScore(enigma.level, elapsedSeconds);

  inputAnswer.disabled = true;
  submitAnswerBtn.disabled = true;

  await saveParticipantData({
    jours: {
      [dayKey]: {
        jour: activeDay,
        reponse: rawAnswer,
        points: pointsSiCorrect,
        temps: elapsedSeconds,
        submittedAt: new Date().toISOString()
      }
    }
  });

  answerFeedback.className = "feedback-box show ok";
  answerFeedback.textContent = `Votre réponse « ${rawAnswer} » a bien été transmise (temps : ${elapsedSeconds}s).`;
});

// Modale règles & profil
function openRulesModal() {
  inputNom.value = userData.nom || "";
  inputPrenom.value = userData.prenom || "";
  inputClasse.value = userData.classe || "";
  chkHideStartup.checked = getCookie("avent_hide_rules") === "1";
  profileError.style.display = "none";
  rulesModal.classList.add("open");
}

profileForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nom = inputNom.value.trim();
  const prenom = inputPrenom.value.trim();
  const classe = inputClasse.value;

  if (!nom || !prenom || !classe) {
    profileError.style.display = "block";
    return;
  }

  setCookie("avent_nom", nom);
  setCookie("avent_prenom", prenom);
  setCookie("avent_classe", classe);
  setCookie("avent_hide_rules", chkHideStartup.checked ? "1" : "0");

  rulesModal.classList.remove("open");
  await saveParticipantData({ nom, prenom, classe });
});

document.getElementById("open-rules-btn").addEventListener("click", openRulesModal);
document.getElementById("close-puzzle-btn").addEventListener("click", closePuzzle);

window.addEventListener("blur", () => {
  if (puzzleModal.classList.contains("open")) {
    canvasWrapper.classList.add("blurred");
  }
});

window.addEventListener("focus", () => {
  canvasWrapper.classList.remove("blurred");
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && puzzleModal.classList.contains("open")) {
    closePuzzle();
  }
});

const googleProvider = new GoogleAuthProvider();
const googleLoginBtn = document.getElementById("google-login-btn");

googleLoginBtn.addEventListener("click", async () => {
  if (currentUser) {
    await signOut(auth);
  } else {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Erreur connexion Google :", err);
      dbStatusEl.textContent = "Connexion Google annulée ou bloquée";
    }
  }
});

onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    googleLoginBtn.textContent = "Déconnexion";
    googleLoginBtn.classList.remove("btn-primary");
    dbStatusEl.textContent = `Connecté (${user.email})`;

    try {
      const ref = doc(db, "participants", user.uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const remote = snap.data();
        const remoteJours = remote.jours || {};
        userData = {
          nom: remote.nom || "",
          prenom: remote.prenom || "",
          classe: remote.classe || "",
          email: user.email,
          totalPointsPotentiels: computeTotalPoints(remoteJours),
          jours: remoteJours
        };
      } else {
        const parts = (user.displayName || "").split(" ");
        userData.prenom = parts[0] || "";
        userData.nom = parts.slice(1).join(" ") || "";
        userData.email = user.email;
        openRulesModal();
      }
    } catch (err) {
      console.error("Erreur lecture Firestore :", err);
    }

    updateHeaderUI();
    renderGrid();
  } else {
    currentUser = null;
    googleLoginBtn.textContent = "Connexion Google";
    googleLoginBtn.classList.add("btn-primary");
    dbStatusEl.textContent = "Non connecté";
    userData = { nom: "", prenom: "", classe: "", totalPointsPotentiels: 0, jours: {} };
    updateHeaderUI();
    renderGrid();
  }
});

updateHeaderUI();
renderGrid();